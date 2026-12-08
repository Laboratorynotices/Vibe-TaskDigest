import type { H3Event } from "h3";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { UserRecord } from "../../../utils/users";

const { findUserBySystemHashMock } = vi.hoisted(() => ({
  findUserBySystemHashMock: vi.fn(),
}));

vi.mock("../../../utils/users", () => ({
  findUserBySystemHash: findUserBySystemHashMock,
}));

// Эндпоинт использует автоимпорт Nitro `defineEventHandler`; в Vitest его нет,
// поэтому подставляем тривиальную реализацию — она просто возвращает обработчик.
vi.stubGlobal("defineEventHandler", (handler: unknown) => handler);

const { default: handler } = await import("./[systemHash].get");

/**
 * Событие запроса с системным хешем в параметрах маршрута.
 *
 * @param systemHash — значение сегмента `/api/v1/users/:systemHash`.
 * @returns Подставное событие h3.
 */
function createEvent(systemHash?: string): H3Event {
  return {
    context: { params: systemHash === undefined ? {} : { systemHash } },
  } as unknown as H3Event;
}

/**
 * Запись пользователя, которую «возвращает» утилита работы с БД.
 */
const userRecord: UserRecord = {
  id: 1,
  identityId: "identity-1",
  name: "Иван",
  systemHash: "aB3dE5fG",
  registeredAt: new Date("2026-11-20T10:00:00.000Z"),
  lastLoginAt: new Date("2026-12-05T09:30:00.000Z"),
};

describe("GET /api/v1/users/:systemHash", () => {
  beforeEach(() => {
    findUserBySystemHashMock.mockReset();
    findUserBySystemHashMock.mockResolvedValue(userRecord);
  });

  test("отдаёт имя пользователя по хешу из пути", async () => {
    const response = await handler(createEvent("aB3dE5fG"));

    expect(response).toEqual({ name: "Иван" });
    expect(findUserBySystemHashMock).toHaveBeenCalledWith("aB3dE5fG");
  });

  test("не отдаёт служебные поля записи", async () => {
    const response = await handler(createEvent("aB3dE5fG"));

    expect(response).not.toHaveProperty("identityId");
    expect(response).not.toHaveProperty("systemHash");
    expect(response).not.toHaveProperty("registeredAt");
    expect(response).not.toHaveProperty("lastLoginAt");
  });

  test("отвечает 404, если пользователь не найден", async () => {
    findUserBySystemHashMock.mockResolvedValue(null);

    await expect(handler(createEvent("unknown"))).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  test("отвечает 404, если хеша в пути нет", async () => {
    findUserBySystemHashMock.mockResolvedValue(null);

    await expect(handler(createEvent())).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(findUserBySystemHashMock).toHaveBeenCalledWith("");
  });
});
