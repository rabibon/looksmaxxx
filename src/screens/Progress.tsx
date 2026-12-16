import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Button, Card, Mono, ScoreBig, SectionTitle } from "../components/ui";
import { Flame } from "../components/Flame";
import { getScans } from "../lib/db";
import { aiTask, blobToBase64, errText } from "../lib/ai";
import { addXp, computeStreak, dayKey, getState, rollingAvg, setState, unlock } from "../lib/store";
import { makeTimelapse, shareFile } from "../lib/timelapse";
import { CATEGORY_LABELS, type ScanRecord } from "../lib/types";
import { toast } from "./Analyzing";

const PERIODS = [
  { id: 7, label: "7 ДН" },
  { id: 30, label: "30 ДН" },
  { id: 90, label: "90 ДН" },
  { id: 0, label: "ВСЁ" },
];

export function Progress({ onDaily, onOpen }: { onDaily: () => void; onOpen: (id: string) => void }) {
  const [scans, setScans] = useState<ScanRecord[] | null>(null);
  const [period, setPeriod] = useState(30);
  const [video, setVideo] = useState<{ url: string; blob: Blob; ext: string } | null>(null);
  const [vp, setVp] = useState<number | null>(null);
  const [report, setReport] = useState<any>(() => getState().reports?.[0] ?? null);
  const [repBusy, setRepBusy] = useState(false);

  useEffect(() => {
    getScans().then(setScans);
  }, []);

  const asc = useMemo(() => (scans ? [...scans].reverse() : []), [scans]);
  const inPeriod = useMemo(() => {
    if (!period) return asc;
    const from = Date.now() - period * 864e5;
    return asc.filter((s) => s.createdAt >= from);
  }, [asc, period]);

  if (!scans) return <div />;
  const streak = computeStreak(scans);
  const avg = rollingAvg(scans);
  const today = scans.find((s) => dayKey(s.createdAt) === dayKey());

  const first = inPeriod[0];
  const last = inPeriod[inPeriod.length - 1];
  const startAvg = first ? rollingAvg(asc, first.createdAt) : null;
  const endAvg = last ? rollingAvg(asc, last.createdAt) : null;

  const runReport = async () => {
    if (!first || !last || first === last) return toast("НУЖНО МИНИМУМ 2 ФОТО ЗА ПЕРИОД");
    setRepBusy(true);
    try {
      const cats = (at: number) =>
        Object.fromEntries(Object.keys(CATEGORY_LABELS).map((k) => [k, rollingAvg(asc, at, k)]));
      const lastFull = [...asc].reverse().find((s) => s.mode === "full");
      const result = await aiTask("monthly", {
        images: [await blobToBase64(first.front), await blobToBase64(last.front)],
        labels: ["начало периода", "конец периода"],
        days: Math.round((last.createdAt - first.createdAt) / 864e5) + 1,
        streak: streak.current,
        start: { overall: startAvg, ...cats(first.createdAt) },
        end: { overall: endAvg, ...cats(last.createdAt) },
        timeline: lastFull?.result.potentialTimeline,
      });
      const rep = { id: String(Date.now()), createdAt: Date.now(), days: period, result };
      setState((s) => ({ reports: [rep, ...(s.reports ?? [])].slice(0, 12) }));
      setReport(rep);
      if (unlock("month")) toast("АЧИВКА: ПЕРВЫЙ ИТОГ МЕСЯЦА");
      const r = addXp(200);
      if (r) toast(`НОВЫЙ РАНГ: ${r}`);
    } catch (e) {
      toast(errText(e));
    } finally {
      setRepBusy(false);
    }
  };

  const runVideo = async () => {
    if (inPeriod.length < 2) return toast("НУЖНО МИНИМУМ 2 ФОТО");
    setVp(0);
    try {
      const { blob, ext } = await makeTimelapse(inPeriod, setVp);
      setVideo({ url: URL.createObjectURL(blob), blob, ext });
    } catch (e) {
      toast(String((e as Error).message));
    } finally {
      setVp(null);
    }
  };

  return (
    <div className="px-5 pb-32">
      <header className="safe-top flex justify-between items-center pt-2">
        <span className="display text-[24px]">ПРОГРЕСС</span>
        <Mono>ЛУЧШИЙ СТРИК {streak.best}</Mono>
      </header>

      <Card className="mt-6 p-5">
        <div className="flex items-center gap-5">
          <Flame streak={streak.current} />
          <div className="flex-1">
            <Mono>СТРИК</Mono>
            <div className="display text-[56px] leading-none">{streak.current}</div>
            <div className="mono text-[10px] text-steel mt-1">
              {streak.freezeAvailable ? "* ЗАМОРОЗКА ДОСТУПНА" : "* ЗАМОРОЗКА ИСПОЛЬЗОВАНА"}
            </div>
          </div>
          <div className="text-right">
            <Mono>СРЕДНЕЕ 7 ДН</Mono>
            <ScoreBig value={avg ?? 0} size={54} />
            {today && <div className="mono text-[10px] text-steel">СЕГОДНЯ {today.result.overall.toFixed(1)}</div>}
          </div>
        </div>
        <div className="mt-4">
          <Button onClick={onDaily}>{streak.todayDone ? "ПЕРЕСНЯТЬ ФОТО ДНЯ" : "ФОТО ДНЯ"}</Button>
        </div>
      </Card>

      <SectionTitle right={<Mono>ДЕНЬ / СРЕДНЕЕ / ПРОГНОЗ</Mono>}>ГРАФИК</SectionTitle>
      <Chart scans={asc} />

      <SectionTitle right={<Mono>{new Date().toLocaleDateString("ru-RU", { month: "long" }).toUpperCase()}</Mono>}>
        КАЛЕНДАРЬ
      </SectionTitle>
      <Calendar days={streak.days} frozen={streak.frozen} />

      <SectionTitle>СРАВНЕНИЕ</SectionTitle>
      <div className="grid grid-cols-4 gap-1 mb-3">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            onClick={() => setPeriod(p.id)}
            className={`mono text-[11px] py-2 border ${period === p.id ? "border-blood text-bone" : "border-line text-steel"}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {first && last && first !== last ? (
        <>
          <BeforeAfter before={first} after={last} />
          <Card className="p-4 mt-2">
            <div className="flex justify-between items-end">
              <div>
                <Mono>СРЕДНЕЕ</Mono>
                <div className="display text-[34px]">
                  {startAvg?.toFixed(1)} → {endAvg?.toFixed(1)}
                </div>
              </div>
              <Delta v={(endAvg ?? 0) - (startAvg ?? 0)} big />
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-3">
              {Object.keys(CATEGORY_LABELS).map((k) => {
                const a = rollingAvg(asc, first.createdAt, k), b = rollingAvg(asc, last.createdAt, k);
                if (a == null || b == null) return null;
                return (
                  <div key={k} className="flex justify-between border-b border-line py-1">
                    <span className="mono text-[11px] text-steel">{CATEGORY_LABELS[k as keyof typeof CATEGORY_LABELS]}</span>
                    <Delta v={b - a} />
                  </div>
                );
              })}
            </div>
          </Card>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <Button variant="ghost" onClick={runVideo} disabled={vp != null} className="!text-[18px]">
              {vp != null ? `ВИДЕО ${Math.round(vp * 100)}%` : "ВИДЕО-ИТОГ"}
            </Button>
            <Button variant="ghost" onClick={runReport} disabled={repBusy} className="!text-[18px]">
              {repBusy ? "АНАЛИЗ…" : "AI-ОТЧЁТ"}
            </Button>
          </div>
        </>
      ) : (
        <p className="text-steel text-[13px]">Нужно минимум 2 фото за выбранный период.</p>
      )}

      {video && (
        <Card className="p-3 mt-4">
          <video src={video.url} controls playsInline className="w-full aspect-[9/16] bg-ink" />
          <div className="mt-3">
            <Button onClick={() => shareFile(video.blob, `looksmax-timelapse.${video.ext}`)}>ПОДЕЛИТЬСЯ</Button>
          </div>
        </Card>
      )}

      {report && <Report rep={report} />}

      <SectionTitle right={<Mono>{scans.length}</Mono>}>ВСЕ ФОТО</SectionTitle>
      <div className="grid grid-cols-4 gap-1">
        {scans.map((s) => (
          <Thumb key={s.id} scan={s} onClick={() => onOpen(s.id)} />
        ))}
      </div>
    </div>
  );
}

function Delta({ v, big }: { v: number; big?: boolean }) {
  const t = `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;
  return <span className={`${big ? "display text-[34px]" : "mono text-[12px]"} ${v > 0 ? "text-blood" : "text-bone"}`}>{t}</span>;
}

function Thumb({ scan, onClick }: { scan: ScanRecord; onClick: () => void }) {
  const url = useMemo(() => URL.createObjectURL(scan.front), [scan]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <button onClick={onClick} className="relative aspect-square overflow-hidden border border-line">
      <img src={url} className="w-full h-full object-cover photo-bw" />
      <span className="absolute bottom-0 right-0 bg-ink/80 mono text-[10px] px-1">{scan.result.overall.toFixed(1)}</span>
    </button>
  );
}

function BeforeAfter({ before, after }: { before: ScanRecord; after: ScanRecord }) {
  const [x, setX] = useState(50);
  const a = useMemo(() => URL.createObjectURL(before.front), [before]);
  const b = useMemo(() => URL.createObjectURL(after.front), [after]);
  return (
    <div
      className="relative w-full aspect-[3/4] overflow-hidden border border-line touch-none"
      onPointerMove={(e) => {
        if (e.buttons === 0 && e.pointerType === "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        setX(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
      }}
    >
      <img src={b} className="absolute inset-0 w-full h-full object-cover photo-bw" />
      <img src={a} className="absolute inset-0 w-full h-full object-cover photo-bw" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} />
      <div className="absolute inset-y-0 w-[2px] bg-blood" style={{ left: `${x}%` }} />
      <span className="absolute top-2 left-2 mono text-[10px] bg-ink/70 px-1">
        БЫЛО {new Date(before.createdAt).toLocaleDateString("ru-RU")}
      </span>
      <span className="absolute top-2 right-2 mono text-[10px] bg-ink/70 px-1">
        СТАЛО {new Date(after.createdAt).toLocaleDateString("ru-RU")}
      </span>
    </div>
  );
}

function Calendar({ days, frozen }: { days: Set<string>; frozen: Set<string> }) {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  const first = (new Date(y, m, 1).getDay() + 6) % 7;
  const total = new Date(y, m + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  return (
    <Card className="p-3">
      <div className="grid grid-cols-7 gap-1">
        {["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"].map((d) => (
          <div key={d} className="mono text-[9px] text-steel text-center">{d}</div>
        ))}
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const k = dayKey(new Date(y, m, d));
          const on = days.has(k), fr = frozen.has(k), isToday = d === now.getDate();
          return (
            <div
              key={i}
              className={`aspect-square flex items-center justify-center text-[11px] mono border ${
                on ? "border-blood bg-blood/15 text-bone" : fr ? "border-steel text-steel" : "border-line text-steel/60"
              } ${isToday ? "outline outline-1 outline-bone" : ""}`}
            >
              {on ? <span className="text-blood">■</span> : fr ? "*" : d}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Chart({ scans }: { scans: ScanRecord[] }) {
  if (scans.length < 1) return <p className="text-steel text-[13px]">Пока нет данных.</p>;
  const W = 340, H = 170, P = 24;
  const t0 = scans[0].createdAt;
  const lastFull = [...scans].reverse().find((s) => s.mode === "full" && s.result.potentialTimeline.length);
  const forecast = lastFull
    ? [{ t: lastFull.createdAt, v: lastFull.result.overall }, ...lastFull.result.potentialTimeline.map((s) => ({ t: lastFull.createdAt + s.weeks * 7 * 864e5, v: s.score }))]
    : [];
  const lastT = scans[scans.length - 1].createdAt;
  // показываем прогноз не дальше чем на 45 дней вперёд, чтобы данные не сжимались
  const tEnd = Math.max(lastT, t0 + 7 * 864e5, Math.min(forecast.length ? forecast[forecast.length - 1].t : 0, lastT + 45 * 864e5));
  const vals = [...scans.map((s) => s.result.overall), ...forecast.map((f) => f.v)];
  const lo = Math.floor(Math.min(...vals) - 0.3), hi = Math.ceil(Math.max(...vals) + 0.3);
  const X = (t: number) => P + ((t - t0) / Math.max(1, tEnd - t0)) * (W - P * 2);
  const Y = (v: number) => H - P - ((v - lo) / Math.max(0.1, hi - lo)) * (H - P * 2);
  const daily = scans.map((s) => `${X(s.createdAt)},${Y(s.result.overall)}`).join(" ");
  const avg = scans
    .map((s) => ({ t: s.createdAt, v: rollingAvg(scans, s.createdAt) }))
    .filter((p) => p.v != null)
    .map((p) => `${X(p.t)},${Y(p.v!)}`)
    .join(" ");
  const fc = forecast.map((f) => `${X(f.t)},${Y(f.v)}`).join(" ");
  return (
    <Card className="p-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        <defs>
          <clipPath id="plot"><rect x={P} y={0} width={W - P * 2} height={H} /></clipPath>
        </defs>
        {[lo, (lo + hi) / 2, hi].map((v) => (
          <g key={v}>
            <line x1={P} x2={W - P} y1={Y(v)} y2={Y(v)} stroke="#2A2A2A" />
            <text x={2} y={Y(v) + 3} fill="#6B6B6B" fontSize="8" fontFamily="JetBrains Mono">{v.toFixed(1)}</text>
          </g>
        ))}
        {fc && <polyline points={fc} clipPath="url(#plot)" fill="none" stroke="#6B6B6B" strokeDasharray="4 3" strokeWidth="1.2" />}
        <polyline points={daily} fill="none" stroke="#EDEDE6" strokeOpacity="0.45" strokeWidth="1" />
        {scans.map((s) => (
          <circle key={s.id} cx={X(s.createdAt)} cy={Y(s.result.overall)} r="1.8" fill="#EDEDE6" />
        ))}
        <motion.polyline
          points={avg}
          fill="none"
          stroke="#E10600"
          strokeWidth="2.5"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.8 }}
        />
      </svg>
    </Card>
  );
}

function Report({ rep }: { rep: any }) {
  const r = rep.result;
  const track = { ahead: "ОПЕРЕЖАЕШЬ ПЛАН", on_track: "ИДЁШЬ ПО ПЛАНУ", behind: "ОТСТАЁШЬ ОТ ПЛАНА" }[r.onTrack as string];
  return (
    <>
      <SectionTitle right={<Mono>{new Date(rep.createdAt).toLocaleDateString("ru-RU")}</Mono>}>AI-ОТЧЁТ</SectionTitle>
      <Card className="p-4">
        <div className="flex justify-between items-start">
          <p className="text-[15px] leading-snug flex-1 pr-3">{r.headline}</p>
          <Delta v={r.overallChange} big />
        </div>
        <Mono className="text-blood">{track}</Mono>
        {[
          ["ВЫРОСЛО", r.improved],
          ["БЕЗ ИЗМЕНЕНИЙ", r.unchanged],
          ["СНИЗИЛОСЬ", r.declined],
        ].map(([t, list]: any) =>
          list?.length ? (
            <div key={t} className="mt-3">
              <Mono>{t}</Mono>
              {list.map((x: any) => (
                <p key={x.area} className="text-[13px] mt-1">
                  <span className="mono text-bone">{x.area}</span> {x.change != null && <Delta v={x.change} />} — {x.comment}
                </p>
              ))}
            </div>
          ) : null,
        )}
        <div className="mt-3">
          <Mono>НОВЫЙ ПОТЕНЦИАЛ</Mono>
          <div className="display text-[30px] text-blood">{Number(r.updatedPotential).toFixed(1)}</div>
          {r.updatedTimeline?.map((s: any) => (
            <p key={s.timeframe} className="mono text-[11px] text-steel">
              {Number(s.score).toFixed(1)} — {s.timeframe.toUpperCase()}
            </p>
          ))}
        </div>
        {r.nextFocus?.map((f: any) => (
          <div key={f.area} className="mt-3">
            <Mono className="text-blood">{f.area}</Mono>
            {f.steps.map((s: string) => (
              <p key={s} className="text-[13px] mt-1">— {s}</p>
            ))}
          </div>
        ))}
        <p className="text-[12px] text-steel mt-3">{r.consistencyNote}</p>
      </Card>
    </>
  );
}
