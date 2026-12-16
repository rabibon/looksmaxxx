import type { VercelRequest, VercelResponse } from "@vercel/node";
import { ApiError, generateJson } from "./_lib/gemini.js";
import type { AnalysisResult, AnalyzeRequest, FaceMetrics } from "../src/lib/types";

const CATEGORY_IDS = ["jawline", "cheekbones", "eyes", "eyebrows", "nose", "lips", "skin", "symmetry", "harmony", "hair"];

const score = { type: "number", minimum: 1, maximum: 10 };
const strArr = { type: "array", items: { type: "string" } };

const FULL_SCHEMA = {
  type: "object",
  properties: {
    overall: score,
    potential: score,
    potentialTimeline: {
      type: "array",
      minItems: 3,
      maxItems: 4,
      items: {
        type: "object",
        properties: {
          score,
          timeframe: { type: "string" },
          weeks: { type: "number" },
          drivers: strArr,
        },
        required: ["score", "timeframe", "weeks", "drivers"],
      },
    },
    potentialSummary: { type: "string" },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
    photoIssues: strArr,
    categories: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string", enum: CATEGORY_IDS },
          score,
          potential: score,
          verdict: { type: "string" },
          observations: strArr,
          changeable: { type: "boolean" },
          howToImprove: strArr,
        },
        required: ["id", "score", "potential", "verdict", "observations", "changeable", "howToImprove"],
      },
    },
    topStrengths: strArr,
    topWeaknesses: strArr,
    quickWins: strArr,
  },
  required: [
    "overall", "potential", "potentialTimeline", "potentialSummary", "confidence", "photoIssues",
    "categories", "topStrengths", "topWeaknesses", "quickWins",
  ],
};

const DAILY_SCHEMA = {
  type: "object",
  properties: {
    overall: score,
    confidence: { type: "string", enum: ["low", "medium", "high"] },
    photoIssues: strArr,
    categories: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string", enum: CATEGORY_IDS }, score, verdict: { type: "string" } },
        required: ["id", "score", "verdict"],
      },
    },
  },
  required: ["overall", "confidence", "photoIssues", "categories"],
};

function describeMetrics(m: FaceMetrics) {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return [
    `Симметрия: ${m.symmetry.toFixed(1)}%`,
    `Трети лица (верх / середина / низ): ${pct(m.thirds.upper)} / ${pct(m.thirds.middle)} / ${pct(m.thirds.lower)} (идеал ≈ 33/33/33)`,
    `Ширина глаза к межглазному расстоянию: ${m.fifths.eyeWidthToIntercanthal.toFixed(2)} (идеал ≈ 1.0)`,
    `Canthal tilt: ${m.canthalTilt.toFixed(1)}° (плюс = внешние уголки выше)`,
    `Ширины относительно скул: лоб ${m.widths.forehead.toFixed(2)}, скулы 1.00, челюсть ${m.widths.jaw.toFixed(2)}`,
    `Длина лица / ширина скул: ${m.lengthToWidth.toFixed(2)}`,
    `FWHR: ${m.fwhr.toFixed(2)}`,
    `Подбородок / челюсть по ширине: ${m.chinToJaw.toFixed(2)}`,
    m.gonialAngle != null ? `Угол нижней челюсти (профиль): ${m.gonialAngle.toFixed(0)}°` : `Кадра в профиль нет`,
    `Поза головы: yaw ${m.pose.yaw.toFixed(1)}°, pitch ${m.pose.pitch.toFixed(1)}°, roll ${m.pose.roll.toFixed(1)}°`,
  ].join("\n");
}

const r1 = (v: number) => Math.round(Math.min(10, Math.max(1, Number(v) || 1)) * 10) / 10;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "METHOD", message: "Только POST" });

  try {
    const body = req.body as AnalyzeRequest;
    if (!body?.front || !body?.metrics) throw new ApiError(400, "BAD_REQUEST", "Нет фото или метрик");

    const full = body.mode !== "daily";
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      { text: "Фото анфас:" },
      { inlineData: { mimeType: "image/jpeg", data: body.front } },
    ];
    if (body.profile) {
      parts.push({ text: "Фото в профиль:" }, { inlineData: { mimeType: "image/jpeg", data: body.profile } });
    }
    parts.push({
      text: `Геометрические метрики (MediaPipe):\n${describeMetrics(body.metrics)}\n\n` +
        (full
          ? `Сделай полный анализ лица. Оцени все 10 категорий: ${CATEGORY_IDS.join(", ")}. ` +
            `Для каждой категории укажи текущий балл и реально достижимый потенциал. ` +
            `Построй potentialTimeline из 3–4 этапов по возрастанию балла с реальными сроками; последний этап равен potential. ` +
            `topStrengths и topWeaknesses — ровно по 3 пункта. quickWins — 3–5 действий с самым быстрым эффектом.`
          : `Это ежедневное фото для отслеживания прогресса. Оцени общий балл и все 10 категорий кратко (балл + одна фраза). ` +
            `Будь последовательным: меняй баллы только при реально видимых изменениях.`),
    });

    const { data, model } = await generateJson<AnalysisResult>(parts, full ? FULL_SCHEMA : DAILY_SCHEMA);

    // нормализация: шкала 1.0–10.0, один знак
    data.overall = r1(data.overall);
    data.categories = (data.categories ?? []).map((c) => ({
      ...c,
      score: r1(c.score),
      potential: r1(c.potential ?? c.score),
      observations: c.observations ?? [],
      howToImprove: c.howToImprove ?? [],
      changeable: c.changeable ?? true,
    }));
    if (full) {
      data.potential = Math.max(data.overall, r1(data.potential));
      data.potentialTimeline = (data.potentialTimeline ?? [])
        .map((s) => ({ ...s, score: Math.max(data.overall, r1(s.score)) }))
        .sort((a, b) => a.weeks - b.weeks);
      // потенциал = последний этап прогноза, чтобы цифры не расходились
      const last = data.potentialTimeline[data.potentialTimeline.length - 1];
      if (last) data.potential = Math.max(data.overall, last.score);
    }

    return res.status(200).json({ result: data, model });
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError(500, "SERVER", String((e as Error)?.message ?? e));
    return res.status(err.status).json({ error: err.code, message: err.message });
  }
}
