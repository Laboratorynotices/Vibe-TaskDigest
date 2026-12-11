import { readBody, setResponseStatus } from "h3";
import type { Project } from "~~/types/project";
import { requireUser } from "../../utils/auth";
import { createProject, parseProjectInput } from "../../utils/projects";
import { ensureUserRecord } from "../../utils/users";

/**
 * `POST /api/v1/projects` — создание проекта текущего пользователя.
 *
 * Приватный эндпоинт: требует серверную сессию Netlify Identity. Владелец
 * проекта берётся из записи `users`, найденной по сессии, а не из тела запроса,
 * поэтому создать проект для другого пользователя нельзя. Время создания
 * проставляет БД.
 *
 * @returns `Project` — созданный проект с кодом `201`.
 * @throws 400, если название пустое, поля неверного типа или адрес не `http(s)`.
 * @throws 401 «Требуется вход», если сессии нет или она недействительна.
 * @throws 500, если подключение к БД недоступно или запись не создалась.
 */
export default defineEventHandler(async (event): Promise<Project> => {
  const user = await requireUser();
  const record = await ensureUserRecord(user);
  const body: unknown = await readBody(event);
  const input = parseProjectInput(body);
  const project = await createProject(record.id, input);

  setResponseStatus(event, 201);

  return project;
});
