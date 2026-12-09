<script setup lang="ts">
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
        Позже здесь можно будет изменить информацию о себе и управлять
        проектами.
      </p>
      <NuxtLink class="me-page__link" :to="publicPagePath">
        Открыть публичную страницу
      </NuxtLink>
    </section>
  </main>
</template>
