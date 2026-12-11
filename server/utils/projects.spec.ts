// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  createProject,
  listUserProjects,
  parseProjectInput,
} from "./projects";

const { sqlMock, getDatabaseMock } = vi.hoisted(() => ({
  sqlMock: vi.fn(),
  getDatabaseMock: vi.fn(),
}));

vi.mock("@netlify/database", () => ({
  getDatabase: getDatabaseMock,
}));

/**
 * Строка таблицы `projects`, которую «возвращает» БД.
 */
const projectRow = {
  id: 7,
  title: "TaskDigest",
  description: "Портфолио-проект",
  url: "https://taskdigest.netlify.app/",
  repositoryUrl: null,
  createdAt: new Date("2026-12-10T12:00:00.000Z"),
};

/**
 * Достаёт текст запроса из вызова мока `sql` по его номеру.
 *
 * @param index — номер вызова, начиная с нуля.
 * @returns Склеенный текст SQL без подставленных параметров.
 */
function queryText(index = 0): string {
  const [strings] = sqlMock.mock.calls[index] as [TemplateStringsArray];

  return Array.from(strings).join("?");
}

/**
 * Достаёт параметры вызова мока `sql` по его номеру.
 *
 * @param index — номер вызова, начиная с нуля.
 * @returns Массив значений, переданных в запрос.
 */
function queryValues(index = 0): unknown[] {
  const [, ...values] = sqlMock.mock.calls[index] as [
    TemplateStringsArray,
    ...unknown[],
  ];

  return values;
}

describe("parseProjectInput", () => {
  test("принимает название и обрезает пробелы по краям", () => {
    const input = parseProjectInput({ title: "  TaskDigest  " });

    expect(input).toEqual({
      title: "TaskDigest",
      description: "",
      url: null,
      repositoryUrl: null,
    });
  });

  test("сохраняет описание и адреса", () => {
    const input = parseProjectInput({
      title: "TaskDigest",
      description: " Учёт времени ",
      url: "https://taskdigest.netlify.app/",
      repositoryUrl: "https://github.com/user/taskdigest",
    });

    expect(input.description).toBe("Учёт времени");
    expect(input.url).toBe("https://taskdigest.netlify.app/");
    expect(input.repositoryUrl).toBe("https://github.com/user/taskdigest");
  });

  test("превращает пустые адреса в null", () => {
    const input = parseProjectInput({
      title: "TaskDigest",
      url: "   ",
      repositoryUrl: "",
    });

    expect(input.url).toBeNull();
    expect(input.repositoryUrl).toBeNull();
  });

  test("игнорирует неизвестные поля тела", () => {
    const input = parseProjectInput({ title: "TaskDigest", userId: 42 });

    expect(input).not.toHaveProperty("userId");
  });

  test("отклоняет пустое название", () => {
    expect(() => parseProjectInput({ title: "   " })).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
    expect(() => parseProjectInput({})).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
  });

  test("отклоняет слишком длинное название", () => {
    expect(() => parseProjectInput({ title: "a".repeat(201) })).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
  });

  test("отклоняет нестроковые значения", () => {
    expect(() => parseProjectInput({ title: 42 })).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
    expect(() =>
      parseProjectInput({ title: "TaskDigest", description: ["текст"] }),
    ).toThrow(expect.objectContaining({ statusCode: 400 }));
  });

  test("отклоняет тело, которое не является объектом", () => {
    expect(() => parseProjectInput(null)).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
    expect(() => parseProjectInput("TaskDigest")).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
    expect(() => parseProjectInput(["TaskDigest"])).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
  });

  test("отклоняет адрес без схемы http или https", () => {
    expect(() =>
      parseProjectInput({ title: "TaskDigest", url: "javascript:alert(1)" }),
    ).toThrow(expect.objectContaining({ statusCode: 400 }));
    expect(() =>
      parseProjectInput({ title: "TaskDigest", url: "/projects/1" }),
    ).toThrow(expect.objectContaining({ statusCode: 400 }));
    expect(() =>
      parseProjectInput({ title: "TaskDigest", url: "taskdigest.netlify.app" }),
    ).toThrow(expect.objectContaining({ statusCode: 400 }));
  });

  test("отклоняет слишком длинный адрес", () => {
    const url = `https://example.com/${"a".repeat(500)}`;

    expect(() => parseProjectInput({ title: "TaskDigest", url })).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
  });
});

