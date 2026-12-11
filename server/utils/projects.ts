import { getDatabase } from "@netlify/database";
import { createError } from "h3";
import type { Project } from "../../types/project";

/** Максимальная длина названия проекта: длиннее — ошибка валидации. */
const TITLE_MAX_LENGTH = 200;

/** Максимальная длина описания проекта. */
const DESCRIPTION_MAX_LENGTH = 2000;

/** Максимальная длина адреса проекта и адреса репозитория. */
const URL_MAX_LENGTH = 500;

/**
 * Проверенный и приведённый к единому виду набор полей нового проекта.
 *
 * В отличие от {@link CreateProjectInput} из `types/project`, здесь все поля
 * обязательны: необязательные пришли как пустые строки или `null`, а строки уже
 * обрезаны по краям и проверены по длине и формату адресов.
 */
export interface ProjectInput {
  /** Заголовок проекта; гарантированно непустая строка. */
  title: string;
  /** Описание проекта; пустая строка — описания нет. */
  description: string;
  /** Внешний адрес проекта; `null` — адреса нет. */
  url: string | null;
  /** Адрес Git-репозитория; `null` — репозитория нет. */
  repositoryUrl: string | null;
}

/**
 * Строка результата запроса к таблице `projects`.
 *
 * Колонки переименованы алиасами в camelCase, поэтому интерфейс повторяет
 * публичные поля проекта, но допускает строковую дату — так её может вернуть
 * драйвер.
 */
interface ProjectRow {
  id: number;
  title: string;
  description: string;
  url: string | null;
  repositoryUrl: string | null;
  createdAt: Date | string;
}

/**
 * Создаёт ошибку `400 Bad Request` с русским текстом для пользователя.
 *
 * @param message — пояснение, что именно не так во входных данных.
 * @returns Ошибка h3 со статусом `400`.
 */
function badRequest(message: string) {
  return createError({
    statusCode: 400,
    statusMessage: message,
  });
}

/**
 * Читает необязательное текстовое поле из тела запроса.
 *
 * Отсутствующее значение (`undefined`/`null`) считается пустой строкой, значения
 * обрезаются по краям. Строка другой длины и нестроковый тип — ошибка `400`:
 * молча превращать число или объект в текст нельзя, клиент должен получить
 * понятный отказ.
 *
 * @param value — значение поля из тела запроса.
 * @param label — русское название поля для текста ошибки.
 * @param maxLength — максимальная допустимая длина после обрезки.
 * @returns Обрезанную строку; пустая строка — значения нет.
 * @throws 400, если значение не строка или длиннее `maxLength`.
 */
function readOptionalText(
  value: unknown,
  label: string,
  maxLength: number,
): string {
  if (value === undefined || value === null) {
    return "";
  }

  if (typeof value !== "string") {
    throw badRequest(`Поле «${label}» должно быть строкой`);
  }

  const text = value.trim();

  if (text.length > maxLength) {
    throw badRequest(
      `Поле «${label}» не может быть длиннее ${maxLength} символов`,
    );
  }

  return text;
}

/**
 * Читает необязательный адрес из тела запроса.
 *
 * Пустое значение превращается в `null` — в БД адрес либо есть, либо его нет.
 * Допустимы только абсолютные адреса `http`/`https`: относительные пути и
 * схемы вроде `javascript:` в ссылку проекта не попадают, потому что интерфейс
 * выводит их в `href`.
 *
 * @param value — значение поля из тела запроса.
 * @param label — русское название поля для текста ошибки.
 * @returns Обрезанный абсолютный адрес или `null`, если адреса нет.
 * @throws 400, если значение не строка, слишком длинное или не `http(s)`-адрес.
 */
function readOptionalUrl(value: unknown, label: string): string | null {
  const text = readOptionalText(value, label, URL_MAX_LENGTH);

  if (text === "") {
    return null;
  }

  let parsed: URL;

  try {
    parsed = new URL(text);
  } catch {
    throw badRequest(`Поле «${label}» должно быть адресом http или https`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw badRequest(`Поле «${label}» должно быть адресом http или https`);
  }

  return text;
}

/**
 * Приводит строку БД к публичному представлению проекта.
 *
 * @param row — строка из `RETURNING` или `SELECT`.
 * @returns Проект с датой создания в формате ISO 8601.
 */
function toProject(row: ProjectRow): Project {
  const createdAt =
    row.createdAt instanceof Date
      ? row.createdAt
      : new Date(row.createdAt);

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    url: row.url,
    repositoryUrl: row.repositoryUrl,
    createdAt: createdAt.toISOString(),
  };
}

