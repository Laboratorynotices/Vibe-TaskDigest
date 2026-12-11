<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import ProjectForm from "../../components/ProjectForm.vue";
import type { CreateProjectInput, Project } from "~~/types/project";
import type { CurrentUser } from "~~/types/user";

/**
 * Приватные данные текущего пользователя.
 *
 * Эндпоинт `/api/v1/me-full` требует серверную сессию Netlify Identity и без
 * входа отвечает `401`, поэтому чужой профиль на странице получить нельзя.
 * Запрос ждётся на сервере: имя и адрес публичной страницы должны попасть в
 * HTML при первом рендере, а cookie сессии Nuxt передаёт во внутренний вызов
 * сам.
 */
const {
  data: me,
  pending,
  error,
} = await useFetch<CurrentUser>("/api/v1/me-full");

/**
 * Проекты текущего пользователя.
 *
 * Список тоже запрашивается на сервере: таблица проектов должна быть в HTML
 * при первом рендере. Эндпоинт приватный и фильтрует проекты по владельцу из
 * сессии, поэтому гостю он отвечает `401`, а таблица не показывается —
 * страница для гостя всё равно ограничена приглашением войти.
 */
const {
  data: projects,
  error: projectsError,
} = await useFetch<Project[]>("/api/v1/me-projects", {
  default: () => [],
});

/**
 * Запрет индексации поисковыми роботами.
 *
 * Страница предназначена только владельцу сессии и содержит настройки его
 * профиля, поэтому в поиске ей делать нечего. Meta-тег `robots` с `noindex`
 * попадает в HTML при серверном рендере и действует на всех языковых вариантах
 * маршрута (`/me`, `/ru/me`, `/en/me`); `nofollow` дополнительно запрещает
 * роботу переходить по ссылкам со страницы.
 */
useSeoMeta({
  robots: "noindex, nofollow",
});

/**
 * Имя для заголовка. Пустое имя из профиля заменяется нейтральной подписью,
 * чтобы заголовок не оставался пустым.
 */
const displayName = computed(() => me.value?.name?.trim() || "Пользователь");

/**
 * Адрес публичной страницы пользователя.
 *
 * Строится из системного хеша собственной записи, поэтому ссылка всегда ведёт
 * на свой профиль. Пустая строка — данные ещё не загружены или вход не
 * выполнен; в этом случае ссылки на странице нет.
 */
const publicPagePath = computed(() =>
  me.value ? `/users/${encodeURIComponent(me.value.systemHash)}` : "",
);

/**
 * Текст состояния загрузки для live-региона. Пустая строка — загрузка
 * завершена.
 */
const statusText = computed(() => (pending.value ? "Загрузка…" : ""));

/**
 * Текст ошибки для live-региона: отдельно для гостя (нет сессии) и для
 * остальных сбоев (сеть, ошибка сервера).
 */
const errorMessage = computed(() => {
  if (!error.value) {
    return "";
  }

  return error.value.statusCode === 401
    ? "Личная страница доступна только после входа."
    : "Не удалось загрузить данные профиля.";
});

/**
 * Список проектов для вывода. `default` у `useFetch` уже даёт пустой массив,
 * а это выражение страхует шаблон от `undefined`, пока данные не пришли.
 */
const projectList = computed(() => projects.value ?? []);

/**
 * Текст ошибки загрузки проектов для live-региона. Пустая строка — ошибки нет.
 *
 * Признак «проектов нет» показывается только вместе с успешной загрузкой:
 * иначе сбой запроса выглядел бы как пустой список.
 */
const projectsErrorMessage = computed(() =>
  projectsError.value ? "Не удалось загрузить список проектов." : "",
);

/** Открыта ли попап-форма создания проекта. */
const isFormOpen = ref(false);

/** Идёт ли сохранение проекта: блокирует кнопки формы. */
const isSaving = ref(false);

/** Текст ошибки сохранения проекта; пустая строка — ошибки нет. */
const saveError = ref("");

/**
 * Кнопка «Новый проект»: на неё возвращается фокус после закрытия формы,
 * чтобы клавиатурный пользователь не терял место на странице.
 */
const createButton = ref<HTMLButtonElement | null>(null);

/**
 * Открывает форму и сбрасывает ошибку прошлой попытки сохранения.
 */
function openForm(): void {
  saveError.value = "";
  isFormOpen.value = true;
}

/**
 * Закрывает форму и возвращает фокус на кнопку, которая её открыла.
 */
function closeForm(): void {
  isFormOpen.value = false;
  void nextTick(() => createButton.value?.focus());
}

