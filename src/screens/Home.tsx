import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Brackets, Button, Card, EASE, Mono, ScoreBig, SectionTitle } from "../components/ui";
import { getScans } from "../lib/db";
import type { ScanRecord } from "../lib/types";

export function Home({ onScan, onOpen }: { onScan: () => void; onOpen: (id: string) => void }) {
  const [scans, setScans] = useState<ScanRecord[] | null>(null);
  useEffect(() => {
    getScans().then(setScans);
  }, []);

  const today = new Date().toLocaleDateString("ru-RU", { weekday: "short", day: "2-digit", month: "short" }).toUpperCase();

  if (!scans) return <div />;
  const last = scans[0];

  return (
    <div className="px-5 pb-32">
      <header className="safe-top flex justify-between items-center pt-2">
        <span className="display text-[24px]">LOOKSMAX</span>
        <Mono>{today}</Mono>
      </header>

      {!last ? (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: EASE }}
          className="mt-16"
        >
          <div className="relative w-full aspect-square max-w-[300px] mx-auto">
            <Brackets size={40} />
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="display text-[120px] text-line">?.?</span>
              <Mono>/10</Mono>
            </div>
          </div>
          <h1 className="display text-[48px] mt-10">УЗНАЙ<br />СВОЙ БАЛЛ</h1>
          <p className="text-steel text-[14px] mt-3 mb-8">Скан анфас и профиль — около минуты. Оценка 10 зон и прогноз потенциала.</p>
          <Button onClick={onScan}>ПЕРВЫЙ СКАН</Button>
        </motion.div>
      ) : (
        <>
          <Card className="mt-6 p-5" onClick={() => onOpen(last.id)}>
            <div className="flex justify-between">
              <Mono>ПОСЛЕДНИЙ СКАН</Mono>
              <Mono>{new Date(last.createdAt).toLocaleDateString("ru-RU")}</Mono>
            </div>
            <ScoreBig value={last.result.overall} size={128} />
            <div className="flex items-center justify-between mt-3 pt-3 border-t border-line">
              <div>
                <Mono>ПОТЕНЦИАЛ</Mono>
                <div className="display text-[30px]">{last.result.potential.toFixed(1)}</div>
              </div>
              {last.result.potentialTimeline[0] && (
                <div className="text-right">
                  <Mono>БЛИЖАЙШИЙ ЭТАП</Mono>
                  <div className="display text-[30px] text-blood">
                    {last.result.potentialTimeline[0].score.toFixed(1)}
                  </div>
                  <div className="mono text-[10px] text-steel">
                    ЧЕРЕЗ {last.result.potentialTimeline[0].timeframe.toUpperCase()}
                  </div>
                </div>
              )}
            </div>
          </Card>

          <div className="mt-4">
            <Button onClick={onScan}>НОВЫЙ СКАН</Button>
          </div>

          <SectionTitle right={<Mono>{scans.length}</Mono>}>ИСТОРИЯ</SectionTitle>
          <div className="flex flex-col gap-2">
            {scans.map((s, k) => (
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
          <span className="text-steel">
            {new Date(scan.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
          </span>
        </div>
        <div className="mono text-[10px] text-steel">{scan.source === "local" ? "БАЗОВЫЙ" : "AI"} · {scan.mode.toUpperCase()}</div>
      </div>
      <span className="display text-[32px]">{scan.result.overall.toFixed(1)}</span>
    </Card>
  );
}
