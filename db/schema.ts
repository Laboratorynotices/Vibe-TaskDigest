import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Пользователи приложения.
 *
 * Запись создаётся сервером при первой авторизации через Netlify Identity
 * (вход возможен только через Google OAuth). Идентификатор пользователя —
 * внутренний `id` Netlify Identity, а не Google `sub`: Identity не отдаёт
 * Google-идентификатор, это решение владельца от 2026-12-05.
 */
export const users = pgTable("users", {
  /** Первичный ключ: автоинкрементный номер записи. */
  id: serial("id").primaryKey(),
  /** Идентификатор пользователя Netlify Identity, он же ключ поиска записи. */
  identityId: text("identity_id").notNull().unique(),
  /**
   * Отображаемое имя из профиля Google.
   *
   * Публичное поле: по нему страница пользователя показывает, чья это
   * статистика. Пустая строка — имени в профиле нет.
   */
  name: text("name").notNull().default(""),
  /** Короткий уникальный системный хеш для URL (по умолчанию 8 символов). */
  systemHash: text("system_hash").notNull().unique(),
  /** Момент регистрации в приложении. */
  registeredAt: timestamp("registered_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  /** Момент последнего известного входа в приложение. */
  lastLoginAt: timestamp("last_login_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
