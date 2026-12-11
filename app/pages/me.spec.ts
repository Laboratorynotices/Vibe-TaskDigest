import { beforeEach, describe, expect, test, vi } from "vitest";
import { mountSuspended, mockNuxtImport } from "@nuxt/test-utils/runtime";
import { flushPromises } from "@vue/test-utils";
import { ref } from "vue";
import type { Project } from "~~/types/project";
import MePage from "./me.vue";

const { useFetchMock, fetchMock } = vi.hoisted(() => ({
  useFetchMock: vi.fn(),
  fetchMock: vi.fn(),
}));

mockNuxtImport("useFetch", () => useFetchMock);
mockNuxtImport("$fetch", () => fetchMock);

/**
 * Данные текущего пользователя, которые «возвращает» эндпоинт `/api/v1/me-full`.
 */
const currentUser = {
  id: "identity-1",
  name: "Иван",
  pictureUrl: null,
  provider: "google",
  roles: [],
  systemHash: "aB3dE5fG",
  registeredAt: "2026-11-20T10:00:00.000Z",
  lastLoginAt: "2026-12-05T09:30:00.000Z",
};

/**
 * Проект, который «возвращает» эндпоинт `/api/v1/me-projects`.
 */
const project: Project = {
  id: 7,
  title: "TaskDigest",
  description: "Портфолио-проект",
  url: "https://taskdigest.netlify.app/",
  repositoryUrl: "https://github.com/user/taskdigest",
  createdAt: "2026-12-10T12:00:00.000Z",
};

/**
 * Результат `useFetch` для конкретного запроса.
 *
 * @param data — данные ответа или `null`, если запрос не завершён.
 * @param options — состояние запроса: загрузка и код ошибки.
 * @returns Объект с ref-значениями, как у настоящего `useFetch`.
 */
function fetchResult<T>(
  data: T | null,
  options: { pending?: boolean; statusCode?: number } = {},
) {
  return {
    data: ref(data),
    pending: ref(options.pending ?? false),
    error: ref(
      options.statusCode === undefined
        ? null
        : { statusCode: options.statusCode },
    ),
  };
}

/**
 * Настраивает оба запроса страницы: профиль и список проектов.
 *
 * @param options — состояние профиля и проектов.
 */
function mockPage(
  options: {
    me?: typeof currentUser | null;
    mePending?: boolean;
    meStatus?: number;
    projects?: Project[];
    projectsStatus?: number;
  } = {},
) {
  const meResult = fetchResult(options.me ?? null, {
    pending: options.mePending,
    statusCode: options.meStatus,
  });
  const projectsResult = fetchResult(options.projects ?? [], {
    statusCode: options.projectsStatus,
  });

  useFetchMock.mockImplementation((url: string) =>
    url === "/api/v1/me-full" ? meResult : projectsResult,
  );
}

