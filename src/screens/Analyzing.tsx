import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { Brackets, Button, Mono } from "../components/ui";
import { AiError, analyzeFace } from "../lib/api";
import { computeMetrics, detectImage } from "../lib/face";
import { haptic } from "../lib/haptics";
import { canvasToBase64, canvasToBlob } from "../lib/image";
import { localAnalysis } from "../lib/localScore";
import { getScans, saveScan } from "../lib/db";
import { ACHIEVEMENTS, addXp, checkAchievements } from "../lib/store";
import type { FaceMetrics, ScanRecord } from "../lib/types";
import type { Captured } from "./Scan";

const STATUSES = [
  "DETECTING 478 LANDMARKS",
  "MEASURING FACIAL THIRDS",
  "SYMMETRY CHECK",
  "CANTHAL TILT",
  "ANALYZING JAWLINE",
  "CHEEKBONE PROJECTION",
  "SKIN TEXTURE",
  "CALCULATING POTENTIAL",
];

const MIN_MS = 3800;

type Phase =
  | { kind: "working" }
  | { kind: "noface" }
  | { kind: "aierror"; code: string; message: string; metrics: FaceMetrics };

export function Analyzing({
  captured,
  onDone,
  onRetake,
  mode = "full",
  outOfWindow = false,
}: {
  captured: Captured;
  onDone: (id: string) => void;
  onRetake: () => void;
  mode?: "full" | "daily";
  outOfWindow?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "working" });
  const [statusIdx, setStatusIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const metricsRef = useRef<FaceMetrics | null>(null);
  const photoUrl = useMemo(() => captured.front.toDataURL("image/jpeg", 0.8), [captured]);

  useEffect(() => {
    if (phase.kind !== "working") return;
    const t = setInterval(() => setStatusIdx((i) => (i + 1) % STATUSES.length), 520);
    const started = performance.now();
    const p = setInterval(() => {
      // плавно к 92%, остаток — после ответа ИИ
      const k = Math.min(1, (performance.now() - started) / 9000);
      setProgress(Math.round(92 * (1 - Math.pow(1 - k, 2.2))));
    }, 60);
    return () => {
      clearInterval(t);
      clearInterval(p);
    };
  }, [phase.kind, attempt]);

  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    const started = performance.now();
    const wait = () => new Promise((r) => setTimeout(r, Math.max(0, MIN_MS - (performance.now() - started))));

    (async () => {
      // 1. метрики на устройстве
      let metrics = metricsRef.current;
      if (!metrics) {
        try {
          const fr = await detectImage(captured.front);
          let profile = null;
          if (captured.profile) {
            const pr = await detectImage(captured.profile);
            profile = { res: pr, w: captured.profile.width, h: captured.profile.height };
          }
          metrics = computeMetrics(fr, captured.front.width, captured.front.height, profile);
        } catch {
          metrics = null;
        }
        if (!metrics) {
          await wait();
          if (alive) setPhase({ kind: "noface" });
          return;
        }
        metricsRef.current = metrics;
      }

      // 2. ИИ
      try {
        const result = await analyzeFace(
          {
            mode,
            front: canvasToBase64(captured.front),
            profile: captured.profile ? canvasToBase64(captured.profile) : undefined,
            metrics,
          },
          ctrl.signal,
        );
        await wait();
        if (!alive) return;
        const id = await persist(captured, metrics, result, "ai", mode, outOfWindow);
        setProgress(100);
        haptic("heavy");
        onDone(id);
      } catch (e) {
        await wait();
        if (!alive) return;
        const err = e instanceof AiError ? e : new AiError("AI_ERROR", String(e), 500);
        setPhase({ kind: "aierror", code: err.code, message: err.message, metrics });
      }
    })();

    return () => {
      alive = false;
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [captured, attempt]);

  const useLocal = async () => {
    if (phase.kind !== "aierror") return;
    const id = await persist(captured, phase.metrics, localAnalysis(phase.metrics), "local", mode, outOfWindow);
    onDone(id);
  };

  return (
    <div className="absolute inset-0 bg-ink safe-top safe-bottom flex flex-col px-6">
      <div className="flex justify-between items-center pt-2">
        <span className="display text-[20px]">АНАЛИЗ</span>
        <Mono>{phase.kind === "working" ? `${progress}%` : "STOP"}</Mono>
      </div>

      <div className="relative mt-6 mx-auto w-full max-w-[340px] aspect-[3/4]">
        <div className="absolute inset-0 overflow-hidden photo-cold">
          <img src={photoUrl} className="w-full h-full object-cover photo-bw"/>
          {phase.kind === "working" && <div className="scanline" />}
        </div>
        <Brackets color={phase.kind === "working" ? "#E10600" : "#6B6B6B"} size={30} />
      </div>

      <div className="flex-1 flex flex-col justify-center">
        <AnimatePresence mode="wait">
          {phase.kind === "working" && (
            <motion.div key="w" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="h-[2px] bg-line relative overflow-hidden">
                <motion.div className="absolute inset-y-0 left-0 bg-blood" animate={{ width: `${progress}%` }} transition={{ duration: 0.1 }} />
              </div>
              <div className="mt-4 h-5 overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={statusIdx}
                    initial={{ y: 14, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -14, opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="mono text-[12px] text-bone"
                  >
                    {STATUSES[statusIdx]}…
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          )}

          {phase.kind === "noface" && (
            <motion.div key="n" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-4">
              <h2 className="display text-[40px] text-blood">ЛИЦО НЕ НАЙДЕНО</h2>
              <p className="text-steel text-[14px]">Сними анфас, лицо целиком в кадре, хороший свет.</p>
              <Button onClick={onRetake}>ПЕРЕСНЯТЬ</Button>
            </motion.div>
          )}

          {phase.kind === "aierror" && (
            <motion.div key="e" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-3">
              <h2 className="display text-[38px] text-blood leading-none">
                {phase.code === "RATE_LIMIT"
                  ? "ИИ ПЕРЕГРУЖЕН"
                  : phase.code === "OFFLINE"
                    ? "НЕТ СЕТИ"
                    : "ИИ НЕДОСТУПЕН"}
              </h2>
              <p className="text-steel text-[14px]">
                {phase.code === "RATE_LIMIT" ? "Лимит бесплатного тарифа. Попробуй через минуту." : phase.message}
              </p>
              <Button
                onClick={() => {
                  setPhase({ kind: "working" });
                  setAttempt((a) => a + 1);
                }}
              >
                ПОВТОРИТЬ
              </Button>
              <Button variant="ghost" onClick={useLocal}>
                БАЗОВЫЙ РЕЗУЛЬТАТ БЕЗ ИИ
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function toast(text: string) {
  window.dispatchEvent(new CustomEvent("lm-toast", { detail: text }));
}

async function persist(
  captured: Captured,
  metrics: FaceMetrics,
  result: ScanRecord["result"],
  source: ScanRecord["source"],
  mode: "full" | "daily",
  outOfWindow: boolean,
) {
  const id = crypto.randomUUID?.() ?? String(Date.now());
  // в daily-режиме ИИ не возвращает потенциал — дополняем пустыми полями
  const r: any = result;
  result = {
    ...r,
    potential: r.potential ?? r.overall,
    potentialTimeline: r.potentialTimeline ?? [],
    potentialSummary: r.potentialSummary ?? "",
    topStrengths: r.topStrengths ?? [],
    topWeaknesses: r.topWeaknesses ?? [],
    quickWins: r.quickWins ?? [],
    categories: (r.categories ?? []).map((c: any) => ({
      ...c,
      observations: c.observations ?? [],
      howToImprove: c.howToImprove ?? [],
      changeable: c.changeable ?? true,
      potential: c.potential ?? c.score,
    })),
  };
  // одно засчитываемое фото дня: повторное ежедневное фото в тот же день заменяет прошлое
  if (mode === "daily") {
    const today = new Date().toDateString();
    const prev = (await getScans()).find((s) => s.mode === "daily" && new Date(s.createdAt).toDateString() === today);
    if (prev) {
      const { deleteScan } = await import("../lib/db");
      await deleteScan(prev.id);
    }
  }
  await saveScan({
    id,
    createdAt: Date.now(),
    mode,
    outOfWindow,
    front: await canvasToBlob(captured.front),
    profile: captured.profile ? await canvasToBlob(captured.profile) : undefined,
    metrics,
    result,
    source,
  });
  const rankUp = addXp(mode === "full" ? 50 : 20);
  if (rankUp) toast(`НОВЫЙ РАНГ: ${rankUp}`);
  for (const a of checkAchievements(await getScans())) {
    toast(`АЧИВКА: ${ACHIEVEMENTS.find((x) => x.id === a)?.title ?? a}`);
  }
  return id;
}
