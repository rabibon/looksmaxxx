import { useEffect, useMemo, useState } from "react";
import { Button, Card, Mono, SectionTitle } from "../components/ui";
import { getScans } from "../lib/db";
import { aiTask, blobToBase64, errText } from "../lib/ai";
import { getState, setState } from "../lib/store";
import type { ScanRecord } from "../lib/types";

export const SHAPE_RU: Record<string, string> = {
  oval: "ОВАЛЬНОЕ", round: "КРУГЛОЕ", square: "КВАДРАТНОЕ", rectangle: "ПРЯМОУГОЛЬНОЕ",
  heart: "СЕРДЦЕ", diamond: "РОМБ", triangle: "ТРЕУГОЛЬНОЕ", oblong: "ВЫТЯНУТОЕ",
};

// Эталонные силуэты форм (viewBox 100x130)
const SHAPE_PATH: Record<string, string> = {
  oval: "M50 5C75 5 88 30 88 60C88 95 70 125 50 125C30 125 12 95 12 60C12 30 25 5 50 5Z",
  round: "M50 10C78 10 92 35 92 65C92 98 74 122 50 122C26 122 8 98 8 65C8 35 22 10 50 10Z",
  square: "M14 12H86V90C86 110 72 124 50 124C28 124 14 110 14 90Z",
  rectangle: "M18 5H82V98C82 114 70 126 50 126C30 126 18 114 18 98Z",
  heart: "M10 12H90C90 60 72 108 50 126C28 108 10 60 10 12Z",
  diamond: "M50 4C62 20 92 48 90 66C86 96 66 126 50 126C34 126 14 96 10 66C8 48 38 20 50 4Z",
  triangle: "M30 8H70C82 50 92 90 86 108C80 122 64 126 50 126C36 126 20 122 14 108C8 90 18 50 30 8Z",
  oblong: "M50 2C70 2 80 24 80 60C80 100 68 128 50 128C32 128 20 100 20 60C20 24 30 2 50 2Z",
};

