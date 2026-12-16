import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Button, Card, Mono, SectionTitle } from "../components/ui";
import { getScans } from "../lib/db";
import { aiTask, blobToBase64, errText } from "../lib/ai";
import { dayKey, getState, setState, unlock } from "../lib/store";
import type { ScanRecord } from "../lib/types";
import { toast } from "./Analyzing";
import { Empty } from "./Shape";

const PARAMS: { id: string; label: string; opts: string[] }[] = [
  { id: "type", label: "ТИП ВОЛОС", opts: ["прямые", "волнистые", "кудрявые", "афро"] },
  { id: "density", label: "ГУСТОТА", opts: ["редкие", "средние", "густые"] },
  { id: "length", label: "ТЕКУЩАЯ ДЛИНА", opts: ["очень короткие", "короткие", "средние", "длинные"] },
  { id: "hairline", label: "ЛИНИЯ РОСТА", opts: ["ровная", "залысины", "сильные залысины"] },
  { id: "style", label: "СТИЛЬ", opts: ["строгий", "уличный", "спортивный", "неважно"] },
  { id: "grow", label: "ГОТОВ ОТРАЩИВАТЬ", opts: ["да", "нет"] },
];

const TRYON_LIMIT = 3;

export function Hair({ onScan }: { onScan: () => void }) {
  const saved = getState().hair;
  const [scan, setScan] = useState<ScanRecord | null | undefined>(undefined);
  const [params, setParams] = useState<Record<string, string>>(saved?.params ?? {});
  const [result, setResult] = useState<any>(saved?.result ?? null);
  const [fav, setFav] = useState<string[]>(saved?.favorites ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [barber, setBarber] = useState<any>(null);
  const [tryon, setTryon] = useState<{ name: string; before: string; after?: string; busy: boolean; err?: string } | null>(null);

  useEffect(() => {
    getScans().then((s) => setScan(s.find((x) => x.mode === "full") ?? null));
  }, []);

  const ready = PARAMS.every((p) => params[p.id]);

  const run = async () => {
    if (!scan) return;
    setBusy(true);
    setErr("");
    try {
      const r = await aiTask("hairstyle", {
        image: await blobToBase64(scan.front),
        metrics: scan.metrics,
        shape: getState().faceshape?.shape,
        params,
      });
      r.bestMatches?.sort((a: any, b: any) => b.matchScore - a.matchScore);
      setResult(r);
      setState({ hair: { params, result: r, favorites: fav } });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const toggleFav = (name: string) => {
    const next = fav.includes(name) ? fav.filter((x) => x !== name) : [...fav, name];
    setFav(next);
    setState((s) => ({ hair: { params, result, ...s.hair, favorites: next } }));
    if (next.length && unlock("hair")) toast("АЧИВКА: ВЫБРАЛ ПРИЧЁСКУ");
  };

  const runTryon = async (m: any) => {
    if (!scan) return;
    const st = getState();
    const day = st.tryonDay?.date === dayKey() ? st.tryonDay : { date: dayKey(), count: 0 };
    if (st.tryonDay?.blockedUntil && st.tryonDay.blockedUntil > Date.now()) {
      return toast("ПРИМЕРКА НЕДОСТУПНА НА БЕСПЛАТНОМ КЛЮЧЕ");
    }
    if (day.count >= TRYON_LIMIT) return toast(`ЛИМИТ: ${TRYON_LIMIT} ПРИМЕРКИ В ДЕНЬ`);
    const b64 = await blobToBase64(scan.front);
    setTryon({ name: m.nameRu || m.name, before: `data:image/jpeg;base64,${b64}`, busy: true });
    try {
      const r = await aiTask<{ image: string; mime: string }>("tryon", {
        image: b64,
        name: m.name,
        description: `${m.length?.top}, бока ${m.length?.sides}. ${m.stylingSteps?.join(". ")}`,
      });
      setState({ tryonDay: { date: dayKey(), count: day.count + 1 } });
      setTryon((t) => t && { ...t, busy: false, after: `data:${r.mime};base64,${r.image}` });
    } catch (e: any) {
      if (e?.code === "TRYON_UNAVAILABLE") {
        setState({ tryonDay: { ...day, blockedUntil: Date.now() + 864e5 } });
        setTryon((t) => t && { ...t, busy: false, err: "ПРИМЕРКА НЕДОСТУПНА НА БЕСПЛАТНОМ КЛЮЧЕ" });
      } else setTryon((t) => t && { ...t, busy: false, err: errText(e) });
    }
  };

  if (scan === undefined) return <div />;
  const tryLeft = (() => {
    const t = getState().tryonDay;
    return TRYON_LIMIT - (t?.date === dayKey() ? t.count : 0);
  })();

  return (
    <div className="px-5 pb-32">
      <header className="safe-top flex justify-between items-center pt-2">
        <span className="display text-[24px]">ПОДБОР ПРИЧЁСКИ</span>
        <Mono>ПРИМЕРОК: {Math.max(0, tryLeft)}</Mono>
      </header>

      {!scan ? (
        <Empty text="Сначала сделай полный скан — причёски подбираются под твоё лицо." action="ПОЛНЫЙ СКАН" onClick={onScan} />
      ) : (
        <>
          {PARAMS.map((p) => (
            <div key={p.id} className="mt-5">
              <Mono>{p.label}</Mono>
              <div className="flex flex-wrap gap-1 mt-2">
                {p.opts.map((o) => (
                  <button
                    key={o}
                    onClick={() => setParams((s) => ({ ...s, [p.id]: o }))}
                    className={`mono text-[11px] uppercase px-3 py-2 border transition-colors ${
                      params[p.id] === o ? "border-blood bg-blood text-ink" : "border-line text-steel"
                    }`}
                  >
                    {o}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="mt-6">
            <Button onClick={run} disabled={!ready || busy}>
              {busy ? "ПОДБИРАЮ…" : result ? "ПОДОБРАТЬ ЗАНОВО" : "ПОДОБРАТЬ"}
            </Button>
            {err && <p className="mono text-[11px] text-blood mt-2">{err}</p>}
          </div>

          {result && (
            <>
              <SectionTitle right={<Mono>{result.bestMatches?.length} ВАРИАНТОВ</Mono>}>ТВОИ ПРИЧЁСКИ</SectionTitle>
              <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory -mx-5 px-5 pb-2">
                {result.bestMatches?.map((m: any, i: number) => (
                  <Card key={m.name} delay={i * 0.04} className="snap-center shrink-0 w-[84%] p-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <Mono>#{i + 1} · {m.name}</Mono>
                        <div className="display text-[30px] leading-tight mt-1">{m.nameRu}</div>
                      </div>
                      <button onClick={() => toggleFav(m.name)} className={`mono text-[18px] ${fav.includes(m.name) ? "text-blood" : "text-steel"}`}>
                        {fav.includes(m.name) ? "■" : "□"}
                      </button>
                    </div>
                    <div className="flex items-end gap-3 mt-2">
                      <span className="display text-[64px] text-blood leading-none">{Number(m.matchScore).toFixed(1)}</span>
                      <span className="mono text-[11px] text-steel mb-2">/10</span>
                      {m.expectedGain > 0 && <span className="mono text-[11px] text-bone mb-2 ml-auto">+{Number(m.expectedGain).toFixed(1)} К БАЛЛУ</span>}
                    </div>
                    <p className="text-[13px] mt-3 leading-snug">{m.whyItWorks}</p>
                    <div className="grid grid-cols-2 gap-1 mt-3">
                      <Cell k="ВЕРХ" v={m.length?.top} />
                      <Cell k="БОКА" v={m.length?.sides} />
                      <Cell k="УХОД" v={{ low: "ЛЁГКИЙ", medium: "СРЕДНИЙ", high: "СЛОЖНЫЙ" }[m.maintenance as string]} />
                      <Cell k="ОТРАСТИТЬ" v={m.timeToGrow || "—"} />
                    </div>
                    {m.products?.length > 0 && <p className="mono text-[10px] text-steel mt-2 uppercase">{m.products.join(" · ")}</p>}
                    <div className="grid grid-cols-2 gap-2 mt-4">
                      <Button variant="ghost" className="!text-[16px] !py-3" onClick={() => setBarber(m)}>ПОКАЗАТЬ БАРБЕРУ</Button>
                      <Button className="!text-[16px] !py-3" onClick={() => runTryon(m)}>ПРИМЕРИТЬ</Button>
                    </div>
                  </Card>
                ))}
              </div>
              {result.avoid?.length > 0 && (
                <>
                  <SectionTitle>ИЗБЕГАТЬ</SectionTitle>
                  <Card className="p-4">
                    {result.avoid.map((a: any) => (
                      <p key={a.name} className="text-[13px] mt-1"><span className="text-blood mono">{a.name}</span> — {a.reason}</p>
                    ))}
                  </Card>
                </>
              )}
              {result.beardSuggestion && (
                <Card className="p-4 mt-2">
                  <Mono>БОРОДА</Mono>
                  <p className="text-[13px] mt-1">{result.beardSuggestion}</p>
                </Card>
              )}
              {result.notes && <p className="text-[12px] text-steel mt-3">{result.notes}</p>}
            </>
          )}
        </>
      )}

      <AnimatePresence>
        {barber && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-ink safe-top safe-bottom px-6 overflow-y-auto"
            onClick={() => setBarber(null)}
          >
            <div className="flex justify-between pt-2">
              <Mono>ДЛЯ БАРБЕРА</Mono>
              <Mono>НАЖМИ, ЧТОБЫ ЗАКРЫТЬ</Mono>
            </div>
            <h1 className="display text-[52px] mt-6 leading-none">{barber.nameRu}</h1>
            <Mono className="text-blood">{barber.name}</Mono>
            <p className="text-[24px] leading-snug mt-6">{barber.barberInstructions}</p>
            <div className="mt-6 text-[20px]">
              <p>Верх: {barber.length?.top}</p>
              <p>Бока: {barber.length?.sides}</p>
            </div>
          </motion.div>
        )}
        {tryon && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-ink safe-top safe-bottom px-5 flex flex-col">
            <div className="flex justify-between items-center pt-2">
              <button onClick={() => setTryon(null)} className="mono text-[12px] text-bone py-2">← ЗАКРЫТЬ</button>
              <Mono>ПРИМЕРКА</Mono>
            </div>
            <h2 className="display text-[34px] mt-2">{tryon.name}</h2>
            <div className="flex-1 flex items-center">
              {tryon.after ? (
                <Slider before={tryon.before} after={tryon.after} />
              ) : (
                <div className="relative w-full aspect-[3/4] overflow-hidden border border-line">
                  <img src={tryon.before} className="w-full h-full object-cover photo-bw" />
                  {tryon.busy && <div className="scanline" />}
                  {tryon.err && (
                    <div className="absolute inset-0 bg-ink/85 flex items-center justify-center p-6 text-center">
                      <span className="display text-[28px] text-blood">{tryon.err}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
            {tryon.after && (
              <a href={tryon.after} download="looksmax-tryon.png" className="display text-center bg-blood text-ink py-4 text-[22px] mb-2">
                СОХРАНИТЬ
              </a>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Cell({ k, v }: { k: string; v?: string }) {
  return (
    <div className="border border-line p-2">
      <div className="mono text-[9px] text-steel">{k}</div>
      <div className="text-[12px] mt-1 leading-tight">{v || "—"}</div>
    </div>
  );
}

function Slider({ before, after }: { before: string; after: string }) {
  const [x, setX] = useState(50);
  return (
    <div
      className="relative w-full aspect-[3/4] overflow-hidden border border-line touch-none"
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setX(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
      }}
    >
      <img src={after} className="absolute inset-0 w-full h-full object-cover" />
      <img src={before} className="absolute inset-0 w-full h-full object-cover" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} />
      <div className="absolute inset-y-0 w-[2px] bg-blood" style={{ left: `${x}%` }} />
      <span className="absolute top-2 left-2 mono text-[10px] bg-ink/70 px-1">ДО</span>
      <span className="absolute top-2 right-2 mono text-[10px] bg-ink/70 px-1">ПОСЛЕ</span>
    </div>
  );
}
