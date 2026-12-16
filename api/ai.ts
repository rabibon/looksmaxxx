import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GoogleGenAI } from "@google/genai";
import { ApiError, SYSTEM_PROMPT, generateJson } from "./_lib/gemini.js";

// Один эндпоинт для всех AI-задач этапов 2–4: /api/ai  { task, ... }

const S = { type: "string" };
const N = { type: "number" };
const SA = { type: "array", items: S };
const obj = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties) });
const arr = (items: unknown) => ({ type: "array", items });
const score = { type: "number", minimum: 1, maximum: 10 };
const step = obj({ score, timeframe: S, weeks: N, drivers: SA });

const SCHEMAS: Record<string, object> = {
  faceshape: obj({
    shape: { type: "string", enum: ["oval", "round", "square", "rectangle", "heart", "diamond", "triangle", "oblong"] },
    secondaryShape: S,
    confidence: N,
    explanation: S,
    proportions: obj({ forehead: N, cheekbones: N, jaw: N, lengthToWidth: N }),
    goal: S,
    hairstyleRules: obj({ do: SA, avoid: SA }),
    beardRules: obj({ do: SA, avoid: SA }),
    eyebrowRules: SA,
    glassesFrames: obj({ recommended: SA, avoid: SA }),
  }),
  hairstyle: obj({
    bestMatches: arr(
      obj({
        name: S, nameRu: S, matchScore: score, whyItWorks: S, length: obj({ top: S, sides: S }),
        barberInstructions: S, stylingSteps: SA, products: SA,
        maintenance: { type: "string", enum: ["low", "medium", "high"] }, timeToGrow: S, expectedGain: N,
      }),
    ),
    avoid: arr(obj({ name: S, reason: S })),
    beardSuggestion: S,
    notes: S,
  }),
  angle: obj({
    strongerSide: { type: "string", enum: ["left", "right", "equal"] },
    bestAngle: obj({ yaw: S, pitch: S, description: S }),
    ranking: arr(obj({ shot: S, score, why: S })),
    photoTips: SA,
  }),
  advice: obj({
    headline: S,
    priorities: arr(obj({ rank: N, area: S, problem: S, impact: { type: "string", enum: ["high", "medium", "low"] }, expectedGain: N, steps: SA, timeframe: S })),
    skincare: obj({ morning: SA, evening: SA, weekly: SA }),
    grooming: SA,
    photoTips: SA,
    dailyChecklist: SA,
  }),
  monthly: obj({
    headline: S, overallChange: N, onTrack: { type: "string", enum: ["ahead", "on_track", "behind"] },
    improved: arr(obj({ area: S, change: N, comment: S })),
    unchanged: arr(obj({ area: S, comment: S })),
    declined: arr(obj({ area: S, change: N, comment: S })),
    likelyReasons: SA, updatedPotential: score, updatedTimeline: arr(step),
    nextFocus: arr(obj({ area: S, steps: SA })), consistencyNote: S,
  }),
};

const PROMPTS: Record<string, (b: any) => string> = {
  faceshape: (b) =>
    `Определи форму лица по фото и метрикам: ${JSON.stringify(b.metrics)}. secondaryShape — пустая строка, если форма не смешанная. ` +
    `confidence от 0 до 1. Дай конкретные правила для причёски, бороды, бровей и оправ под эту форму.`,
  hairstyle: (b) =>
    `Подбери 5–6 причёсок под это лицо. Форма лица: ${b.shape ?? "определи сам"}. Метрики: ${JSON.stringify(b.metrics)}. ` +
    `Параметры волос: ${JSON.stringify(b.params)}. Учитывай тип, густоту, линию роста и готовность отращивать. ` +
    `matchScore 1.0–10.0, по убыванию. expectedGain — на сколько вырастет общий балл (например 0.3). ` +
    `timeToGrow — пустая строка, если отращивать не нужно. barberInstructions — текст для барбера на русском, конкретные длины в см и номерах насадок. ` +
    `beardSuggestion — пустая строка, если не нужно.`,
  angle: (b) =>
    `Сравни кадры: ${b.labels.join(", ")} (по порядку). Определи, какая сторона лица сильнее, лучший ракурс для фото и оцени каждый кадр по шкале 1.0–10.0.`,
  advice: (b) =>
    `Последний анализ: ${JSON.stringify(b.analysis)}. Форма лица: ${JSON.stringify(b.faceshape ?? null)}. ` +
    `Тренд среднего балла: ${JSON.stringify(b.trend ?? [])}. Составь персональный разбор: 3–5 приоритетов, уход за кожей, груминг, советы для фото ` +
    `и dailyChecklist из 4–6 коротких пунктов на каждый день — только про лицо.`,
  monthly: (b) =>
    `Отчёт за период ${b.days} дней, стрик ${b.streak}. Средние баллы в начале: ${JSON.stringify(b.start)}, в конце: ${JSON.stringify(b.end)}. ` +
    `Прошлый прогноз потенциала: ${JSON.stringify(b.timeline ?? [])}. Первое фото — начало, второе — конец периода. ` +
    `Сравни, оцени onTrack относительно прогноза, обнови потенциал и прогноз (3–4 этапа).`,
};