export function Shape({ onScan, onAngles }: { onScan: () => void; onAngles: () => void }) {
  const [scan, setScan] = useState<ScanRecord | null | undefined>(undefined);
  const [fs, setFs] = useState<any>(() => getState().faceshape ?? null);
  const [angle] = useState<any>(() => getState().angle ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    getScans().then((s) => setScan(s.find((x) => x.mode === "full") ?? null));
  }, []);
  const url = useMemo(() => (scan ? URL.createObjectURL(scan.front) : ""), [scan]);

  const run = async () => {
    if (!scan) return;
    setBusy(true);
    setErr("");
    try {
      const r = await aiTask("faceshape", { image: await blobToBase64(scan.front), metrics: scan.metrics });
      setState({ faceshape: { ...r, scanId: scan.id } });
      setFs({ ...r, scanId: scan.id });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  if (scan === undefined) return <div />;

  return (
    <div className="px-5 pb-32">
      <header className="safe-top flex justify-between items-center pt-2">
        <span className="display text-[24px]">ФОРМА ЛИЦА</span>
        <Mono>{fs ? `CONF ${Math.round((fs.confidence ?? 0) * 100)}%` : "—"}</Mono>
      </header>

      {!scan ? (
        <Empty text="Сначала сделай полный скан — форма лица определяется по нему." action="ПОЛНЫЙ СКАН" onClick={onScan} />
      ) : (
        <>
          <div className="relative mt-6 w-full aspect-[3/4] overflow-hidden border border-line">
            <img src={url} className="absolute inset-0 w-full h-full object-cover photo-bw opacity-70" />
            {fs && (
              <svg viewBox="0 0 100 130" className="absolute inset-[12%_18%] w-[64%] h-[76%]" preserveAspectRatio="none">
                <path d={SHAPE_PATH[fs.shape]} fill="none" stroke="#E10600" strokeWidth="0.8" strokeDasharray="2 1.5" />
                {[
                  ["ЛОБ", 30, fs.proportions?.forehead],
                  ["СКУЛЫ", 58, fs.proportions?.cheekbones],
                  ["ЧЕЛЮСТЬ", 92, fs.proportions?.jaw],
                ].map(([l, y, v]: any) => (
                  <g key={l}>
                    <line x1="6" x2="94" y1={y} y2={y} stroke="#EDEDE6" strokeWidth="0.3" />
                    <text x="6" y={y - 1.5} fill="#EDEDE6" fontSize="3.6" fontFamily="JetBrains Mono">
                      {l} {v != null ? Number(v).toFixed(2) : ""}
                    </text>
                  </g>
                ))}
              </svg>
            )}
            {fs && (
              <div className="absolute left-0 right-0 bottom-0 p-4 bg-gradient-to-t from-ink to-transparent">
                <Mono className="text-bone">ФОРМА</Mono>
                <div className="display text-[52px] text-blood leading-none">{SHAPE_RU[fs.shape] ?? fs.shape}</div>
                {fs.secondaryShape && <Mono>+ {SHAPE_RU[fs.secondaryShape] ?? fs.secondaryShape}</Mono>}
              </div>
            )}
          </div>

          <div className="mt-4">
            <Button onClick={run} disabled={busy} variant={fs ? "ghost" : "primary"}>
              {busy ? "АНАЛИЗ…" : fs ? "ОБНОВИТЬ ПО ПОСЛЕДНЕМУ СКАНУ" : "ОПРЕДЕЛИТЬ ФОРМУ"}
            </Button>
            {err && <p className="mono text-[11px] text-blood mt-2">{err}</p>}
          </div>

          {fs && (
            <>
              <p className="text-[14px] mt-6 leading-snug">{fs.explanation}</p>
              <Card className="p-4 mt-3 border-blood/50">
                <Mono className="text-blood">ЦЕЛЬ</Mono>
                <p className="text-[14px] mt-1">{fs.goal}</p>
              </Card>
              <Rules title="ПРИЧЁСКА" r={fs.hairstyleRules} />
              <Rules title="БОРОДА" r={fs.beardRules} />
              <SectionTitle>БРОВИ</SectionTitle>
              <Card className="p-4">{fs.eyebrowRules?.map((x: string) => <p key={x} className="text-[13px] mt-1">— {x}</p>)}</Card>
              <Rules title="ОПРАВЫ" r={{ do: fs.glassesFrames?.recommended, avoid: fs.glassesFrames?.avoid }} />
            </>
          )}

          <SectionTitle right={<Mono>3 КАДРА</Mono>}>ЛУЧШИЙ РАКУРС</SectionTitle>
          {angle ? (
            <Card className="p-4">
              <div className="flex justify-between">
                <div>
                  <Mono>СИЛЬНАЯ СТОРОНА</Mono>
                  <div className="display text-[36px] text-blood">
                    {{ left: "ЛЕВАЯ", right: "ПРАВАЯ", equal: "РАВНЫЕ" }[angle.strongerSide as string]}
                  </div>
                </div>
                <div className="text-right">
                  <Mono>ПОВОРОТ / НАКЛОН</Mono>
                  <div className="mono text-[13px] mt-2">{angle.bestAngle?.yaw}</div>
                  <div className="mono text-[13px]">{angle.bestAngle?.pitch}</div>
                </div>
              </div>
              <p className="text-[13px] mt-2">{angle.bestAngle?.description}</p>
              <div className="grid grid-cols-3 gap-1 mt-3">
                {angle.ranking?.map((r: any, i: number) => (
                  <div key={r.shot} className={`border p-2 ${i === 0 ? "border-blood" : "border-line"}`}>
                    <div className="mono text-[9px] text-steel uppercase">{r.shot}</div>
                    <div className="display text-[26px]">{Number(r.score).toFixed(1)}</div>
                  </div>
                ))}
              </div>
              {angle.photoTips?.map((t: string) => <p key={t} className="text-[12px] text-steel mt-1">— {t}</p>)}
              <div className="mt-3">
                <Button variant="ghost" onClick={onAngles}>ПЕРЕСНЯТЬ</Button>
              </div>
            </Card>
          ) : (
            <Card className="p-4">
              <p className="text-[13px] text-steel">Анфас и два поворота головы на ~15°. ИИ найдёт сильную сторону и лучший ракурс для фото.</p>
              <div className="mt-3">
                <Button onClick={onAngles}>НАЙТИ РАКУРС</Button>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function Rules({ title, r }: { title: string; r?: { do?: string[]; avoid?: string[] } }) {
  if (!r) return null;
  return (
    <>
      <SectionTitle>{title}</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        <Card className="p-3">
          <Mono className="text-bone">ДА</Mono>
          {r.do?.map((x) => <p key={x} className="text-[12px] mt-1 leading-snug">{x}</p>)}
        </Card>
        <Card className="p-3">
          <Mono className="text-blood">НЕТ</Mono>
          {r.avoid?.map((x) => <p key={x} className="text-[12px] mt-1 leading-snug">{x}</p>)}
        </Card>
      </div>
    </>
  );
}

export function Empty({ text, action, onClick }: { text: string; action: string; onClick: () => void }) {
  return (
    <div className="mt-16">
      <p className="text-steel text-[14px] mb-6">{text}</p>
      <Button onClick={onClick}>{action}</Button>
    </div>
  );
}
