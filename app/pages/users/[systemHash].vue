<script setup lang="ts">
import type { PublicUser } from "~~/types/user";

/**
 * Маршрут страницы: из него берётся системный хеш пользователя.
 */
const route = useRoute();

/**
 * Системный хеш из пути `/users/:systemHash`.
 *
 * Параметр маршрута может быть массивом (для повторяющихся сегментов) или
 * отсутствовать; в обоих случаях подставляется пустая строка, и сервер отвечает
 * `404`. Значение попадает в адрес запроса только после процентного кодирования.
 */
const systemHash = computed(() => {
  const value = route.params.systemHash;

  return Array.isArray(value) ? (value[0] ?? "") : String(value ?? "");
});

/**
 * Адрес публичного эндпоинта с данными пользователя.
 *
 * Задан вычисляемым, чтобы при переходе между страницами разных пользователей
 * без перемонтирования компонента запрос выполнялся заново.
 */
const userUrl = computed(
  () => `/api/v1/users/${encodeURIComponent(systemHash.value)}`,
);

/**
 * Данные пользователя из публичного API.
 *
 * Запрос ждётся на сервере: имя должно попасть в HTML при первом рендере, без
 * ожидания гидратации.
 */
const {
  data: user,
  pending,
  error,
} = await useFetch<PublicUser>(userUrl);

/**
 * Имя пользователя для заголовка. Пустое имя из профиля заменяется нейтральной
 * подписью, чтобы заголовок не оставался пустым. Пока пользователь не загружен
 * (или не найден), заголовка нет — вместо него показывает live-регион.
 */
const displayName = computed(() => {
  if (!user.value) {
    return "";
  }

  return user.value.name.trim() || "Пользователь";
});

/**
 * Текст состояния загрузки для live-региона. Пустая строка — загрузка
 * завершена.
 */
const statusText = computed(() => (pending.value ? "Загрузка…" : ""));

/**
 * Текст ошибки для live-региона: отдельно для отсутствующего пользователя и
 * для остальных сбоев (сеть, ошибка сервера).
 */
const errorMessage = computed(() => {
  if (!error.value) {
    return "";
  }

  return error.value.statusCode === 404
    ? "Пользователь не найден."
    : "Не удалось загрузить данные пользователя.";
});
</script>

<template>
  <main class="user-page" :aria-busy="pending">
    <!-- Контейнеры live-регионов существуют всегда: текст появляется в них без
         перезагрузки страницы, и скринридер его озвучивает. -->
    <p class="user-page__status" role="status">{{ statusText }}</p>
    <p class="user-page__status user-page__status--error" role="alert">
      {{ errorMessage }}
    </p>

    <h1 v-if="displayName" class="user-page__title">{{ displayName }}</h1>
  </main>
</template>