describe("createProject", () => {
  beforeEach(() => {
    sqlMock.mockReset();
    getDatabaseMock.mockReset();
    getDatabaseMock.mockReturnValue({ sql: sqlMock });
  });

  test("вставляет проект и возвращает публичные поля", async () => {
    sqlMock.mockResolvedValueOnce([projectRow]);

    const project = await createProject(1, {
      title: "TaskDigest",
      description: "Портфолио-проект",
      url: "https://taskdigest.netlify.app/",
      repositoryUrl: null,
    });

    expect(project).toEqual({
      id: 7,
      title: "TaskDigest",
      description: "Портфолио-проект",
      url: "https://taskdigest.netlify.app/",
      repositoryUrl: null,
      createdAt: "2026-12-10T12:00:00.000Z",
    });
    expect(project.createdAt).toBe("2026-12-10T12:00:00.000Z");
  });

  test("передаёт владельца и поля параметрами", async () => {
    sqlMock.mockResolvedValueOnce([projectRow]);

    await createProject(1, {
      title: "TaskDigest",
      description: "",
      url: null,
      repositoryUrl: null,
    });

    expect(queryText()).not.toContain("TaskDigest");
    expect(queryValues()).toEqual([1, "TaskDigest", "", null, null]);
  });

  test("поддерживает строковую дату из драйвера", async () => {
    sqlMock.mockResolvedValueOnce([
      { ...projectRow, createdAt: "2026-12-10T12:00:00.000Z" },
    ]);

    const project = await createProject(1, {
      title: "TaskDigest",
      description: "",
      url: null,
      repositoryUrl: null,
    });

    expect(project.createdAt).toBe("2026-12-10T12:00:00.000Z");
  });

  test("бросает 500 без корректного владельца", async () => {
    await expect(
      createProject(0, {
        title: "TaskDigest",
        description: "",
        url: null,
        repositoryUrl: null,
      }),
    ).rejects.toMatchObject({ statusCode: 500 });
    expect(sqlMock).not.toHaveBeenCalled();
  });

  test("бросает 500, если БД не вернула строку", async () => {
    sqlMock.mockResolvedValueOnce([]);

    await expect(
      createProject(1, {
        title: "TaskDigest",
        description: "",
        url: null,
        repositoryUrl: null,
      }),
    ).rejects.toMatchObject({ statusCode: 500 });
  });

  test("пробрасывает ошибки БД", async () => {
    const failure = new Error("connect ECONNREFUSED");
    sqlMock.mockRejectedValueOnce(failure);

    await expect(
      createProject(1, {
        title: "TaskDigest",
        description: "",
        url: null,
        repositoryUrl: null,
      }),
    ).rejects.toBe(failure);
  });
});

describe("listUserProjects", () => {
  beforeEach(() => {
    sqlMock.mockReset();
    getDatabaseMock.mockReset();
    getDatabaseMock.mockReturnValue({ sql: sqlMock });
  });

  test("возвращает проекты пользователя", async () => {
    sqlMock.mockResolvedValueOnce([projectRow]);

    const projects = await listUserProjects(1);

    expect(projects).toEqual([
      {
        id: 7,
        title: "TaskDigest",
        description: "Портфолио-проект",
        url: "https://taskdigest.netlify.app/",
        repositoryUrl: null,
        createdAt: "2026-12-10T12:00:00.000Z",
      },
    ]);
  });

  test("фильтрует список по владельцу параметром", async () => {
    sqlMock.mockResolvedValueOnce([]);

    await listUserProjects(3);

    expect(queryText()).toContain("WHERE user_id = ?");
    expect(queryValues()).toEqual([3]);
  });

  test("возвращает пустой массив, если проектов нет", async () => {
    sqlMock.mockResolvedValueOnce([]);

    await expect(listUserProjects(1)).resolves.toEqual([]);
  });

  test("бросает 500 без корректного владельца", async () => {
    await expect(listUserProjects(0)).rejects.toMatchObject({
      statusCode: 500,
    });
    await expect(listUserProjects(Number.NaN)).rejects.toMatchObject({
      statusCode: 500,
    });
    expect(sqlMock).not.toHaveBeenCalled();
  });

  test("пробрасывает ошибки БД", async () => {
    const failure = new Error("relation \"projects\" does not exist");
    sqlMock.mockRejectedValueOnce(failure);

    await expect(listUserProjects(1)).rejects.toBe(failure);
  });
});
