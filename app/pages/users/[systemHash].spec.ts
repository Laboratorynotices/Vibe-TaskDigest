import { beforeEach, describe, expect, test, vi } from "vitest";
import { mountSuspended, mockNuxtImport } from "@nuxt/test-utils/runtime";
import { ref } from "vue";
import UserPage from "./[systemHash].vue";

const { useFetchMock } = vi.hoisted(() => ({
  useFetchMock: vi.fn(),
}));

mockNuxtImport("useFetch", () => useFetchMock);

/**
 * Маршрут страницы: хеш пользователя из пути.
 *
 * Помимо `params` содержатся поля, которые читают плагины Nuxt (canonical-ссылки
 * используют `query` и `path`).
 */
const route = {
  params: { systemHash: "aB3dE5fG" },
  query: {},
  path: "/users/aB3dE5fG",
  fullPath: "/users/aB3dE5fG",
  hash: "",
  name: "users-systemHash",
};

mockNuxtImport("useRoute", () => () => route);

/**
 * Возвращает результат `useFetch`, который получает страница.
 *
 * @param data — данные ответа или `null`, если запрос не завершён.
 * @param options — состояние запроса: загрузка и ошибка.
 * @returns Объект с ref-значениями, как у настоящего `useFetch`.
 */
function fetchResult(
  data: { name: string } | null,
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

describe("Страница пользователя", () => {
  beforeEach(() => {
    useFetchMock.mockReset();
  });

  test("показывает имя пользователя в заголовке", async () => {
    useFetchMock.mockReturnValue(fetchResult({ name: "Иван" }));

    const wrapper = await mountSuspended(UserPage);

    expect(wrapper.get(".user-page__title").text()).toBe("Иван");
  });

  test("показывает нейтральную подпись, если имени нет", async () => {
    useFetchMock.mockReturnValue(fetchResult({ name: "   " }));

    const wrapper = await mountSuspended(UserPage);

    expect(wrapper.get(".user-page__title").text()).toBe("Пользователь");
  });

  test("запрашивает эндпоинт с хешем из пути", async () => {
    useFetchMock.mockReturnValue(fetchResult({ name: "Иван" }));

    await mountSuspended(UserPage);

    const [url] = useFetchMock.mock.calls[0] as [{ value: string }];
    expect(url.value).toBe("/api/v1/users/aB3dE5fG");
  });

  test("сообщает об отсутствии пользователя", async () => {
    useFetchMock.mockReturnValue(fetchResult(null, { statusCode: 404 }));

    const wrapper = await mountSuspended(UserPage);

    const alert = wrapper.get(".user-page__status--error");
    expect(alert.attributes("role")).toBe("alert");
    expect(alert.text()).toBe("Пользователь не найден.");
    expect(wrapper.find(".user-page__title").exists()).toBe(false);
  });

  test("на прочие ошибки показывает общий текст", async () => {
    useFetchMock.mockReturnValue(fetchResult(null, { statusCode: 500 }));

    const wrapper = await mountSuspended(UserPage);

    expect(wrapper.get(".user-page__status--error").text()).toBe(
      "Не удалось загрузить данные пользователя.",
    );
  });

  test("во время загрузки пишет статус в live-регион", async () => {
    useFetchMock.mockReturnValue(fetchResult(null, { pending: true }));

    const wrapper = await mountSuspended(UserPage);

    const status = wrapper.get("[role='status']");
    expect(status.text()).toBe("Загрузка…");
    expect(wrapper.get(".user-page").attributes("aria-busy")).toBe("true");
  });
});
