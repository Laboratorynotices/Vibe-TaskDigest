import { createError, getRouterParam } from "h3";
import type { PublicUser } from "~~/types/user";
import { findUserBySystemHash } from "../../../utils/users";

/**
 * `GET /api/v1/users/:systemHash` — публичные данные пользователя по его
 * системному хешу.
 *
 * Публичный эндпоинт: авторизация не требуется, доступны только чтение. Хеш
 * берётся из пути (не из query и не из тела запроса) и передаётся в функцию
 * поиска, которая сама проверяет формат. Служебные поля не отдаются — только
 * явно перечисленные в `PublicUser`.
 *
 * @returns `PublicUser` — отображаемое имя пользователя.
 * @throws 404 «Пользователь не найден», если хеш невалиден или записи нет.
 * @throws 500, если подключение к БД недоступно.
 */
export default defineEventHandler(async (event): Promise<PublicUser> => {
  const systemHash = getRouterParam(event, "systemHash") ?? "";
  const user = await findUserBySystemHash(systemHash);

  if (!user) {
    throw createError({
      statusCode: 404,
      statusMessage: "Пользователь не найден",
    });
  }

  return { name: user.name };
});
