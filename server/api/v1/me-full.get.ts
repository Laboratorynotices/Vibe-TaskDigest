import type { CurrentUser } from "~~/types/user";
import { requireUser } from "../../utils/auth";
import { ensureUserRecord } from "../../utils/users";

/**
 * `GET /api/v1/me-full` — текущий пользователь вместе с записью в БД.
 *
 * Приватный эндпоинт: требует серверную сессию Netlify Identity. Помимо полей
 * `/api/v1/me` отдаёт данные из таблицы `users`, создавая запись при первом
 * авторизованном запросе.
 *
 * @returns `CurrentUser` — только явно перечисленные безопасные поля.
 * @throws 401 «Требуется вход», если сессии нет или она недействительна.
 * @throws 500, если подключение к БД недоступно.
 */
export default defineEventHandler(async (): Promise<CurrentUser> => {
  const user = await requireUser();
  const record = await ensureUserRecord(user);

  return {
    id: user.id,
    name: user.name ?? null,
    pictureUrl: user.pictureUrl ?? null,
    provider: user.provider ?? null,
    roles: user.roles ?? [],
    systemHash: record.systemHash,
    registeredAt: record.registeredAt.toISOString(),
    lastLoginAt: record.lastLoginAt.toISOString(),
  };
});
