import { createHash } from "node:crypto";

/**
 * Алфавит системного хеша: цифры, строчные и заглавные латинские буквы.
 *
 * Base62 выбран потому, что все символы безопасны в URL без процентного
 * кодирования, а набор из 62 символов даёт чуть больше 5,9 бита на символ:
 * 8 символов — это около 47,6 бита энтропии.
 */
const ALPHABET =
  "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Основание системы счисления алфавита: длина {@link ALPHABET}. */
const BASE = 62n;

/**
 * Длина системного хеша по умолчанию.
 *
 * 8 символов достаточно, чтобы хеш был коротким в URL, а коллизии оставались
 * маловероятными для портфолио-проекта. Длину можно задать параметром функции.
 */
export const DEFAULT_SYSTEM_HASH_LENGTH = 8;

/**
 * Максимальная длина системного хеша.
 *
 * SHA-256 — 256 бит, в base62 это 43 символа. Более длинный хеш пришлось бы
 * дополнять нулями, что не добавляет энтропии и только удлиняет URL.
 */
const MAX_SYSTEM_HASH_LENGTH = 43;

/**
 * Создаёт короткий уникальный системный хеш из произвольной строки.
 *
 * Алгоритм собственный, без внешних библиотек: SHA-256 из `node:crypto`
 * переводится в base62, из результата берутся первые `length` символов.
 * Функция детерминирована — одинаковый источник всегда даёт одинаковый хеш,
 * поэтому при коллизии вызывающий код должен добавить к источнику соль.
 *
 * @param source — строка-источник хеша; обычно конкатенация идентификатора
 * пользователя и его имени.
 * @param length — длина результата, по умолчанию
 * {@link DEFAULT_SYSTEM_HASH_LENGTH}; допустимо от 1 до 43.
 * @returns Строка из символов base62 ровно длины `length`.
 * @throws TypeError — если `source` не строка или состоит только из пробелов.
 * @throws RangeError — если `length` не целое число от 1 до 43.
 * @example
 * ```ts
 * createSystemHash("identity-1:Иван"); // например, "k7Qm2xPa"
 * createSystemHash("identity-1:Иван", 12); // та же строка, 12 символов
 * ```
 */
export function createSystemHash(
  source: string,
  length: number = DEFAULT_SYSTEM_HASH_LENGTH,
): string {
  if (typeof source !== "string" || source.trim() === "") {
    throw new TypeError("Источник системного хеша должен быть непустой строкой");
  }

  if (
    !Number.isInteger(length) ||
    length < 1 ||
    length > MAX_SYSTEM_HASH_LENGTH
  ) {
    throw new RangeError(
      `Длина системного хеша должна быть целым числом от 1 до ${MAX_SYSTEM_HASH_LENGTH}`,
    );
  }

  const digest = createHash("sha256").update(source, "utf8").digest();

  // Переводим 256-битный дайджест в base62. Старшие разряды числа зависят от
  // всех байт дайджеста, поэтому первые символы распределены равномерно.
  let value = 0n;
  for (const byte of digest) {
    value = (value << 8n) | BigInt(byte);
  }

  let encoded = "";
  while (value > 0n) {
    encoded = ALPHABET[Number(value % BASE)] + encoded;
    value /= BASE;
  }

  return encoded.slice(0, length).padStart(length, "0");
}
