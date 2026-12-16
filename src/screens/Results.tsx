import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Brackets, Card, EASE, Mono, ScoreBar, ScoreBig, SectionTitle } from "../components/ui";
import { getScan, getScans } from "../lib/db";
import { computeStreak, getState } from "../lib/store";
import { makeStoryCard, shareFile } from "../lib/timelapse";
import { Button } from "../components/ui";
import { CATEGORY_LABELS, type ScanRecord } from "../lib/types";

export function Results({ id, onBack, fresh }: { id: string; onBack: () => void; fresh?: boolean }) {
  const [scan, setScan] = useState<ScanRecord | null>(null);
  useEffect(() => {
    getScan(id).then((s) => setScan(s ?? null));
  }, [id]);
  const photoUrl = useMemo(() => (scan ? URL.createObjectURL(scan.front) : ""), [scan]);
  useEffect(() => () => URL.revokeObjectURL(photoUrl), [photoUrl]);

  if (!scan) return <div className="absolute inset-0 bg-ink" />;
  const r = scan.result;
  const m = scan.metrics;
  const date = new Date(scan.createdAt).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });

  return (
    <div className="absolute inset-0 overflow-y-auto bg-ink pb-16">
      {/* шапка с фото */}
      <div className="relative h-[62vh] min-h-[420px]">
        <div className="absolute inset-0 photo-cold overflow-hidden">
          <img src={photoUrl} className="w-full h-full object-cover photo-bw" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-ink/50 via-transparent to-ink" />
        <div className="safe-top absolute top-0 inset-x-0 px-5 flex justify-between items-center">
          <button onClick={onBack} className="mono text-[12px] text-bone py-2">
            ← НАЗАД
          </button>
          <Mono className="text-bone/80">SCAN {date}</Mono>
        </div>
        <div className="absolute left-5 right-5 bottom-6">
          <Mono className="text-bone">ТВОЙ РЕЗУЛЬТАТ</Mono>
          <ScoreBig value={r.overall} size={150} glitch={fresh} />
          <div className="flex items-center gap-3 mt-2">
            <Mono className="text-bone">ПОТЕНЦИАЛ</Mono>
            <span className="display text-[28px]">→ {r.potential.toFixed(1)}</span>
            <ConfidenceTag c={r.confidence} />
          </div>
        </div>
      </div>

      <div className="px-5">
        {scan.source === "local" && (
          <Card className="p-4 mt-4 border-blood/60">
            <Mono className="text-blood">БАЗОВЫЙ РЕЖИМ</Mono>
            <p className="text-[13px] text-steel mt-1">
              Оценка только по пропорциям — без кожи, волос и бровей. Пересканируй, когда ИИ будет доступен.
            </p>
          </Card>
        )}

        <div className="mt-4">
          <Button
            variant="ghost"
            onClick={async () => {
              const streak = computeStreak(await getScans()).current;
              const blob = await makeStoryCard(scan, { streak, shape: getState().faceshape?.shape });
              await shareFile(blob, "looksmax-story.png");
            }}
          >
            ПОДЕЛИТЬСЯ В СТОРИС
          </Button>
        </div>

        {r.potentialTimeline.length > 0 && (<>
        {/* потенциал */}
        <SectionTitle right={<Mono>ПРОГНОЗ</Mono>}>ТВОЙ ПОТЕНЦИАЛ</SectionTitle>
        <PotentialScale current={r.overall} potential={r.potential} steps={r.potentialTimeline} />
        {r.potentialSummary && <p className="text-[14px] text-bone/90 mt-4 leading-snug">{r.potentialSummary}</p>}
        <div className="mt-4 flex flex-col gap-2">
          {r.potentialTimeline.map((s, k) => (
            <Card key={k} delay={0.05 * k} className="p-4">
              <div className="flex items-center justify-between">
                <span className="display text-[34px] text-blood">{s.score.toFixed(1)}</span>
                <div className="text-right">
                  <Mono className="text-bone">{s.timeframe.toUpperCase()}</Mono>
                  <div className="mono text-[10px] text-steel">+{(s.score - r.overall).toFixed(1)} К ТЕКУЩЕМУ</div>
                </div>
              </div>
              <ul className="mt-2 flex flex-col gap-1">
                {s.drivers.map((d) => (
                  <li key={d} className="text-[13px] text-steel flex gap-2">
                    <span className="text-blood">—</span>
                    {d}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>

        </>)}

        {/* категории */}
        <SectionTitle right={<Mono>{r.categories.length} ЗОН</Mono>}>ЗОНЫ ЛИЦА</SectionTitle>
        <div className="flex flex-col gap-2">
          {[...r.categories]
            .sort((a, b) => b.score - a.score)
            .map((c, k) => (
              <CategoryCard key={c.id} c={c} delay={0.03 * k} />
            ))}
        </div>

        {(r.topStrengths.length > 0 || r.topWeaknesses.length > 0) && (
          <div className="grid grid-cols-2 gap-2 mt-8">
            <ListCard title="СИЛЬНЫЕ" items={r.topStrengths} accent="text-bone" />
            <ListCard title="ЗОНЫ РОСТА" items={r.topWeaknesses} accent="text-blood" />
          </div>
        )}

        {r.quickWins.length > 0 && (
          <>
            <SectionTitle right={<Mono>БЫСТРЫЙ ЭФФЕКТ</Mono>}>QUICK WINS</SectionTitle>
            <Card className="p-4">
              {r.quickWins.map((q, k) => (
                <div key={q} className="flex gap-4 py-2 border-b border-line last:border-0">
                  <span className="mono text-blood text-[12px] pt-[2px]">{String(k + 1).padStart(2, "0")}</span>
                  <span className="text-[14px] leading-snug">{q}</span>
                </div>
              ))}
            </Card>
          </>
        )}

        {/* метрики */}
        <SectionTitle right={<Mono>MEDIAPIPE</Mono>}>МЕТРИКИ</SectionTitle>
        <div className="grid grid-cols-2 gap-[1px] bg-line border border-line">
          {[
            ["SYM", `${m.symmetry.toFixed(1)}%`],
            ["CANTHAL", `${m.canthalTilt >= 0 ? "+" : ""}${m.canthalTilt.toFixed(1)}°`],
            ["FWHR", m.fwhr.toFixed(2)],
            ["L/W", m.lengthToWidth.toFixed(2)],
            ["THIRDS", `${Math.round(m.thirds.upper * 100)}/${Math.round(m.thirds.middle * 100)}/${Math.round(m.thirds.lower * 100)}`],
            ["EYE/GAP", m.fifths.eyeWidthToIntercanthal.toFixed(2)],
            ["JAW/CHEEK", m.widths.jaw.toFixed(2)],
            ["GONIAL", m.gonialAngle != null ? `${m.gonialAngle.toFixed(0)}°` : "—"],
          ].map(([k, v]) => (
            <div key={k} className="bg-graphite p-3">
              <div className="mono text-[10px] text-steel">{k}</div>
              <div className="mono text-[18px] text-bone mt-1">{v}</div>
            </div>
          ))}
        </div>

        {r.photoIssues.length > 0 && (
          <Card className="p-4 mt-6">
            <Mono>УСЛОВИЯ ФОТО</Mono>
            {r.photoIssues.map((p) => (
              <p key={p} className="text-[13px] text-steel mt-1">— {p}</p>
            ))}
          </Card>
        )}

        <p className="mono text-[10px] text-steel mt-8 leading-relaxed">
          ОЦЕНКА РАЗВЛЕКАТЕЛЬНАЯ, НЕ НАУЧНАЯ. МЕДИЦИНСКИЕ ВОПРОСЫ — К ДЕРМАТОЛОГУ.
        </p>
      </div>
    </div>
  );
}

function ConfidenceTag({ c }: { c: "low" | "medium" | "high" }) {
  const label = { low: "LOW CONF", medium: "MED CONF", high: "HIGH CONF" }[c];
  return (
    <span className={`mono text-[10px] border px-2 py-[2px] ${c === "low" ? "border-blood text-blood" : "border-line text-steel"}`}>
      {label}
    </span>
  );
}

function PotentialScale({
  current,
  potential,
  steps,
}: {
  current: number;
  potential: number;
  steps: { score: number; timeframe: string }[];
}) {
  // шкала от (current − 0.5) до (potential + 0.3), чтобы рост был виден крупно
  const lo = Math.max(1, Math.floor((current - 0.5) * 2) / 2);
  const hi = Math.min(10, Math.ceil((potential + 0.3) * 2) / 2);
  const pos = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <Card className="px-5 pt-16 pb-6">
      <div className="relative h-[3px] bg-graphite-2 mx-1">
        <motion.div
          className="absolute inset-y-0 bg-blood"
          style={{ left: pos(current) }}
          initial={{ width: 0 }}
          animate={{ width: `calc(${pos(potential)} - ${pos(current)})` }}
          transition={{ duration: 0.9, ease: EASE, delay: 0.2 }}
        />
        <div className="absolute inset-y-0 left-0 bg-bone" style={{ width: pos(current) }} />
        {/* текущий */}
        <Marker left={pos(current)} label={current.toFixed(1)} sub="СЕЙЧАС" top />
        {steps.map((s, k) => (
          <Marker key={k} left={pos(s.score)} label={s.score.toFixed(1)} sub={s.timeframe} red top={k % 2 === 1} />
        ))}
      </div>
      <div className="flex justify-between mt-16">
        <Mono>{lo.toFixed(1)}</Mono>
        <Mono>{hi.toFixed(1)}</Mono>
      </div>
    </Card>
  );
}

function Marker({ left, label, sub, red, top }: { left: string; label: string; sub: string; red?: boolean; top?: boolean }) {
  return (
    <div className="absolute -translate-x-1/2" style={{ left, top: -5 }}>
      <div className={`w-[2px] h-[13px] mx-auto ${red ? "bg-blood" : "bg-bone"}`} />
      <div className={`absolute left-1/2 -translate-x-1/2 text-center whitespace-nowrap ${top ? "bottom-[18px]" : "top-[18px]"}`}>
        <div className={`mono text-[11px] ${red ? "text-blood" : "text-bone"}`}>{label}</div>
        <div className="mono text-[8px] text-steel max-w-[64px] whitespace-normal leading-tight">{sub.toUpperCase()}</div>
      </div>
    </div>
  );
}

function CategoryCard({ c, delay }: { c: ScanRecord["result"]["categories"][number]; delay: number }) {
  const [open, setOpen] = useState(false);
  const hasMore = c.observations.length > 0 || c.howToImprove.length > 0;
  return (
    <Card delay={delay} className="p-4" onClick={() => hasMore && setOpen((o) => !o)}>
      <div className="flex items-center justify-between">
        <div>
          <span className="display text-[22px]">{CATEGORY_LABELS[c.id] ?? c.id}</span>
          {!c.changeable && <span className="mono text-[9px] text-steel ml-2">ВРОЖДЁННОЕ</span>}
        </div>
        <div className="flex items-baseline gap-2">
          <span className="display text-[30px]">{c.score.toFixed(1)}</span>
          {c.potential > c.score && <span className="mono text-[11px] text-blood">→ {c.potential.toFixed(1)}</span>}
        </div>
      </div>
      <div className="mt-2">
        <ScoreBar score={c.score} potential={c.potential} />
      </div>
      <p className="text-[13px] text-steel mt-3 leading-snug">{c.verdict}</p>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE }}
            className="overflow-hidden"
          >
            {c.observations.length > 0 && (
              <div className="mt-4">
                <Mono>НАБЛЮДЕНИЯ</Mono>
                {c.observations.map((o) => (
                  <p key={o} className="text-[13px] mt-1 leading-snug">— {o}</p>
                ))}
              </div>
            )}
            {c.howToImprove.length > 0 && (
              <div className="mt-4">
                <Mono className="text-blood">КАК УЛУЧШИТЬ</Mono>
                {c.howToImprove.map((o) => (
                  <p key={o} className="text-[13px] mt-1 leading-snug">— {o}</p>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {hasMore && <div className="mono text-[9px] text-steel mt-3">{open ? "СВЕРНУТЬ ▲" : "ПОДРОБНЕЕ ▼"}</div>}
    </Card>
  );
}

function ListCard({ title, items, accent }: { title: string; items: string[]; accent: string }) {
  return (
    <Card className="p-4">
      <Mono className={accent}>{title}</Mono>
      {items.map((s) => (
        <p key={s} className="text-[13px] mt-2 leading-snug">{s}</p>
      ))}
    </Card>
  );
}