/**
 * Приводит ошибку сохранения к тексту для пользователя.
 *
 * Сообщение сервера показывается как есть: сервер отвечает `400` с понятным
 * русским текстом о неверном поле. Для `401` нужен отдельный текст — сессия
 * истекла. Остальные сбои (сеть, `500`) получают общий текст, чтобы не
 * показывать внутренние подробности.
 *
 * @param cause — ошибка, пойманная вокруг `$fetch`.
 * @returns Текст для live-региона формы.
 */
function describeSaveError(cause: unknown): string {
  if (typeof cause === "object" && cause !== null) {
    const error_ = cause as {
      statusCode?: unknown;
      data?: { statusMessage?: unknown };
    };

    if (error_.statusCode === 401) {
      return "Сессия истекла, войдите заново.";
    }

    const serverMessage = error_.data?.statusMessage;

    if (typeof serverMessage === "string" && serverMessage.trim() !== "") {
      return serverMessage;
    }
  }

  return "Не удалось сохранить проект. Попробуйте ещё раз.";
}

/**
 * Сохраняет новый проект и добавляет его в таблицу.
 *
 * Владелец проекта не передаётся: сервер берёт его из сессии. Созданная запись
 * ставится в начало списка — сервер отдаёт проекты новыми сверху, поэтому
 * порядок совпадает с порядком после перезагрузки страницы.
 *
 * @param input — проверенные поля формы.
 */
async function handleSubmit(input: CreateProjectInput): Promise<void> {
  if (isSaving.value) {
    return;
  }

  isSaving.value = true;
  saveError.value = "";

  try {
    const created = await $fetch<Project>("/api/v1/projects", {
      method: "POST",
      body: input,
    });

    projects.value = [created, ...(projects.value ?? [])];
    closeForm();
  } catch (cause) {
    saveError.value = describeSaveError(cause);
  } finally {
    isSaving.value = false;
  }
}
</script>

<template>
  <main class="me-page" :aria-busy="pending">
    <!-- Контейнеры live-регионов существуют всегда: текст появляется в них без
         перезагрузки страницы, и скринридер его озвучивает. -->
    <p class="me-page__status" role="status">{{ statusText }}</p>
    <p class="me-page__status me-page__status--error" role="alert">
      {{ errorMessage }}
    </p>

    <section v-if="me" class="me-page__content">
      <h1 class="me-page__title">{{ displayName }}</h1>
      <p class="me-page__note">
        Позже здесь можно будет изменить информацию о себе.
      </p>
      <NuxtLink class="me-page__link" :to="publicPagePath">
        Открыть публичную страницу
      </NuxtLink>

      <section class="me-page__projects" aria-labelledby="me-page-projects">
        <div class="me-page__projects-header">
          <h2 id="me-page-projects" class="me-page__projects-title">
            Мои проекты
          </h2>
          <button
            ref="createButton"
            class="me-page__button"
            type="button"
            :disabled="isSaving"
            @click="openForm"
          >
            Новый проект
          </button>
        </div>

        <p class="me-page__status me-page__status--error" role="alert">
          {{ projectsErrorMessage }}
        </p>

        <p
          v-if="projectList.length === 0 && projectsErrorMessage === ''"
          class="me-page__projects-empty"
        >
          Проектов пока нет.
        </p>

        <table v-if="projectList.length > 0" class="me-page__projects-table">
          <thead>
            <tr>
              <th class="me-page__projects-column" scope="col">Проект</th>
              <th class="me-page__projects-column" scope="col">Описание</th>
              <th class="me-page__projects-column" scope="col">Ссылки</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="project in projectList"
              :key="project.id"
              class="me-page__project"
            >
              <th class="me-page__project-title" scope="row">
                {{ project.title }}
              </th>
              <td class="me-page__project-description">
                {{ project.description || "—" }}
              </td>
              <td class="me-page__project-links">
                <ul
                  v-if="project.url || project.repositoryUrl"
                  class="me-page__project-link-list"
                >
                  <li v-if="project.url" class="me-page__project-link-item">
                    <a
                      class="me-page__project-link"
                      :href="project.url"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Сайт
                    </a>
                  </li>
                  <li
                    v-if="project.repositoryUrl"
                    class="me-page__project-link-item"
                  >
                    <a
                      class="me-page__project-link"
                      :href="project.repositoryUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Репозиторий
                    </a>
                  </li>
                </ul>
                <span v-else>—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <ProjectForm
        :open="isFormOpen"
        :pending="isSaving"
        :error="saveError"
        @close="closeForm"
        @submit="handleSubmit"
      />
    </section>
  </main>
</template>
