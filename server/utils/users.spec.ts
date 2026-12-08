// @vitest-environment node
import type { User } from "@netlify/identity";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  ensureUserRecord,
  findUserBySystemHash,
  type UserRecord,
} from "./users";

const { sqlMock, getDatabaseMock } = vi.hoisted(() => ({
  sqlMock: vi.fn(),
  getDatabaseMock: vi.fn(),
}));

vi.mock("@netlify/database", () => ({
  getDatabase: getDatabaseMock,
}));

/**
 * Пользователь Netlify Identity, которого получает утилита.
 */
const identityUser: User = {
  id: "identity-1",
  name: "Иван",
  provider: "google",
  createdAt: "2026-11-20T10:00:00.000Z",
  lastSignInAt: "2026-12-05T09:30:00.000Z",
};

/**
 * Строка таблицы `users`, которую «возвращает» БД.
 */
const userRow = {
  id: 1,
  identityId: "identity-1",
  name: "Иван",
  systemHash: "aB3dE5fG",
  registeredAt: new Date("2026-11-20T10:00:00.000Z"),
  lastLoginAt: new Date("2026-12-05T09:30:00.000Z"),
};

/**
 * Ошибка PostgreSQL о нарушении уникальности системного хеша.
 */
function hashConflict(): Error {
  return Object.assign(new Error("duplicate key value"), {
    code: "23505",
    constraint: "users_system_hash_key",
  });
}

/**
 * Достаёт текст запроса из первого вызова мока `sql`.
 *
 * @returns Склеенный текст SQL без подставленных параметров.
 */
function firstQueryText(): string {
  const [strings] = sqlMock.mock.calls[0] as [TemplateStringsArray];

  return Array.from(strings).join("?");
}

/**
 * Достаёт параметры первого вызова мока `sql`.
 *
 * @returns Массив значений, переданных в запрос.
 */
function firstQueryValues(): unknown[] {
  const [, ...values] = sqlMock.mock.calls[0] as [TemplateStringsArray, ...unknown[]];

  return values;
}

