import { useEffect, useRef, useState } from "react";
import { Button, Card, Mono, SectionTitle } from "../components/ui";
import { getScans } from "../lib/db";
import { aiChat, aiTask, errText } from "../lib/ai";
import { addXp, getState, rollingAvg, setState } from "../lib/store";
import type { ScanRecord } from "../lib/types";
import { toast } from "./Analyzing";
import { Empty } from "./Shape";

const QUICK = ["Какая борода мне пойдёт?", "Как убрать мешки под глазами?", "Что улучшить в первую очередь?", "Какой уход за кожей мне нужен?"];

export function Advice({ onScan }: { onScan: () => void }) {
  const [scan, setScan] = useState<ScanRecord | null | undefined>(undefined);
  const [scans, setScans] = useState<ScanRecord[]>([]);
  const [adv, setAdv] = useState<any>(() => getState().advice ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msgs, setMsgs] = useState<{ role: "user" | "ai"; text: string }[]>(() => getState().chat ?? []);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getScans().then((s) => {
      setScans(s);
      setScan(s.find((x) => x.mode === "full") ?? null);
    });
  }, []);

  const trend = () =>
    [...scans].reverse().filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 8)) === 0)
      .map((s) => ({ date: new Date(s.createdAt).toLocaleDateString("ru-RU"), avg: rollingAvg(scans, s.createdAt) }));

  const run = async () => {
    if (!scan) return;
    setBusy(true);
    setErr("");
    try {
      const result = await aiTask("advice", { analysis: scan.result, faceshape: getState().faceshape ?? null, trend: trend() });
      const a = { result, scanId: scan.id };
      setState({ advice: a, checklist: { date: "", done: [] } });
      setAdv(a);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (scan && !adv && !busy) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scan]);

  const send = async (text: string) => {
    if (!text.trim() || typing || !scan) return;
    const next = [...msgs, { role: "user" as const, text: text.trim() }];
    setMsgs([...next, { role: "ai", text: "" }]);
    setInput("");
    setTyping(true);
    try {
      const final = await aiChat(
        next,
        { analysis: scan.result, faceshape: getState().faceshape?.shape, avg7: rollingAvg(scans) },
        (t) => setMsgs([...next, { role: "ai", text: t }]),
      );
      const all = [...next, { role: "ai" as const, text: final }];
      setMsgs(all);
      setState({ chat: all.slice(-40) });
    } catch (e) {
      setMsgs([...next, { role: "ai", text: errText(e) }]);
    } finally {
      setTyping(false);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  };

  if (scan === undefined) return <div />;
  const r = adv?.result;

  return (
    <div className="px-5 pb-32">
      <header className="safe-top flex justify-between items-center pt-2">
        <span className="display text-[24px]">AI ADVICE</span>
        {adv && <button onClick={run} disabled={busy} className="mono text-[11px] text-steel">{busy ? "…" : "ОБНОВИТЬ"}</button>}
      </header>

      {!scan ? (
        <Empty text="Сначала сделай полный скан — советы строятся по нему." action="ПОЛНЫЙ СКАН" onClick={onScan} />
      ) : !r ? (
        <div className="mt-10">
          <div className="relative h-[2px] bg-line overflow-hidden"><div className="scanline !h-full !w-1/3 !relative" /></div>
          <p className="mono text-[12px] mt-4">{busy ? "СОСТАВЛЯЮ ПЕРСОНАЛЬНЫЙ РАЗБОР…" : err}</p>
          {err && <div className="mt-4"><Button onClick={run}>ПОВТОРИТЬ</Button></div>}
        </div>
      ) : (
        <>
          <h1 className="display text-[34px] mt-6 leading-tight">{r.headline}</h1>
          {adv.scanId !== scan.id && <Mono className="text-blood">ЕСТЬ НОВЫЙ СКАН — НАЖМИ «ОБНОВИТЬ»</Mono>}

          <SectionTitle right={<Mono>ПРИОРИТЕТЫ</Mono>}>ЧТО ДЕЛАТЬ</SectionTitle>
          <div className="flex flex-col gap-2">
            {r.priorities?.sort((a: any, b: any) => a.rank - b.rank).map((p: any, i: number) => (
              <Card key={p.area} delay={i * 0.04} className="p-4">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="mono text-blood text-[12px]">{String(p.rank).padStart(2, "0")}</span>
                    <span className="display text-[24px] ml-3">{p.area}</span>
                  </div>
                  <div className="text-right">
                    {p.expectedGain > 0 && <div className="mono text-[12px] text-blood">+{Number(p.expectedGain).toFixed(1)}</div>}
                    <Mono>{{ high: "ВЫСОКИЙ", medium: "СРЕДНИЙ", low: "НИЗКИЙ" }[p.impact as string]} ЭФФЕКТ</Mono>
                  </div>
                </div>
                <p className="text-[13px] text-steel mt-2">{p.problem}</p>
                {p.steps?.map((s: string) => <p key={s} className="text-[13px] mt-1">— {s}</p>)}
                <Mono className="block mt-2">ЭФФЕКТ: {String(p.timeframe).toUpperCase()}</Mono>
              </Card>
            ))}
          </div>

          <SectionTitle>УХОД ЗА КОЖЕЙ</SectionTitle>
          <div className="grid grid-cols-3 gap-1">
            {[["УТРО", r.skincare?.morning], ["ВЕЧЕР", r.skincare?.evening], ["НЕДЕЛЯ", r.skincare?.weekly]].map(([t, l]: any) => (
              <Card key={t} className="p-3">
                <Mono className="text-bone">{t}</Mono>
                {l?.map((x: string) => <p key={x} className="text-[11px] mt-1 leading-snug">{x}</p>)}
              </Card>
            ))}
          </div>

          {r.grooming?.length > 0 && (
            <>
              <SectionTitle>ГРУМИНГ</SectionTitle>
              <Card className="p-4">{r.grooming.map((x: string) => <p key={x} className="text-[13px] mt-1">— {x}</p>)}</Card>
            </>
          )}
          {r.photoTips?.length > 0 && (
            <>
              <SectionTitle>ДЛЯ ФОТО</SectionTitle>
              <Card className="p-4">{r.photoTips.map((x: string) => <p key={x} className="text-[13px] mt-1">— {x}</p>)}</Card>
            </>
          )}
        </>
      )}

      {scan && (
        <>
          <SectionTitle right={<Mono>ЧАТ</Mono>}>СПРОСИ ИИ</SectionTitle>
          <div className="flex gap-1 overflow-x-auto -mx-5 px-5 pb-2">
            {QUICK.map((q) => (
              <button key={q} onClick={() => send(q)} className="shrink-0 mono text-[10px] uppercase border border-line px-3 py-2 text-steel">
                {q}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-2 mt-2">
            {msgs.map((m, i) => (
              <div
                key={i}
                className={`max-w-[88%] p-3 text-[14px] leading-snug whitespace-pre-wrap ${
                  m.role === "user" ? "self-end bg-graphite-2" : "self-start border border-line"
                }`}
              >
                {m.role === "ai" && <div className="mono text-[9px] text-blood mb-1">AI ADVICE</div>}
                {m.text || <span className="text-steel">▍</span>}
              </div>
            ))}
            <div ref={endRef} />
          </div>
          <form
            className="flex gap-2 mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Вопрос про своё лицо…"
              className="flex-1 bg-graphite border border-line px-3 py-3 text-[15px] outline-none focus:border-bone"
            />
            <button disabled={typing} className="display bg-blood text-ink px-4 text-[18px] disabled:opacity-40">→</button>
          </form>
          {msgs.length > 0 && (
            <button onClick={() => { setMsgs([]); setState({ chat: [] }); }} className="mono text-[10px] text-steel mt-3">
              ОЧИСТИТЬ ЧАТ
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** Чек-лист дня (на главной): из AI Advice */
export function DailyChecklist() {
  const st = getState();
  const items: string[] = st.advice?.result?.dailyChecklist ?? [];
  const today = new Date().toDateString();
  const [done, setDone] = useState<number[]>(st.checklist.date === today ? st.checklist.done : []);
  if (!items.length) return null;
  const toggle = (i: number) => {
    const was = done.includes(i);
    const next = was ? done.filter((x) => x !== i) : [...done, i];
    setDone(next);
    setState({ checklist: { date: today, done: next } });
    if (!was) {
      const r = addXp(5);
      if (r) toast(`НОВЫЙ РАНГ: ${r}`);
    }
  };
  return (
    <>
      <SectionTitle right={<Mono>{done.length}/{items.length}</Mono>}>ПЛАН НА СЕГОДНЯ</SectionTitle>
      <Card className="p-2">
        {items.map((t, i) => (
          <button key={t} onClick={() => toggle(i)} className="w-full flex items-center gap-3 p-2 border-b border-line last:border-0 text-left">
            <span className={`w-5 h-5 border shrink-0 flex items-center justify-center ${done.includes(i) ? "bg-blood border-blood" : "border-steel"}`}>
              {done.includes(i) && <span className="text-ink text-[12px]">✓</span>}
            </span>
            <span className={`text-[14px] ${done.includes(i) ? "text-steel line-through" : ""}`}>{t}</span>
          </button>
        ))}
      </Card>
    </>
  );
}
