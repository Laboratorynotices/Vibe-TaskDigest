import { getDatabase } from "@netlify/database";
import type { User } from "@netlify/identity";
import { createError } from "h3";
import { createSystemHash } from "./systemHash";

/**
 * Сколько раз пытаемся вставить запись, если системный хеш уже занят другим
 * пользователем. Каждая следующая попытка добавляет к источнику хеша соль —
 * номер попытки.
 */
const MAX_HASH_ATTEMPTS = 5;

/**
 * Код ошибки PostgreSQL `unique_violation`: нарушено ограничение уникальности.
 */
const UNIQUE_VIOLATION_CODE = "23505";

/**
 * Имя ограничения уникальности системного хеша в таблице `users`
 * (см. миграцию `create_users`).
 */
const SYSTEM_HASH_CONSTRAINT = "users_system_hash_key";

/**
 * Формат системного хеша: от 1 до 43 символов base62.
 *
 * Такие значения создаёт `createSystemHash`; в URL они попадают без
 * процентного кодирования. Значение другого формата не может принадлежать
 * пользователю, поэтому функция поиска сразу возвращает `null` и не ходит в БД.
 */
const SYSTEM_HASH_PATTERN = /^[0-9a-zA-Z]{1,43}$/;

/**
 * Запись пользователя из таблицы `users` в представлении приложения.
 *
 * `identityId` — служебный идентификатор Netlify Identity: он нужен серверу
 * для поиска записи, но наружу (в ответы API) не отдаётся.
 */
export interface UserRecord {
  /** Первичный ключ записи: автоинкрементный номер. */
  id: number;
  /** Идентификатор пользователя Netlify Identity. */
  identityId: string;
  /** Отображаемое имя из профиля; пустая строка, если имени нет. */
  name: string;
  /** Короткий уникальный системный хеш для URL. */
  systemHash: string;
  /** Момент регистрации в приложении. */
  registeredAt: Date;
  /** Момент последнего известного входа в приложение. */
  lastLoginAt: Date;
}

/**
 * Строка результата запроса к таблице `users`.
 *
 * Колонки переименованы алиасами в camelCase, поэтому интерфейс совпадает с
 * {@link UserRecord}, но допускает строковые даты — так их может вернуть
 * драйвер.
 */
interface UserRow {
  id: number;
  identityId: string;
  name: string;
  systemHash: string;
  registeredAt: Date | string;
  lastLoginAt: Date | string;
}

/**
 * Преобразует дату из строки или объекта в `Date`.
 *
 * @param value — значение колонки `timestamptz`.
 * @returns Тот же момент времени в виде `Date`.
 */
function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/**
 * Разбирает необязательную дату из профиля Netlify Identity.
 *
 * @param value — ISO-строка из полей `createdAt`/`lastSignInAt`.
 * @returns Дата или `null`, если значение отсутствует либо некорректно.
 */
function parseIdentityDate(value: string | undefined): Date | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Приводит строку БД к {@link UserRecord}.
 *
 * @param row — строка из `RETURNING` или `SELECT`.
 * @returns Запись с датами в виде `Date`.
 */
function toUserRecord(row: UserRow): UserRecord {
  return {
    id: row.id,
    identityId: row.identityId,
    name: row.name,
    systemHash: row.systemHash,
    registeredAt: toDate(row.registeredAt),
    lastLoginAt: toDate(row.lastLoginAt),
  };
}

/**
 * Проверяет, что ошибка БД вызвана занятым системным хешем.
 *
 * @param cause — ошибка, пойманная в `try/catch` вокруг вставки.
 * @returns `true`, если это `unique_violation` по `system_hash`.
 */
function isSystemHashConflict(cause: unknown): boolean {
  if (typeof cause !== "object" || cause === null) {
    return false;
  }

  const error = cause as { code?: unknown; constraint?: unknown };

  return (
    error.code === UNIQUE_VIOLATION_CODE &&
    error.constraint === SYSTEM_HASH_CONSTRAINT
  );
}

/**
 * Возвращает запись пользователя в таблице `users`, создавая её при первом
 * входе.
 *
 * Функция идемпотентна и вызывается на каждом авторизованном запросе: если
 * записи с таким `identity_id` ещё нет, она вставляется, иначе обновляются
 * `last_login_at` и `name` — и только когда их значения действительно
 * изменились (`IS DISTINCT FROM`), чтобы повторные запросы не писали в БД зря.
 * `system_hash` вычисляется один раз при регистрации и дальше не меняется,
 * иначе сломались бы ранее выданные ссылки.
 *
 * Все значения передаются в SQL как параметры; пользовательские строки в текст
 * запроса не попадают.
 *
 * @param user — пользователь из серверной сессии Netlify Identity.
 * @returns Актуальная запись пользователя.
 * @throws 500 — если у пользователя нет идентификатора или запись не удалось
 * прочитать после вставки.
 * @throws Ошибки БД — кроме коллизии `system_hash`, которая решается повтором.
 */
