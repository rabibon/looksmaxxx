# LOOKSMAX AI — этап 1

AI-оценка лица для iPhone (PWA). Готово на этом этапе:
- онбординг (время подъёма, приватность, установка на экран «Домой»);
- скан с проверкой условий: LIGHT / ANGLE / DIST / CENTER / NEUTRAL, автоспуск, кадр в профиль, загрузка фото из галереи;
- метрики лица на устройстве (MediaPipe): симметрия, трети, canthal tilt, FWHR, ширины, gonial angle;
- анализ через Gemini (`/api/analyze`): баллы X.X/10 по 10 зонам, потенциал и прогноз по этапам со сроками;
- базовый результат без ИИ, если лимит или нет сети;
- история сканов на телефоне (IndexedDB), PWA-кеш.

Следующие этапы: 2 — фото дня, стрик, прогресс, видео-итог; 3 — форма лица, ракурс, причёски, примерка; 4 — AI Advice, ранги, ачивки, пуши, бэкап.

## Запуск на iPhone (бесплатно)

1. **Ключ Gemini.** Зайди на https://aistudio.google.com → Get API key → Create API key. Скопируй ключ.
2. **GitHub.** Создай пустой репозиторий и загрузи туда содержимое этой папки (без `node_modules`).
3. **Vercel.** Зайди на https://vercel.com через GitHub → Add New → Project → выбери репозиторий. Vercel сам определит Vite.
4. **Переменные окружения** (Project → Settings → Environment Variables):
   - `GEMINI_API_KEY` — твой ключ;
   - `GEMINI_MODEL` — необязательно; по умолчанию `gemini-3.5-flash`, если модель недоступна на бесплатном ключе, сервер сам попробует `gemini-3.1-flash-lite` и `gemini-2.5-flash`.
5. Нажми **Deploy** (после добавления переменных — Redeploy).
6. На iPhone открой ссылку `https://<проект>.vercel.app` в **Safari** → «Поделиться» → «На экран Домой».

## Локально

```bash
npm install
npm i -g vercel
vercel dev        # фронт + /api; ключ положи в .env.local (см. .env.example)
```
`npm run dev` запускает только фронт — анализ ИИ без `vercel dev` не работает (будет кнопка «Базовый результат»).
Камера на телефоне работает только по HTTPS, поэтому тестировать на iPhone удобнее сразу через Vercel.

## Структура

```
api/analyze.ts        Gemini: анализ лица, JSON-схема, нормализация баллов
api/_lib/gemini.ts    системный промпт, перебор моделей, ошибки и лимиты
src/lib/face.ts       MediaPipe: лендмарки, метрики, проверка условий съёмки
src/lib/localScore.ts оценка без ИИ по геометрии
src/lib/db.ts         IndexedDB (история), настройки
src/screens/          Onboarding, Home, Scan, Analyzing, Results
PROMPT.md             полное ТЗ проекта
```
