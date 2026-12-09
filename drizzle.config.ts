import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: './db/schema.ts',
  out: 'netlify/database/migrations',
  dbCredentials: {
    // Строку подключения к Netlify DB платформа передаёт в `NETLIFY_DB_URL`.
    // Устаревшее имя `NETLIFY_DATABASE_URL` относится к снятому расширению
    // `@netlify/neon` и в окружении этого проекта не выставляется. На
    // генерацию миграций значение не влияет: `drizzle-kit generate` не
    // подключается к базе, а применение миграций выполняет сама платформа.
    url: process.env.NETLIFY_DB_URL!,
  },
})