export async function ensureUserRecord(user: User): Promise<UserRecord> {
  const identityId = user.id.trim();

  if (identityId === "") {
    throw createError({
      statusCode: 500,
      statusMessage: "У пользователя нет идентификатора Netlify Identity",
    });
  }

  const name = user.name?.trim() ?? "";
  const registeredAt = parseIdentityDate(user.createdAt) ?? new Date();
  const lastLoginAt = parseIdentityDate(user.lastSignInAt) ?? registeredAt;
  const database = getDatabase();

  for (let attempt = 0; attempt < MAX_HASH_ATTEMPTS; attempt += 1) {
    // Первая попытка использует «чистый» источник, следующие — тот же источник
    // с солью-номером попытки, чтобы обойти занятый хеш.
    const source =
      attempt === 0 ? `${identityId}:${name}` : `${identityId}:${name}:${attempt}`;
    const systemHash = createSystemHash(source);

    try {
      const inserted = await database.sql<UserRow>`
        INSERT INTO users (identity_id, name, system_hash, registered_at, last_login_at)
        VALUES (${identityId}, ${name}, ${systemHash}, ${registeredAt}, ${lastLoginAt})
        ON CONFLICT (identity_id) DO UPDATE
          SET last_login_at = EXCLUDED.last_login_at,
              name = EXCLUDED.name
          WHERE users.last_login_at IS DISTINCT FROM EXCLUDED.last_login_at
             OR users.name IS DISTINCT FROM EXCLUDED.name
        RETURNING id,
                  identity_id AS "identityId",
                  name,
                  system_hash AS "systemHash",
                  registered_at AS "registeredAt",
                  last_login_at AS "lastLoginAt"
      `;

      const [row] = inserted;

      if (row) {
        return toUserRecord(row);
      }

      // `ON CONFLICT ... WHERE` без совпадения условия ничего не возвращает:
      // запись уже есть, и ни время входа, ни имя не изменились — читаем её
      // отдельно.
      const existing = await database.sql<UserRow>`
        SELECT id,
               identity_id AS "identityId",
               name,
               system_hash AS "systemHash",
               registered_at AS "registeredAt",
               last_login_at AS "lastLoginAt"
        FROM users
        WHERE identity_id = ${identityId}
      `;

      const [existingRow] = existing;

      if (existingRow) {
        return toUserRecord(existingRow);
      }

      throw createError({
        statusCode: 500,
        statusMessage: "Запись пользователя не найдена после вставки",
      });
    } catch (cause) {
      if (isSystemHashConflict(cause) && attempt < MAX_HASH_ATTEMPTS - 1) {
        continue;
      }

      throw cause;
    }
  }

  throw createError({
    statusCode: 500,
    statusMessage: "Не удалось подобрать свободный системный хеш",
  });
}

/**
 * Находит пользователя по публичному системному хешу.
 *
 * Используется публичной страницей пользователя: хеш приходит из URL, поэтому
 * сначала проверяется его формат. Значение неверного формата не может быть
 * выданным хешем, и функция возвращает `null`, не обращаясь к БД. Запрос
 * фильтруется по `system_hash` и передаёт значение параметром.
 *
 * @param systemHash — хеш из адреса страницы.
 * @returns Запись пользователя или `null`, если хеш невалиден либо не найден.
 * @throws Ошибки БД, если подключение недоступно или запрос не выполнился.
 */
export async function findUserBySystemHash(
  systemHash: string,
): Promise<UserRecord | null> {
  const normalized = systemHash.trim();

  if (!SYSTEM_HASH_PATTERN.test(normalized)) {
    return null;
  }

  const database = getDatabase();
  const rows = await database.sql<UserRow>`
    SELECT id,
           identity_id AS "identityId",
           name,
           system_hash AS "systemHash",
           registered_at AS "registeredAt",
           last_login_at AS "lastLoginAt"
    FROM users
    WHERE system_hash = ${normalized}
  `;
  const [row] = rows;

  return row ? toUserRecord(row) : null;
}
