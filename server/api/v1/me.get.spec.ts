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

const { default: handler } = await import("./me.get");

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

describe("GET /api/v1/me", () => {
  beforeEach(() => {
    requireUserMock.mockReset();
    ensureUserRecordMock.mockReset();
    requireUserMock.mockResolvedValue(identityUser);
    ensureUserRecordMock.mockResolvedValue(userRecord);
  });

  test("отдаёт только безопасные поля пользователя", async () => {
    const response = await handler(event);

    expect(response).toEqual({
      id: "identity-1",
      name: "Иван",
      pictureUrl: null,
      provider: "google",
      roles: [],
    });
  });

  test("регистрирует пользователя при первом авторизованном запросе", async () => {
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