function images(b: any) {
  const list: string[] = b.images ?? (b.image ? [b.image] : []);
  return list.flatMap((data, i) => [
    { text: b.labels?.[i] ? `Кадр: ${b.labels[i]}` : `Фото ${i + 1}:` },
    { inlineData: { mimeType: "image/jpeg", data } },
  ]);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "METHOD", message: "Только POST" });
  const b = req.body ?? {};
  try {
    if (b.task === "chat") return await chat(b, res);
    if (b.task === "tryon") return await tryon(b, res);
    const schema = SCHEMAS[b.task];
    if (!schema) throw new ApiError(400, "BAD_TASK", "Неизвестная задача");
    const { data } = await generateJson<any>([...images(b), { text: PROMPTS[b.task](b) }], schema);
    return res.status(200).json({ result: data });
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError(500, "SERVER", String((e as Error)?.message ?? e));
    if (!res.headersSent) return res.status(err.status).json({ error: err.code, message: err.message });
    res.end();
  }
}

function client() {
  if (!process.env.GEMINI_API_KEY) throw new ApiError(500, "NO_KEY", "GEMINI_API_KEY не задан");
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}

async function chat(b: any, res: VercelResponse) {
  const ai = client();
  const history = (b.messages ?? []).slice(-12).map((m: any) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.text }],
  }));
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  let stream;
  try {
    stream = await ai.models.generateContentStream({
      model,
      contents: history,
      config: {
        systemInstruction:
          SYSTEM_PROMPT + `\n\nКонтекст пользователя (его последний анализ лица): ${JSON.stringify(b.context ?? {})}. Отвечай коротко, 2–6 предложений, по делу.`,
        temperature: 0.6,
      },
    });
  } catch (e: any) {
    const st = Number(e?.status) || 500;
    throw new ApiError(st === 429 ? 429 : st, st === 429 ? "RATE_LIMIT" : "AI_ERROR", st === 429 ? "ИИ перегружен — попробуй через минуту" : String(e?.message ?? e));
  }
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  for await (const chunk of stream) {
    if (chunk.text) res.write(chunk.text);
  }
  res.end();
}

async function tryon(b: any, res: VercelResponse) {
  const ai = client();
  const model = process.env.GEMINI_IMAGE_MODEL?.trim() || "gemini-3.1-flash-image";
  try {
    const r = await ai.models.generateContent({
      model,
      contents: [{
        role: "user",
        parts: [
          { inlineData: { mimeType: "image/jpeg", data: b.image } },
          { text: `Измени только причёску на этом фото на «${b.name}»: ${b.description}. Сохрани лицо, черты, цвет кожи, выражение, освещение и фон без изменений. Фотореалистично.` },
        ],
      }],
    });
    const part = r.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
    if (!part?.inlineData?.data) throw new ApiError(502, "NO_IMAGE", "Модель не вернула изображение");
    return res.status(200).json({ image: part.inlineData.data, mime: part.inlineData.mimeType ?? "image/png" });
  } catch (e: any) {
    if (e instanceof ApiError) throw e;
    const msg = String(e?.message ?? e);
    const st = Number(e?.status) || 500;
    if (st === 429 || st === 403 || st === 404 || /limit:\s*0/.test(msg)) {
      throw new ApiError(402, "TRYON_UNAVAILABLE", "Примерка недоступна на бесплатном ключе");
    }
    throw new ApiError(st, "AI_ERROR", msg);
  }
}