/**
 * Проверяет тело запроса на создание проекта и приводит его к единому виду.
 *
 * Владелец проекта сюда не входит: его определяет сервер по сессии, а не тело
 * запроса. Неизвестные поля игнорируются — клиент может прислать лишнее, но в
 * БД оно не попадёт.
 *
 * @param body — распарсенное тело запроса (`readBody`), тип неизвестен.
 * @returns `ProjectInput` — обрезанные строки и проверенные адреса.
 * @throws 400, если тело не объект, название пустое или поля неверного типа,
 * длины либо формата адреса.
 */
export function parseProjectInput(body: unknown): ProjectInput {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw badRequest("Тело запроса должно быть объектом");
  }

  const source = body as Record<string, unknown>;
  const title = readOptionalText(source.title, "название", TITLE_MAX_LENGTH);

  if (title === "") {
    throw badRequest("Укажите название проекта");
  }

  return {
    title,
    description: readOptionalText(
      source.description,
      "описание",
      DESCRIPTION_MAX_LENGTH,
    ),
    url: readOptionalUrl(source.url, "адрес проекта"),
    repositoryUrl: readOptionalUrl(
      source.repositoryUrl,
      "адрес репозитория",
    ),
  };
}

/**
 * Создаёт проект пользователя.
 *
 * Все значения передаются в SQL параметрами; пользовательские строки в текст
 * запроса не попадают. `user_id` приходит только из сессии (через запись
 * `users`), поэтому создать проект для другого пользователя этим вызовом
 * нельзя.
 *
 * @param userId — номер записи владельца в таблице `users`.
 * @param input — проверенные поля нового проекта.
 * @returns Созданный проект в публичном представлении.
 * @throws 500, если номер владельца некорректен или БД не вернула строку.
 * @throws Ошибки БД пробрасываются как есть (эндпоинт отвечает `500`).
 */
export async function createProject(
  userId: number,
  input: ProjectInput,
): Promise<Project> {
  if (!Number.isInteger(userId) || userId <= 0) {
    throw createError({
      statusCode: 500,
      statusMessage: "Некорректный владелец проекта",
    });
  }

  const database = getDatabase();
  const rows = await database.sql<ProjectRow>`
    INSERT INTO projects (user_id, title, description, url, repository_url)
    VALUES (
      ${userId},
      ${input.title},
      ${input.description},
      ${input.url},
      ${input.repositoryUrl}
    )
    RETURNING id,
              title,
              description,
              url,
              repository_url AS "repositoryUrl",
              created_at AS "createdAt"
  `;
  const [row] = rows;

  if (!row) {
    throw createError({
      statusCode: 500,
      statusMessage: "Проект не найден после вставки",
    });
  }

  return toProject(row);
}

/**
 * Возвращает проекты пользователя — новые сверху.
 *
 * Запрос всегда фильтруется по `user_id`, поэтому чужие проекты в список не
 * попадают. Порядок задан явно (`created_at`, затем `id`): записи, созданные в
 * одну секунду, всё равно выводятся в стабильном порядке.
 *
 * @param userId — номер записи владельца в таблице `users`.
 * @returns Проекты пользователя; пустой массив, если проектов нет.
 * @throws Ошибки БД пробрасываются как есть.
 */
export async function listUserProjects(userId: number): Promise<Project[]> {
  if (!Number.isInteger(userId) || userId <= 0) {
    throw createError({
      statusCode: 500,
      statusMessage: "Некорректный владелец проекта",
    });
  }

  const database = getDatabase();
  const rows = await database.sql<ProjectRow>`
    SELECT id,
           title,
           description,
           url,
           repository_url AS "repositoryUrl",
           created_at AS "createdAt"
    FROM projects
    WHERE user_id = ${userId}
    ORDER BY created_at DESC, id DESC
  `;

  return rows.map(toProject);
}
