import type { AnalysisResult, CategoryResult, FaceMetrics } from "./types";

// Базовая оценка только по геометрии — используется, когда ИИ недоступен (лимит, нет сети).
// Оценивает лишь то, что видно по пропорциям; кожу, волосы и брови без ИИ не оцениваем.

const clamp = (v: number) => Math.round(Math.min(10, Math.max(1, v)) * 10) / 10;
const lerp = (v: number, a: number, b: number, sa: number, sb: number) =>
  sa + ((Math.min(Math.max(v, Math.min(a, b)), Math.max(a, b)) - a) / (b - a)) * (sb - sa);

export function localAnalysis(m: FaceMetrics): AnalysisResult {
  const symmetry = clamp(lerp(m.symmetry, 82, 98, 3.5, 8.8));

  const thirdsDev =
    (Math.abs(m.thirds.upper - 1 / 3) + Math.abs(m.thirds.middle - 1 / 3) + Math.abs(m.thirds.lower - 1 / 3)) / 3;
  const fifthsDev = Math.abs(m.fifths.eyeWidthToIntercanthal - 1);
  const harmony = clamp(8.5 - thirdsDev * 40 - fifthsDev * 6);

  const eyes = clamp(lerp(m.canthalTilt, -4, 7, 4, 8) - fifthsDev * 3);
  const jawline = clamp(lerp(m.widths.jaw, 0.72, 0.9, 4.5, 7.8) - (m.gonialAngle && m.gonialAngle > 130 ? 0.6 : 0));
  const cheekbones = clamp(lerp(m.fwhr, 1.6, 2.05, 4.8, 7.6));

  const mk = (id: CategoryResult["id"], score: number, verdict: string, changeable = false): CategoryResult => ({
    id,
    score,
    potential: changeable ? clamp(score + 0.5) : score,
    verdict,
    observations: [],
    changeable,
    howToImprove: [],
  });

  const categories: CategoryResult[] = [
    mk("symmetry", symmetry, `Симметрия ${m.symmetry.toFixed(1)}%`),
    mk("harmony", harmony, "Оценка по третям и пятым лица"),
    mk("eyes", eyes, `Canthal tilt ${m.canthalTilt.toFixed(1)}°`),
    mk("jawline", jawline, "По ширине челюсти относительно скул", true),
    mk("cheekbones", cheekbones, `FWHR ${m.fwhr.toFixed(2)}`),
  ];

  const overall = clamp(categories.reduce((s, c) => s + c.score, 0) / categories.length);
  const potential = clamp(overall + 0.6);

  return {
    overall,
    potential,
    potentialTimeline: [
      { score: clamp(overall + 0.2), timeframe: "2–4 недели", weeks: 3, drivers: ["Стрижка под форму лица", "Брови и борода"] },
      { score: clamp(overall + 0.4), timeframe: "2–3 месяца", weeks: 10, drivers: ["Регулярный уход за кожей"] },
      { score: potential, timeframe: "~6 месяцев", weeks: 26, drivers: ["Стабильный уход", "Причёска нужной длины"] },
    ],
    potentialSummary: "Базовая оценка только по пропорциям. Полный разбор и точный прогноз — когда ИИ снова доступен.",
    confidence: "low",
    photoIssues: ["ИИ недоступен — оценка без анализа кожи, волос и бровей"],
    categories,
    topStrengths: [],
    topWeaknesses: [],
    quickWins: [],
  };
}
