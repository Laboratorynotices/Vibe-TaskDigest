import { describe, expect, test } from "vitest";
import { mountSuspended } from "@nuxt/test-utils/runtime";
import { nextTick } from "vue";
import ProjectForm from "./ProjectForm.vue";

describe("ProjectForm", () => {
  test("не рендерится, пока форма закрыта", async () => {
    const wrapper = await mountSuspended(ProjectForm, {
      props: { open: false },
    });

    expect(wrapper.find(".project-form").exists()).toBe(false);
  });

  test("при открытии показывает диалог и поля с подписями", async () => {
    const wrapper = await mountSuspended(ProjectForm, {
      props: { open: true },
    });

    const dialog = wrapper.get(".project-form");
    expect(dialog.attributes("role")).toBe("dialog");
    expect(dialog.attributes("aria-modal")).toBe("true");
    expect(dialog.attributes("aria-labelledby")).toBe("project-form-heading");
    expect(wrapper.get("#project-form-heading").text()).toBe("Новый проект");
    expect(wrapper.find("label[for='project-form-title']").exists()).toBe(
      true,
    );
    expect(wrapper.find("label[for='project-form-description']").exists()).toBe(
      true,
    );
    expect(wrapper.find("label[for='project-form-url']").exists()).toBe(true);
    expect(
      wrapper.find("label[for='project-form-repository']").exists(),
    ).toBe(true);
  });

  test("переносит фокус на поле названия при открытии", async () => {
    const wrapper = await mountSuspended(ProjectForm, {
      props: { open: false },
      attachTo: document.body,
    });

    await wrapper.setProps({ open: true });
    await nextTick();

    expect(document.activeElement).toBe(
      wrapper.get("#project-form-title").element,
    );

    wrapper.unmount();
  });

  test("отправляет заполненные поля и обрезает пробелы", async () => {
    const wrapper = await mountSuspended(ProjectForm, {
      props: { open: true },
    });

    await wrapper.get("#project-form-title").setValue("  TaskDigest  ");
    await wrapper.get("#project-form-description").setValue(" Описание ");
    await wrapper
      .get("#project-form-url")
      .setValue("https://taskdigest.netlify.app/");
    await wrapper
      .get("#project-form-repository")
      .setValue("https://github.com/user/taskdigest");
    await wrapper.get("form").trigger("submit");

    expect(wrapper.emitted("submit")?.[0]).toEqual([
      {
        title: "TaskDigest",
        description: "Описание",
        url: "https://taskdigest.netlify.app/",
        repositoryUrl: "https://github.com/user/taskdigest",
      },
    ]);
  });

  test("пустые необязательные поля отправляются как null", async () => {
    const wrapper = await mountSuspended(ProjectForm, {
      props: { open: true },
    });

    await wrapper.get("#project-form-title").setValue("TaskDigest");
    await wrapper.get("form").trigger("submit");

    expect(wrapper.emitted("submit")?.[0]).toEqual([
      {
        title: "TaskDigest",
        description: "",
        url: null,
        repositoryUrl: null,
      },
    ]);
  });

  test("без названия не отправляет форму и помечает поле ошибкой", async () => {
    const wrapper = await mountSuspended(ProjectForm, {
      props: { open: true },
    });

    await wrapper.get("form").trigger("submit");

    expect(wrapper.emitted("submit")).toBeUndefined();
    expect(wrapper.get("#project-form-title").attributes("aria-invalid")).toBe(
      "true",
    );
    expect(
      wrapper.get("#project-form-title").attributes("aria-describedby"),
    ).toBe("project-form-validation");

    const validation = wrapper.get("#project-form-validation");
    expect(validation.attributes("role")).toBe("alert");
    expect(validation.text()).toBe("Укажите название проекта.");
  });

  test("кнопка «Отмена» просит закрыть форму", async () => {
    const wrapper = await mountSuspended(ProjectForm, {
      props: { open: true },
    });

    await wrapper.get(".project-form__button--secondary").trigger("click");

    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  test("Escape закрывает форму", async () => {
    const wrapper = await mountSuspended(ProjectForm, {
      props: { open: true },
    });

    await wrapper.get("#project-form-title").trigger("keydown", {
      key: "Escape",
    });

    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  test("показывает ошибку сохранения с сервера", async () => {
    const wrapper = await mountSuspended(ProjectForm, {
      props: { open: true, error: "Поле «адрес проекта» должно быть адресом" },
    });

    const errors = wrapper.findAll(".project-form__error");
    const serverError = errors[1];

    expect(serverError?.attributes("role")).toBe("alert");
    expect(serverError?.text()).toBe("Поле «адрес проекта» должно быть адресом");
  });

  test("блокирует кнопки во время сохранения", async () => {
    const wrapper = await mountSuspended(ProjectForm, {
      props: { open: true, pending: true },
    });

    const buttons = wrapper.findAll(".project-form__button");

    expect(
      buttons.every((button) => button.attributes("disabled") !== undefined),
    ).toBe(true);
  });
});