describe("ensureUserRecord", () => {
  beforeEach(() => {
    sqlMock.mockReset();
    getDatabaseMock.mockReset();
    getDatabaseMock.mockReturnValue({ sql: sqlMock });
  });

  test("создаёт запись при первом входе и возвращает её", async () => {
    sqlMock.mockResolvedValueOnce([userRow]);

    const record: UserRecord = await ensureUserRecord(identityUser);

    expect(record).toEqual({
      id: 1,
      identityId: "identity-1",
      name: "Иван",
      systemHash: "aB3dE5fG",
      registeredAt: userRow.registeredAt,
      lastLoginAt: userRow.lastLoginAt,
    });
    expect(record.registeredAt).toBeInstanceOf(Date);
    expect(sqlMock).toHaveBeenCalledTimes(1);
  });

  test("вычисляет системный хеш из идентификатора и имени", async () => {
    sqlMock.mockResolvedValueOnce([userRow]);

    await ensureUserRecord(identityUser);

    const values = firstQueryValues();
    // Параметры идут в порядке колонок: identity_id, name, system_hash, даты.
    expect(values[0]).toBe("identity-1");
    expect(values[1]).toBe("Иван");
    expect(values[2]).toMatch(/^[0-9a-zA-Z]{8}$/);
    expect(values[3]).toBeInstanceOf(Date);
    expect(values[4]).toBeInstanceOf(Date);
  });

  test("не вставляет пользовательские строки в текст SQL", async () => {
    sqlMock.mockResolvedValueOnce([userRow]);

    await ensureUserRecord(identityUser);

    expect(firstQueryText()).not.toContain("identity-1");
    expect(firstQueryValues()).toContain("identity-1");
  });

  test("не обновляет время входа, если оно не изменилось", async () => {
    sqlMock.mockResolvedValueOnce([]);
    sqlMock.mockResolvedValueOnce([userRow]);

    const record = await ensureUserRecord(identityUser);

    expect(sqlMock).toHaveBeenCalledTimes(2);
    expect(firstQueryText()).toContain("IS DISTINCT FROM");
    expect(record.lastLoginAt).toEqual(userRow.lastLoginAt);
  });

  test("повторяет вставку с другой солью при занятом хеше", async () => {
    sqlMock.mockRejectedValueOnce(hashConflict());
    sqlMock.mockResolvedValueOnce([userRow]);

    const record = await ensureUserRecord(identityUser);

    expect(sqlMock).toHaveBeenCalledTimes(2);
    const firstValues = firstQueryValues();
    const [, ...secondValues] = sqlMock.mock.calls[1] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    expect(record.systemHash).toBe("aB3dE5fG");
    // Индекс 2 — system_hash: при повторе к источнику добавляется соль.
    expect(secondValues[2]).not.toBe(firstValues[2]);
  });

  test("пробрасывает ошибки БД, не связанные с хешем", async () => {
    const failure = Object.assign(new Error("relation does not exist"), {
      code: "42P01",
    });
    sqlMock.mockRejectedValue(failure);

    await expect(ensureUserRecord(identityUser)).rejects.toBe(failure);
  });

  test("сдаётся после исчерпания попыток подобрать хеш", async () => {
    sqlMock.mockRejectedValue(hashConflict());

    await expect(ensureUserRecord(identityUser)).rejects.toMatchObject({
      code: "23505",
    });
    expect(sqlMock).toHaveBeenCalledTimes(5);
  });

  test("подставляет текущее время, если Identity не вернул даты", async () => {
    sqlMock.mockResolvedValueOnce([userRow]);

    await ensureUserRecord({ id: "identity-2", provider: "google" });

    const values = firstQueryValues();
    expect(values[3]).toBeInstanceOf(Date);
    expect(values[4]).toBeInstanceOf(Date);
  });

  test("сохраняет пустое имя, если Identity его не вернул", async () => {
    sqlMock.mockResolvedValueOnce([userRow]);

    await ensureUserRecord({ id: "identity-2", provider: "google" });

    expect(firstQueryValues()[1]).toBe("");
  });

  test("прерывает работу без идентификатора пользователя", async () => {
    await expect(
      ensureUserRecord({ id: "   ", provider: "google" }),
    ).rejects.toMatchObject({
      statusCode: 500,
    });
    expect(sqlMock).not.toHaveBeenCalled();
  });

  test("бросает 500, если после вставки запись не найдена", async () => {
    sqlMock.mockResolvedValueOnce([]);
    sqlMock.mockResolvedValueOnce([]);

    await expect(ensureUserRecord(identityUser)).rejects.toMatchObject({
      statusCode: 500,
    });
  });
});

describe("findUserBySystemHash", () => {
  beforeEach(() => {
    sqlMock.mockReset();
    getDatabaseMock.mockReset();
    getDatabaseMock.mockReturnValue({ sql: sqlMock });
  });

  test("возвращает пользователя по системному хешу", async () => {
    sqlMock.mockResolvedValueOnce([userRow]);

    const record = await findUserBySystemHash("aB3dE5fG");

    expect(record).toEqual({
      id: 1,
      identityId: "identity-1",
      name: "Иван",
      systemHash: "aB3dE5fG",
      registeredAt: userRow.registeredAt,
      lastLoginAt: userRow.lastLoginAt,
    });
  });

  test("передаёт хеш параметром, а не частью текста SQL", async () => {
    sqlMock.mockResolvedValueOnce([userRow]);

    await findUserBySystemHash("aB3dE5fG");

    expect(firstQueryText()).not.toContain("aB3dE5fG");
    expect(firstQueryValues()).toEqual(["aB3dE5fG"]);
  });

  test("возвращает null, если пользователь не найден", async () => {
    sqlMock.mockResolvedValueOnce([]);

    await expect(findUserBySystemHash("aB3dE5fG")).resolves.toBeNull();
  });

  test("не обращается к БД при хеше неверного формата", async () => {
    await expect(findUserBySystemHash("../../etc/passwd")).resolves.toBeNull();
    await expect(findUserBySystemHash("")).resolves.toBeNull();
    await expect(findUserBySystemHash("a".repeat(44))).resolves.toBeNull();

    expect(sqlMock).not.toHaveBeenCalled();
  });

  test("пробрасывает ошибки БД", async () => {
    const failure = new Error("connect ECONNREFUSED");
    sqlMock.mockRejectedValue(failure);

    await expect(findUserBySystemHash("aB3dE5fG")).rejects.toBe(failure);
  });
});