describe("Личная страница пользователя", () => {
  beforeEach(() => {
    useFetchMock.mockReset();
    fetchMock.mockReset();
  });

  test("показывает имя пользователя в заголовке", async () => {
    mockPage({ me: currentUser });

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.get(".me-page__title").text()).toBe("Иван");
  });

  test("показывает нейтральную подпись, если имени нет", async () => {
    mockPage({ me: { ...currentUser, name: null } });

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.get(".me-page__title").text()).toBe("Пользователь");
  });

  test("ведёт на публичную страницу по своему системному хешу", async () => {
    mockPage({ me: currentUser });

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.get(".me-page__link").attributes("href")).toBe(
      "/users/aB3dE5fG",
    );
  });

  test("запрашивает профиль и проекты текущего пользователя", async () => {
    mockPage({ me: currentUser });

    await mountSuspended(MePage);

    expect(useFetchMock.mock.calls[0]?.[0]).toBe("/api/v1/me-full");
    expect(useFetchMock.mock.calls[1]?.[0]).toBe("/api/v1/me-projects");
  });

  test("без сессии просит войти и не показывает ссылку", async () => {
    mockPage({ meStatus: 401, projectsStatus: 401 });

    const wrapper = await mountSuspended(MePage);

    const alert = wrapper.get(".me-page__status--error");
    expect(alert.attributes("role")).toBe("alert");
    expect(alert.text()).toBe("Личная страница доступна только после входа.");
    expect(wrapper.find(".me-page__title").exists()).toBe(false);
    expect(wrapper.find(".me-page__link").exists()).toBe(false);
    expect(wrapper.find(".me-page__projects").exists()).toBe(false);
  });

  test("на прочие ошибки показывает общий текст без ссылки", async () => {
    mockPage({ meStatus: 500 });

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.get(".me-page__status--error").text()).toBe(
      "Не удалось загрузить данные профиля.",
    );
    expect(wrapper.find(".me-page__link").exists()).toBe(false);
  });

  test("во время загрузки пишет статус в live-регион", async () => {
    mockPage({ mePending: true });

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.get("[role='status']").text()).toBe("Загрузка…");
    expect(wrapper.get(".me-page").attributes("aria-busy")).toBe("true");
  });

  test("показывает проекты пользователя в таблице", async () => {
    mockPage({ me: currentUser, projects: [project] });

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.get(".me-page__project-title").text()).toBe("TaskDigest");
    expect(wrapper.get(".me-page__project-description").text()).toBe(
      "Портфолио-проект",
    );

    const links = wrapper.findAll(".me-page__project-link");
    expect(links.map((link) => link.attributes("href"))).toEqual([
      "https://taskdigest.netlify.app/",
      "https://github.com/user/taskdigest",
    ]);
  });

  test("сообщает, что проектов пока нет", async () => {
    mockPage({ me: currentUser, projects: [] });

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.get(".me-page__projects-empty").text()).toBe(
      "Проектов пока нет.",
    );
    expect(wrapper.find(".me-page__projects-table").exists()).toBe(false);
  });

  test("на ошибку загрузки проектов показывает текст и не пишет, что их нет", async () => {
    mockPage({ me: currentUser, projectsStatus: 500 });

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.text()).toContain("Не удалось загрузить список проектов.");
    expect(wrapper.find(".me-page__projects-empty").exists()).toBe(false);
  });

  test("форма скрыта, пока пользователь не нажал кнопку", async () => {
    mockPage({ me: currentUser });

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.find(".project-form").exists()).toBe(false);
  });

  test("кнопка «Новый проект» открывает попап-форму", async () => {
    mockPage({ me: currentUser });

    const wrapper = await mountSuspended(MePage);

    await wrapper.get(".me-page__button").trigger("click");

    const dialog = wrapper.get(".project-form");
    expect(dialog.attributes("role")).toBe("dialog");
    expect(wrapper.find("#project-form-title").exists()).toBe(true);
  });

  test("сохранение отправляет проект и добавляет запись в таблицу", async () => {
    mockPage({ me: currentUser, projects: [] });
    fetchMock.mockResolvedValue({ ...project, id: 8, title: "Новый проект" });

    const wrapper = await mountSuspended(MePage);

    await wrapper.get(".me-page__button").trigger("click");
    await wrapper.get("#project-form-title").setValue("Новый проект");
    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(fetchMock).toHaveBeenCalledWith("/api/v1/projects", {
      method: "POST",
      body: {
        title: "Новый проект",
        description: "",
        url: null,
        repositoryUrl: null,
      },
    });
    expect(wrapper.get(".me-page__project-title").text()).toBe("Новый проект");
    expect(wrapper.find(".project-form").exists()).toBe(false);
  });

  test("ошибку сохранения показывает в форме и оставляет её открытой", async () => {
    mockPage({ me: currentUser, projects: [] });
    fetchMock.mockRejectedValue({
      statusCode: 400,
      data: { statusMessage: "Поле «адрес проекта» должно быть адресом" },
    });

    const wrapper = await mountSuspended(MePage);

    await wrapper.get(".me-page__button").trigger("click");
    await wrapper.get("#project-form-title").setValue("Новый проект");
    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(wrapper.find(".project-form").exists()).toBe(true);
    expect(wrapper.text()).toContain("Поле «адрес проекта» должно быть адресом");
    expect(wrapper.find(".me-page__projects-empty").exists()).toBe(true);
  });

  test("при истёкшей сессии просит войти заново", async () => {
    mockPage({ me: currentUser, projects: [] });
    fetchMock.mockRejectedValue({ statusCode: 401 });

    const wrapper = await mountSuspended(MePage);

    await wrapper.get(".me-page__button").trigger("click");
    await wrapper.get("#project-form-title").setValue("Новый проект");
    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(wrapper.text()).toContain("Сессия истекла, войдите заново.");
  });

  test("закрытие формы возвращает фокус на кнопку", async () => {
    mockPage({ me: currentUser });

    const wrapper = await mountSuspended(MePage, {
      attachTo: document.body,
    });

    await wrapper.get(".me-page__button").trigger("click");
    await wrapper.get(".project-form__button--secondary").trigger("click");
    await flushPromises();

    expect(document.activeElement).toBe(
      wrapper.get(".me-page__button").element,
    );

    wrapper.unmount();
  });
});
