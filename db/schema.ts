import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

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

/**
 * Справочник видов деятельности (в задании — «категории»).
 *
 * Записи заводит миграция с сидированием, интерфейса изменения нет: список
 * общий для всех пользователей. Название хранится сразу на трёх языках
 * (ru, en, de) — фиксированный набор языков сайта, поэтому колонки, а не
 * отдельная таблица переводов.
 */
export const activities = pgTable("activities", {
  /** Первичный ключ: автоинкрементный номер записи. */
  id: serial("id").primaryKey(),
  /**
   * Стабильный машинный код вида деятельности (латиницей, например
   * `programming`).
   *
   * Нужен сидированию (повторный `INSERT` не создаёт дубль) и коду, который
   * ссылается на вид деятельности, не завязываясь на локализованный текст.
   */
  code: text("code").notNull().unique(),
  /** Название на русском языке. */
  titleRu: text("title_ru").notNull(),
  /** Название на английском языке. */
  titleEn: text("title_en").notNull(),
  /** Название на немецком языке (язык сайта по умолчанию). */
  titleDe: text("title_de").notNull(),
  /**
   * Порядок вывода в списках: меньшее значение — выше.
   *
   * Справочник общий, сортировка по названию различалась бы между языками,
   * поэтому порядок задан явно и одинаков для всех.
   */
  sortOrder: integer("sort_order").notNull().default(0),
});

/**
 * Личная подборка видов деятельности: какие виды деятельности пользователь
 * выбрал для себя из общего справочника.
 *
 * Отдельной группировки по ролям (дизайнер, фронтенд, бэкенд и т. д.) нет:
 * каждый сам составляет список из нужных ему видов деятельности. Сессия
 * ссылается на вид деятельности из справочника; принадлежность к подборке
 * проверяется бизнес-логикой при старте сессии.
 */
export const userActivities = pgTable(
  "user_activities",
  {
    /** Владелец подборки. */
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Выбранный пользователем вид деятельности. */
    activityId: integer("activity_id")
      .notNull()
      .references(() => activities.id, { onDelete: "cascade" }),
  },
  (table) => [
    /** Один вид деятельности попадает в подборку пользователя один раз. */
    primaryKey({
      name: "user_activities_pkey",
      columns: [table.userId, table.activityId],
    }),
    /** Поиск подборки по владельцу — основной запрос страницы пользователя. */
    index("user_activities_user_id_idx").on(table.userId),
  ],
);

/**
 * Проект пользователя.
 *
 * Над проектом работает один человек, у пользователя проектов может быть
 * несколько. Проекты и задачи публичны (признака приватности нет), поэтому
 * описание и адреса — обычные текстовые поля без шифрования.
 */
export const projects = pgTable(
  "projects",
  {
    /** Первичный ключ: автоинкрементный номер записи. */
    id: serial("id").primaryKey(),
    /** Владелец проекта; определяется сервером по сессии, не по телу запроса. */
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Заголовок проекта (пользовательская строка, считается недоверенной). */
    title: text("title").notNull(),
    /** Текстовое описание проекта; пустая строка — описания нет. */
    description: text("description").notNull().default(""),
    /** Внешний адрес проекта (например, живой сайт); `null` — адреса нет. */
    url: text("url"),
    /** Адрес Git-репозитория проекта; `null` — репозитория нет. */
    repositoryUrl: text("repository_url"),
    /** Момент создания записи; проставляется сервером. */
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    /** Список проектов пользователя выбирается по владельцу. */
    index("projects_user_id_idx").on(table.userId),
  ],
);

/**
 * Задание внутри проекта (в задании — «задания», не путать с SDD-заданиями
 * из `docs/tasks/`).
 *
 * Таблица называется `work_tasks`, чтобы в коде и разговорах сущность
 * предметной области не смешивалась с заданиями, которые выполняет агент.
 */
export const workTasks = pgTable(
  "work_tasks",
  {
    /** Первичный ключ: автоинкрементный номер записи. */
    id: serial("id").primaryKey(),
    /** Проект, которому принадлежит задание. */
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** Формулировка задания (пользовательская строка, считается недоверенной). */
    title: text("title").notNull(),
    /** Признак «решена»; по умолчанию задание считается нерешённым. */
    isResolved: boolean("is_resolved").notNull().default(false),
    /** Момент создания записи; проставляется сервером. */
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    /** Задания проекта выбираются по проекту. */
    index("work_tasks_project_id_idx").on(table.projectId),
  ],
);

/**
 * Сессия работы над заданием.
 *
 * Время начала и окончания проставляет только сервер: клиент и Telegram-бот
 * этих значений не передают, редактирования сессий задним числом нет. Пока
 * работа идёт, `endedAt` пустой; у пользователя может быть несколько открытых
 * сессий одновременно.
 */
export const workSessions = pgTable(
  "work_sessions",
  {
    /** Первичный ключ: автоинкрементный номер записи. */
    id: serial("id").primaryKey(),
    /** Задание, над которым идёт работа. */
    taskId: integer("task_id")
      .notNull()
      .references(() => workTasks.id, { onDelete: "cascade" }),
    /**
     * Вид деятельности сессии (в задании — «категория»).
     *
     * Обязателен: сессия без вида деятельности не попала бы в статистику по
     * видам деятельности, а проставить его позднее нельзя — сессии задним
     * числом не редактируются.
     */
    activityId: integer("activity_id")
      .notNull()
      .references(() => activities.id, { onDelete: "restrict" }),
    /** Момент начала работы (UTC). */
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Момент окончания работы (UTC); `null` — сессия ещё открыта. */
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [
    /** Сессии задания выбираются по заданию. */
    index("work_sessions_task_id_idx").on(table.taskId),
    /** Статистика по видам деятельности фильтруется по виду деятельности. */
    index("work_sessions_activity_id_idx").on(table.activityId),
    /** Конец сессии не может быть раньше её начала. */
    check(
      "work_sessions_time_order",
      sql`${table.endedAt} is null or ${table.endedAt} >= ${table.startedAt}`,
    ),
  ],
);
