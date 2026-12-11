import type { Project } from "~~/types/project";
import { requireUser } from "../../utils/auth";
import { listUserProjects } from "../../utils/projects";
import { ensureUserRecord } from "../../utils/users";

/**
 * `GET /api/v1/me-projects` — проекты текущего пользователя.
 *
 * Приватный эндпоинт: требует серверную сессию Netlify Identity. Список всегда
 * фильтруется по владельцу из сессии, поэтому чужие проекты по этому адресу не
 * получить (чужие проекты доступны только в публичной статистике и отдельными
 * эндпоинтами, которых пока нет).
 *
 * @returns Массив `Project`, новые сверху; пустой массив, если проектов нет.
 * @throws 401 «Требуется вход», если сессии нет или она недействительна.
 * @throws 500, если подключение к БД недоступно.
 */
export default defineEventHandler(async (): Promise<Project[]> => {
  const user = await requireUser();
  const record = await ensureUserRecord(user);

  return listUserProjects(record.id);
});
