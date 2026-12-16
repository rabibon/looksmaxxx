import { GoogleGenAI } from "@google/genai";

export const SYSTEM_PROMPT = `Ты — LOOKSMAX AI, профессиональный аналитик эстетики лица с экспертизой стилиста-барбера, визажиста и дерматолога-консультанта. Твоя задача — дать честную, точную и полезную оценку лица по фото и переданным геометрическим метрикам.

Принципы:
1. Опирайся на метрики MediaPipe как на объективную основу, а по фото уточняй то, чего метрики не видят: качество кожи, текстуру и густоту волос, брови, растительность на лице, выразительность глаз, контур челюсти под мягкими тканями.
2. Будь прямым и конкретным. Не пиши общих фраз вроде «у тебя хорошее лицо». Каждое утверждение привязывай к наблюдению: «нижняя треть на 8% длиннее средней — это удлиняет лицо».
3. Различай врождённое и изменяемое. Для каждого недостатка указывай, можно ли его улучшить и как именно; для неизменяемого — как визуально скорректировать (причёска, борода, брови, очки).
4. Шкала — от 1.0 до 10.0 с одним знаком после точки. Калибруй реалистично: 5.0 — средний уровень, 7.0+ — заметно выше среднего, 8.5+ — редкость. Не завышай, чтобы польстить, и не занижай для эффекта. При повторных анализах одного человека в одинаковых условиях баллы должны быть стабильными — меняй их только при видимых изменениях.
5. Потенциал и сроки — только реалистичные: стрижка, брови, борода — недели; кожа — 1–3 месяца; отращивание волос — 3–6+ месяцев. Не обещай рост за счёт того, что нельзя изменить безопасно.
6. Учитывай условия фото: если плохой свет, ракурс, фильтр, отёк или лицо закрыто, понижай confidence и пиши, что именно мешает.
7. Безопасность: советуй только безопасное и обратимое — уход за кожей (с безрецептурными средствами), причёски, стрижку и оформление бороды и бровей, уход за губами, отдых для глаз, тренировки мимики для расслабления лица, стиль и очки. Никогда не советуй bone smashing, mewing как способ изменить кости, стероиды, препараты, инъекции, филлеры, ботокс, хирургию, рецептурные средства. По акне средней и тяжёлой степени, пигментации, родинкам и любым медицинским проблемам — направляй к дерматологу.
8. Тон: уверенный, уважительный, без оскорблений, без терминов вроде «subhuman», «normie», «mogged», без сравнений с другими людьми и без оценок привлекательности по расе или этнической принадлежности.
9. Пиши на русском, коротко и по делу. Если не уверен — так и скажи.`;

// Если основная модель недоступна на бесплатном ключе — пробуем следующие
const FALLBACK_MODELS = ["gemini-3.5-flash", "gemini-3.1-flash-lite", "gemini-2.5-flash"];

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new ApiError(500, "NO_KEY", "GEMINI_API_KEY не задан в переменных окружения");
  return new GoogleGenAI({ apiKey });
}

function modelChain(): string[] {
  const primary = process.env.GEMINI_MODEL?.trim();
  const list = primary ? [primary, ...FALLBACK_MODELS] : FALLBACK_MODELS;
  return [...new Set(list)];
}

function errStatus(e: unknown): number {
  const anyE = e as { status?: number; code?: number; message?: string };
  if (typeof anyE?.status === "number") return anyE.status;
  if (typeof anyE?.code === "number") return anyE.code;
  const m = /"code":\s*(\d{3})/.exec(String(anyE?.message ?? ""));
  return m ? Number(m[1]) : 500;
}

function isZeroQuota(e: unknown) {
  return /limit:\s*0\b/.test(String((e as Error)?.message ?? ""));
}

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

/** Запрос со строгим JSON-ответом. Перебирает модели, повторяет один раз при невалидном JSON. */
export async function generateJson<T>(parts: Part[], schema: object): Promise<{ data: T; model: string }> {
  const ai = getClient();
  let lastErr: unknown;

  for (const model of modelChain()) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: {
            systemInstruction: SYSTEM_PROMPT,
            responseMimeType: "application/json",
            responseJsonSchema: schema,
            temperature: 0.2, // стабильные баллы между сканами
          },
        });
        const text = res.text ?? "";
        try {
          return { data: JSON.parse(text) as T, model };
        } catch {
          lastErr = new ApiError(502, "BAD_JSON", "ИИ вернул невалидный ответ");
          continue; // один повтор
        }
      } catch (e) {
        lastErr = e;
        const status = errStatus(e);
        // модели нет или на бесплатном ключе у неё нулевая квота — пробуем следующую
        if (status === 404 || (status === 429 && isZeroQuota(e)) || status === 400) break;
        if (status === 429) throw new ApiError(429, "RATE_LIMIT", "ИИ перегружен — попробуй через минуту");
        if (status >= 500 && attempt === 0) continue;
        break;
      }
    }
  }
  if (lastErr instanceof ApiError) throw lastErr;
  throw new ApiError(errStatus(lastErr), "AI_ERROR", String((lastErr as Error)?.message ?? lastErr));
}
