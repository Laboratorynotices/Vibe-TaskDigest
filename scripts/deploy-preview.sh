#!/usr/bin/env bash
#
# Превью-деплой TaskDigest на Netlify с подключённой БД.
#
# Зачем: локально входить через Google нельзя (нет рантайма Netlify Identity),
# а платформенная сборка выполняется из GitHub и требует коммита. Поэтому
# проект собирается локально в контексте deploy-preview и публикуется как
# draft-деплой на алиас (по умолчанию `preview`), которому строка подключения
# к ветке БД передаётся переменной окружения деплоя.
#
# Использование: bun run deploy:preview
# Переменные: NETLIFY_DB_BRANCH (по умолчанию main), NETLIFY_PREVIEW_ALIAS
# (по умолчанию preview).
#
# Важно: строка подключения передаётся как обычная (не секретная) переменная
# деплоя и видна в интерфейсе Netlify. Это допустимо только для превью;
# в production строку подставляет сама платформа.
set -euo pipefail

# Работаем из корня проекта, чтобы скрипт можно было запускать из любого каталога.
cd "$(dirname "${BASH_SOURCE[0]}")/.."

NETLIFY="./node_modules/.bin/netlify"
BRANCH="${NETLIFY_DB_BRANCH:-main}"
ALIAS="${NETLIFY_PREVIEW_ALIAS:-preview}"

if [ ! -x "$NETLIFY" ]; then
  echo "Не найден локальный Netlify CLI ($NETLIFY). Выполните: bun install" >&2
  exit 1
fi

echo "→ Сборка в контексте deploy-preview…"
"$NETLIFY" build --context deploy-preview

# Строка подключения нужна функциям, но в терминал её не печатаем:
# в ней логин и пароль к базе.
echo "→ Получаем строку подключения к ветке БД «$BRANCH»…"
DBURL=$(
  "$NETLIFY" database status -b "$BRANCH" --json --show-credentials |
    node -e 'let s = "";
      process.stdin.on("data", (d) => (s += d));
      process.stdin.on("end", () => {
        const j = JSON.parse(s);
        const url =
          (j.database && j.database.connectionString) || j.connectionString || "";
        process.stdout.write(url);
      });'
)

if [ -z "$DBURL" ]; then
  echo "Не удалось получить строку подключения к ветке «$BRANCH»." >&2
  echo "Проверьте состояние: $NETLIFY database status -b $BRANCH" >&2
  exit 1
fi

echo "→ Публикуем превью на алиас «$ALIAS»…"
"$NETLIFY" deploy --no-build --alias "$ALIAS" --env "NETLIFY_DB_URL=$DBURL"

# Адрес сайта берём у CLI, чтобы не зашивать имя проекта в скрипт.
SITE_URL=$(
  "$NETLIFY" status --json 2>/dev/null |
    node -e 'let s = "";
      process.stdin.on("data", (d) => (s += d));
      process.stdin.on("end", () => {
        try {
          const j = JSON.parse(s);
          process.stdout.write((j.siteData && j.siteData["site-url"]) || "");
        } catch (e) {
          process.stdout.write("");
        }
      });'
)

if [ -n "$SITE_URL" ]; then
  PREVIEW_URL=$(printf '%s' "$SITE_URL" | sed "s|^https://|https://$ALIAS--|")
  echo
  echo "Адрес превью: $PREVIEW_URL"
  echo "Проверка, что БД подключена (ожидается 404, а не 500):"
  echo "  curl -s -o /dev/null -w '%{http_code}\\n' $PREVIEW_URL/api/v1/users/abc123"
else
  echo
  echo "Адрес превью: https://$ALIAS--<сайт>.netlify.app"
fi
