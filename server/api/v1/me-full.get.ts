import { requireUser } from "../../utils/auth";
import { ensureUserRecord } from "../../utils/users";

/**
 * Ответ `/api/v1/me-full`: профиль пользователя Identity и его запись в
 * таблице `users`.
 *
 * Служебные поля (`identityId` и внутренний номер строки) намеренно не
 * отдаются: это внутренние идентификаторы, клиенту они не нужны. Наружу идут
 * только публичный короткий хеш и моменты времени в UTC.
 */
interface MeFullResponse {
  /** Идентификатор пользователя Netlify Identity. */
  id: string;
  /** Отображаемое имя из профиля Google, если оно есть. */
  name: string | null;
  /** Ссылка на аватар из профиля, если она есть. */
  pictureUrl: string | null;
  /** Провайдер, через который выполнен вход (ожидается `google`). */
  provider: string | null;
  /** Роли пользователя из `app_metadata.roles`. */
  roles: string[];
  /** Короткий системный хеш пользователя для URL. */
  systemHash: string;
  /** Момент регистрации в приложении в формате ISO 8601 (UTC). */
  registeredAt: string;
  /** Момент последнего входа в приложение в формате ISO 8601 (UTC). */
  lastLoginAt: string;
}

/**
 * `GET /api/v1/me-full` — текущий пользователь вместе с записью в БД.
 *
 * Приватный эндпоинт: требует серверную сессию Netlify Identity. Помимо полей
 * `/api/v1/me` отдаёт данные из таблицы `users`, создавая запись при первом
 * авторизованном запросе.
 *
 * @returns `MeFullResponse` — только явно перечисленные безопасные поля.
 * @throws 401 «Требуется вход», если сессии нет или она недействительна.
 */
export default defineEventHandler(async (): Promise<MeFullResponse> => {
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
