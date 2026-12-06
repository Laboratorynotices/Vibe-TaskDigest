// @vitest-environment node
import { describe, expect, test } from "vitest";
import {
  createSystemHash,
  DEFAULT_SYSTEM_HASH_LENGTH,
} from "./systemHash";

/** Регулярное выражение допустимого алфавита: base62. */
const BASE62_PATTERN = /^[0-9a-zA-Z]+$/;

describe("createSystemHash", () => {
  test("возвращает хеш длиной 8 символов по умолчанию", () => {
    const hash = createSystemHash("identity-1:Иван");

    expect(hash).toHaveLength(DEFAULT_SYSTEM_HASH_LENGTH);
    expect(hash).toMatch(BASE62_PATTERN);
  });

  test("детерминирован: одинаковый источник даёт одинаковый хеш", () => {
    expect(createSystemHash("identity-1:Иван")).toBe(
      createSystemHash("identity-1:Иван"),
    );
  });

  test("разные источники дают разные хеши", () => {
    expect(createSystemHash("identity-1:Иван")).not.toBe(
      createSystemHash("identity-1:Пётр"),
    );
  });

  test("не склеивает источник без разделителя", () => {
    expect(createSystemHash("ab:c")).not.toBe(createSystemHash("a:bc"));
  });

  test("поддерживает настраиваемую длину", () => {
    expect(createSystemHash("identity-1:Иван", 4)).toHaveLength(4);
    expect(createSystemHash("identity-1:Иван", 43)).toHaveLength(43);
  });

  test("дополняет короткий результат ведущими нулями", () => {
    const hash = createSystemHash("identity-1:Иван", 43);

    expect(hash).toHaveLength(43);
    expect(hash).toMatch(BASE62_PATTERN);
  });

  test("допускает юникод и разные регистры", () => {
    expect(createSystemHash("identity-1:ЁЖИК")).toMatch(BASE62_PATTERN);
    expect(createSystemHash("identity-1:ёжик")).not.toBe(
      createSystemHash("identity-1:ЁЖИК"),
    );
  });

  test("бросает TypeError на пустом источнике", () => {
    expect(() => createSystemHash("")).toThrow(TypeError);
    expect(() => createSystemHash("   ")).toThrow(TypeError);
  });

  test("бросает RangeError на некорректной длине", () => {
    expect(() => createSystemHash("identity-1:Иван", 0)).toThrow(RangeError);
    expect(() => createSystemHash("identity-1:Иван", -1)).toThrow(RangeError);
    expect(() => createSystemHash("identity-1:Иван", 44)).toThrow(RangeError);
    expect(() => createSystemHash("identity-1:Иван", 3.5)).toThrow(RangeError);
  });
});
