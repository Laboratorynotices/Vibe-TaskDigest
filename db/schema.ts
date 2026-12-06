import {
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/**
 * Демонстрационная таблица, созданная `netlify database init`.
 *
 * Оставлена как есть: миграции `create_planets` и `seed_planets` уже применены
 * к локальной БД, а применённые миграции нельзя удалять. К данным приложения
 * таблица отношения не имеет.
 */
export const planets = pgTable("planets", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  massKg: doublePrecision("mass_kg").notNull(),
  temperatureCelsius: integer("temperature_celsius").notNull(),
});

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
