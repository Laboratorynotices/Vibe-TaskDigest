import { beforeEach, describe, expect, test, vi } from "vitest";
import { mountSuspended, mockNuxtImport } from "@nuxt/test-utils/runtime";
import { ref } from "vue";
import MePage from "./me.vue";

const { useFetchMock } = vi.hoisted(() => ({
  useFetchMock: vi.fn(),
}));

mockNuxtImport("useFetch", () => useFetchMock);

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
 * Возвращает результат `useFetch`, который получает страница.
 *
 * @param data — данные ответа или `null`, если запрос не завершён.
 * @param options — состояние запроса: загрузка и код ошибки.
 * @returns Объект с ref-значениями, как у настоящего `useFetch`.
 */
function fetchResult(
  data: typeof currentUser | null,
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

describe("Личная страница пользователя", () => {
  beforeEach(() => {
    useFetchMock.mockReset();
  });

  test("показывает имя пользователя в заголовке", async () => {
    useFetchMock.mockReturnValue(fetchResult(currentUser));

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.get(".me-page__title").text()).toBe("Иван");
  });

  test("показывает нейтральную подпись, если имени нет", async () => {
    useFetchMock.mockReturnValue(fetchResult({ ...currentUser, name: null }));

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.get(".me-page__title").text()).toBe("Пользователь");
  });

  test("ведёт на публичную страницу по своему системному хешу", async () => {
    useFetchMock.mockReturnValue(fetchResult(currentUser));

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.get(".me-page__link").attributes("href")).toBe(
      "/users/aB3dE5fG",
    );
  });

  test("запрашивает приватный эндпоинт текущего пользователя", async () => {
    useFetchMock.mockReturnValue(fetchResult(currentUser));

    await mountSuspended(MePage);

    expect(useFetchMock.mock.calls[0]?.[0]).toBe("/api/v1/me-full");
  });

  test("без сессии просит войти и не показывает ссылку", async () => {
    useFetchMock.mockReturnValue(fetchResult(null, { statusCode: 401 }));

    const wrapper = await mountSuspended(MePage);

    const alert = wrapper.get(".me-page__status--error");
    expect(alert.attributes("role")).toBe("alert");
    expect(alert.text()).toBe("Личная страница доступна только после входа.");
    expect(wrapper.find(".me-page__title").exists()).toBe(false);
    expect(wrapper.find(".me-page__link").exists()).toBe(false);
  });

  test("на прочие ошибки показывает общий текст без ссылки", async () => {
    useFetchMock.mockReturnValue(fetchResult(null, { statusCode: 500 }));

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.get(".me-page__status--error").text()).toBe(
      "Не удалось загрузить данные профиля.",
    );
    expect(wrapper.find(".me-page__link").exists()).toBe(false);
  });

  test("во время загрузки пишет статус в live-регион", async () => {
    useFetchMock.mockReturnValue(fetchResult(null, { pending: true }));

    const wrapper = await mountSuspended(MePage);

    expect(wrapper.get("[role='status']").text()).toBe("Загрузка…");
    expect(wrapper.get(".me-page").attributes("aria-busy")).toBe("true");
  });
});
