<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import type { CreateProjectInput } from "../types/project";

/**
 * Пропсы попап-формы: видимость, признак сохранения и текст серверной ошибки.
 */
interface Props {
  /** Показать форму. `false` — форма не рендерится вовсе. */
  open: boolean;
  /** Идёт сохранение: кнопки блокируются, чтобы не отправить проект дважды. */
  pending?: boolean;
  /** Текст ошибки сохранения с сервера; пустая строка — ошибки нет. */
  error?: string;
}

const props = withDefaults(defineProps<Props>(), {
  pending: false,
  error: "",
});

/**
 * События формы: закрытие и отправка проверенных полей.
 */
const emit = defineEmits<{
  /** Запрос закрыть форму без сохранения. */
  close: [];
  /** Отправка формы: проверенные поля нового проекта. */
  submit: [input: CreateProjectInput];
}>();

/** Название проекта; обязательное поле. */
const title = ref("");

/** Описание проекта; пустая строка — описания нет. */
const description = ref("");

/** Внешний адрес проекта; пустая строка — адреса нет. */
const url = ref("");

/** Адрес Git-репозитория; пустая строка — репозитория нет. */
const repositoryUrl = ref("");

/**
 * Ошибка проверки на клиенте (пустое название).
 *
 * Отдельно от серверной: сервер отвечает уже после отправки, а об этом поле
 * можно сказать сразу и связать текст с полем через `aria-describedby`.
 */
const validationError = ref("");

/** Поле названия: на него ставится фокус при открытии формы. */
const titleInput = ref<HTMLInputElement | null>(null);

/**
 * Сбрасывает значения и ставит фокус на первое поле при каждом открытии.
 *
 * Фокус переносится внутрь попапа, чтобы клавиатурный пользователь не остался
 * на кнопке под оверлеем; при закрытии форму возвращает фокус на кнопку
 * страница, которая её открыла.
 *
 * @param open — новое значение пропса `open`.
 */
watch(
  () => props.open,
  async (open) => {
    if (!open) {
      return;
    }

    title.value = "";
    description.value = "";
    url.value = "";
    repositoryUrl.value = "";
    validationError.value = "";

    await nextTick();
    titleInput.value?.focus();
  },
  { immediate: true },
);

/**
 * Проверяет форму и отправляет поля родителю.
 *
 * Обязательно только название: остальные поля сервер принимает пустыми, а
 * адреса проверяет он же (на клиенте их дополнительно ограничивает
 * `type="url"`). Пустой адрес отправляется как `null` — это значение сервер
 * понимает как «адреса нет».
 */
function handleSubmit(): void {
  const normalizedTitle = title.value.trim();

  if (normalizedTitle === "") {
    validationError.value = "Укажите название проекта.";
    titleInput.value?.focus();
    return;
  }

  validationError.value = "";
  emit("submit", {
    title: normalizedTitle,
    description: description.value.trim(),
    url: url.value.trim() || null,
    repositoryUrl: repositoryUrl.value.trim() || null,
  });
}
</script>

<template>
  <div
    v-if="open"
    class="project-form"
    role="dialog"
    aria-modal="true"
    aria-labelledby="project-form-heading"
    @keydown.esc="emit('close')"
  >
    <form class="project-form__dialog" @submit.prevent="handleSubmit">
      <h2 id="project-form-heading" class="project-form__title">
        Новый проект
      </h2>

      <p class="project-form__note">
        Название обязательно, остальные поля можно заполнить позже.
      </p>

      <label class="project-form__field" for="project-form-title">
        Название
        <input
          id="project-form-title"
          ref="titleInput"
          v-model="title"
          class="project-form__input"
          :class="{ 'project-form__input--invalid': validationError !== '' }"
          type="text"
          name="title"
          maxlength="200"
          autocomplete="off"
          :aria-invalid="validationError !== ''"
          aria-describedby="project-form-validation"
        >
      </label>

      <label class="project-form__field" for="project-form-description">
        Описание <span class="project-form__hint">(необязательно)</span>
        <textarea
          id="project-form-description"
          v-model="description"
          class="project-form__input project-form__input--multiline"
          name="description"
          rows="3"
          maxlength="2000"
        />
      </label>

      <label class="project-form__field" for="project-form-url">
        Адрес проекта <span class="project-form__hint">(необязательно)</span>
        <input
          id="project-form-url"
          v-model="url"
          class="project-form__input"
          type="url"
          name="url"
          maxlength="500"
          placeholder="https://"
          autocomplete="off"
        >
      </label>

      <label class="project-form__field" for="project-form-repository">
        Адрес репозитория
        <span class="project-form__hint">(необязательно)</span>
        <input
          id="project-form-repository"
          v-model="repositoryUrl"
          class="project-form__input"
          type="url"
          name="repositoryUrl"
          maxlength="500"
          placeholder="https://"
          autocomplete="off"
        >
      </label>

      <!-- Live-регионы существуют с момента открытия формы: текст ошибки
           появляется в них без перезагрузки страницы. -->
      <p
        id="project-form-validation"
        class="project-form__error"
        role="alert"
      >
        {{ validationError }}
      </p>
      <p class="project-form__error" role="alert">{{ error }}</p>

      <div class="project-form__actions">
        <button
          class="project-form__button"
          type="submit"
          :disabled="pending"
        >
          Сохранить
        </button>
        <button
          class="project-form__button project-form__button--secondary"
          type="button"
          :disabled="pending"
          @click="emit('close')"
        >
          Отмена
        </button>
      </div>
    </form>
  </div>
</template>
