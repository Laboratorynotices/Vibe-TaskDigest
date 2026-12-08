import type { H3Event } from "h3";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { User } from "@netlify/identity";
import type { UserRecord } from "../../utils/users";

const { requireUserMock, ensureUserRecordMock } = vi.hoisted(() => ({
  requireUserMock: vi.fn(),
  ensureUserRecordMock: vi.fn(),
}));

vi.mock("../../utils/auth", () => ({
  requireUser: requireUserMock,
}));

vi.mock("../../utils/users", () => ({
  ensureUserRecord: ensureUserRecordMock,
}));

// Эндпоинт использует автоимпорт Nitro `defineEventHandler`; в Vitest его нет,
// поэтому подставляем тривиальную реализацию — она просто возвращает обработчик.
vi.stubGlobal("defineEventHandler", (handler: unknown) => handler);

const { default: handler } = await import("./me-full.get");

/**
 * Событие запроса: обработчику оно не нужно, он не читает запрос.
 */
const event = {} as H3Event;

/**
 * Пользователь Netlify Identity, которого «возвращает» проверка доступа.
 */
const identityUser: User = {
  id: "identity-1",
  name: "Иван",
  pictureUrl: "https://example.com/avatar.png",
  provider: "google",
};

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

describe("GET /api/v1/me-full", () => {
  beforeEach(() => {
    requireUserMock.mockReset();
    ensureUserRecordMock.mockReset();
    requireUserMock.mockResolvedValue(identityUser);
    ensureUserRecordMock.mockResolvedValue(userRecord);
  });

  test("отдаёт профиль вместе с записью из таблицы users", async () => {
    const response = await handler(event);

    expect(response).toEqual({
      id: "identity-1",
      name: "Иван",
      pictureUrl: "https://example.com/avatar.png",
      provider: "google",
      roles: [],
      systemHash: "aB3dE5fG",
      registeredAt: "2026-11-20T10:00:00.000Z",
      lastLoginAt: "2026-12-05T09:30:00.000Z",
    });
  });

  test("не отдаёт служебный идентификатор Identity и номер строки", async () => {
    const response = await handler(event);

    expect(response).not.toHaveProperty("identityId");
    expect(response).not.toHaveProperty("registered_at");
    expect(JSON.stringify(response)).not.toContain("identityId");
  });

  test("создаёт запись пользователя при обращении", async () => {
    await handler(event);

    expect(ensureUserRecordMock).toHaveBeenCalledWith(identityUser);
  });

  test("прерывает запрос без сессии", async () => {
    requireUserMock.mockRejectedValue(
      Object.assign(new Error("Требуется вход"), { statusCode: 401 }),
    );

    await expect(handler(event)).rejects.toMatchObject({ statusCode: 401 });
    expect(ensureUserRecordMock).not.toHaveBeenCalled();
  });
});
