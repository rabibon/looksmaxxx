import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Brackets, Button, Card, EASE, Mono, ScoreBig, SectionTitle } from "../components/ui";
import { Flame } from "../components/Flame";
import { getScans, getSettings } from "../lib/db";
import { computeStreak, getState, photoWindow, rankOf, rollingAvg, setState } from "../lib/store";
import type { ScanRecord } from "../lib/types";
import { DailyChecklist } from "./Advice";

export function Home({
  onScan,
  onDaily,
  onOpen,
  onProfile,
}: {
  onScan: () => void;
  onDaily: () => void;
  onOpen: (id: string) => void;
  onProfile: () => void;
}) {
  const [scans, setScans] = useState<ScanRecord[] | null>(null);
  useEffect(() => {
    getScans().then(setScans);
  }, []);

  const today = new Date().toLocaleDateString("ru-RU", { weekday: "short", day: "2-digit", month: "short" }).toUpperCase();
  const st = getState();
  const rank = rankOf(st.xp);

  if (!scans) return <div />;
  const lastFull = scans.find((s) => s.mode === "full");
  const streak = computeStreak(scans);
  const avg = rollingAvg(scans);
  const win = photoWindow(getSettings().wakeTime);
  const nextStep = lastFull?.result.potentialTimeline?.find((s) => s.score > (avg ?? 0));
  const needBackup = scans.length >= 5 && (!st.lastBackupReminder || Date.now() - st.lastBackupReminder > 14 * 864e5);

  return (
    <div className="px-5 pb-32">
      <header className="safe-top flex justify-between items-center pt-2">
        <span className="display text-[24px]">LOOKSMAX</span>
        <button onClick={onProfile} className="flex items-center gap-2">
          <Mono className="text-bone">{rank.name}</Mono>
          <span className="w-8 h-8 border border-line flex items-center justify-center">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#EDEDE6" strokeWidth="1.6">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
            </svg>
          </span>
        </button>
      </header>

      {!lastFull ? (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: EASE }} className="mt-12">
          <div className="relative w-full aspect-square max-w-[280px] mx-auto">
            <Brackets size={40} />
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="display text-[110px] text-line">?.?</span>
              <Mono>/10</Mono>
            </div>
          </div>
          <h1 className="display text-[48px] mt-10">УЗНАЙ<br />СВОЙ БАЛЛ</h1>
          <p className="text-steel text-[14px] mt-3 mb-8">Скан анфас и профиль — около минуты. Оценка 10 зон и прогноз потенциала.</p>
          <Button onClick={onScan}>ПЕРВЫЙ СКАН</Button>
        </motion.div>
      ) : (
        <>
          <Card className="mt-6 p-5">
            <div className="flex items-start justify-between">
              <div>
                <Mono>СРЕДНЕЕ ЗА 7 ДНЕЙ</Mono>
                <ScoreBig value={avg ?? lastFull.result.overall} size={118} />
              </div>
              <div className="flex flex-col items-center">
                <Flame streak={streak.current} size={64} />
                <span className="display text-[28px] leading-none">{streak.current}</span>
                <Mono>{streak.current === 1 ? "ДЕНЬ" : "ДНЕЙ"}</Mono>
              </div>
            </div>
            <div className="flex items-center justify-between mt-3 pt-3 border-t border-line">
              <div>
                <Mono>ПОТЕНЦИАЛ</Mono>
                <div className="display text-[30px]">{lastFull.result.potential.toFixed(1)}</div>
              </div>
              {nextStep && (
                <div className="text-right">
                  <Mono>БЛИЖАЙШИЙ ЭТАП</Mono>
                  <div className="display text-[30px] text-blood">{nextStep.score.toFixed(1)}</div>
                  <div className="mono text-[10px] text-steel">ЧЕРЕЗ {nextStep.timeframe.toUpperCase()}</div>
                </div>
              )}
            </div>
            <div className="mt-3">
              <div className="flex justify-between mb-1">
                <Mono>{rank.name}</Mono>
                <Mono>{st.xp} XP</Mono>
              </div>
              <div className="h-[2px] bg-graphite-2">
                <div className="h-full bg-blood" style={{ width: `${rank.progress * 100}%` }} />
              </div>
            </div>
          </Card>

          <Card className={`mt-3 p-4 ${streak.todayDone ? "" : "border-blood/60"}`}>
            <div className="flex justify-between items-center mb-3">
              <div>
                <Mono className={streak.todayDone ? "" : "text-blood"}>{streak.todayDone ? "ФОТО ДНЯ СДЕЛАНО" : "ФОТО ДНЯ"}</Mono>
                <div className="mono text-[11px] text-bone mt-1">ОКНО {win.label}</div>
              </div>
              <span className={`mono text-[10px] border px-2 py-1 ${win.inWindow ? "border-blood text-blood" : "border-line text-steel"}`}>
                {win.inWindow ? "СЕЙЧАС ЛУЧШЕЕ ВРЕМЯ" : "ВНЕ ОКНА"}
              </span>
            </div>
            <Button onClick={onDaily} variant={streak.todayDone ? "ghost" : "primary"}>
              {streak.todayDone ? "ПЕРЕСНЯТЬ" : "СНЯТЬ ФОТО ДНЯ"}
            </Button>
            <button onClick={onScan} className="w-full mono text-[11px] text-steel pt-3">
              ПОЛНЫЙ СКАН (АНФАС + ПРОФИЛЬ)
            </button>
          </Card>

          {needBackup && (
            <Card className="mt-3 p-4 border-blood/60" onClick={onProfile}>
              <Mono className="text-blood">ДАННЫЕ ХРАНЯТСЯ ТОЛЬКО НА ТЕЛЕФОНЕ — СДЕЛАЙ БЭКАП</Mono>
              <div className="flex justify-between mt-2">
                <span className="text-[13px] text-steel">Профиль → Экспорт</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setState({ lastBackupReminder: Date.now() });
                    setScans([...scans]);
                  }}
                  className="mono text-[10px] text-steel"
                >
                  ПОЗЖЕ
                </button>
              </div>
            </Card>
          )}

          <DailyChecklist />

          <SectionTitle right={<Mono>{scans.length}</Mono>}>ИСТОРИЯ</SectionTitle>
          <div className="flex flex-col gap-2">
            {scans.slice(0, 10).map((s, k) => (
              <HistoryRow key={s.id} scan={s} delay={0.03 * k} onClick={() => onOpen(s.id)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function HistoryRow({ scan, delay, onClick }: { scan: ScanRecord; delay: number; onClick: () => void }) {
  const url = useMemo(() => URL.createObjectURL(scan.front), [scan]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <Card delay={delay} className="flex items-center gap-4 p-2 pr-4" onClick={onClick}>
      <img src={url} className="w-14 h-14 object-cover photo-bw" />
      <div className="flex-1">
        <div className="mono text-[12px]">
          {new Date(scan.createdAt).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" })}{" "}
          <span className="text-steel">{new Date(scan.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</span>
        </div>
        <div className="mono text-[10px] text-steel">
          {scan.source === "local" ? "БАЗОВЫЙ" : "AI"} · {scan.mode === "daily" ? "ФОТО ДНЯ" : "ПОЛНЫЙ"}
          {scan.outOfWindow ? " · ВНЕ ОКНА" : ""}
        </div>
      </div>
      <span className="display text-[32px]">{scan.result.overall.toFixed(1)}</span>
    </Card>
  );
}
