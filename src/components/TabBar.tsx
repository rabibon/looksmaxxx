import type React from "react";
import { motion } from "framer-motion";
import { haptic } from "../lib/haptics";

export type Tab = "home" | "shape" | "hair" | "advice" | "progress";

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "square" as const };

const ICONS: Record<Tab, React.ReactElement> = {
  home: (
    <svg viewBox="0 0 24 24" width="24" height="24" {...S}>
      <path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  shape: (
    <svg viewBox="0 0 24 24" width="24" height="24" {...S}>
      <path d="M12 3c-4 0-7 3.2-7 7.6 0 2.7.8 5.2 2.1 7.1C8.4 19.6 10 21 12 21.6c2-.6 3.6-2 4.9-3.9 1.3-1.9 2.1-4.4 2.1-7.1C19 6.2 16 3 12 3z" />
      <path d="M5 11h14" />
    </svg>
  ),
  hair: (
    <svg viewBox="0 0 24 24" width="24" height="24" {...S}>
      <path d="M5 13c0-5 3-9 7-9s7 4 7 9" />
      <path d="M5 13c2-1 3-3.5 3.5-5.5M10 12c1.5-1.5 2.5-4 2.5-6.5M15 12c1-1.2 1.5-3 1.5-5" />
      <path d="M7 15v5M17 15v5" />
    </svg>
  ),
  advice: (
    <svg viewBox="0 0 24 24" width="24" height="24" {...S}>
      <path d="M4 4h16v12H9l-5 4z" />
      <path d="M8 9h8M8 12h5" />
    </svg>
  ),
  progress: (
    <svg viewBox="0 0 24 24" width="24" height="24" {...S}>
      <path d="M3 20h18" />
      <path d="M4 16l5-5 4 3 7-8" />
      <path d="M15 6h5v5" />
    </svg>
  ),
};

const LABELS: Record<Tab, string> = {
  home: "ГЛАВНАЯ",
  shape: "ФОРМА",
  hair: "ПРИЧЁСКИ",
  advice: "AI ADVICE",
  progress: "ПРОГРЕСС",
};

export function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="safe-bottom fixed bottom-0 inset-x-0 z-40 bg-ink border-t border-line">
      <div className="flex">
        {(Object.keys(LABELS) as Tab[]).map((t) => {
          const active = t === tab;
          return (
            <button
              key={t}
              onClick={() => {
                if (t !== tab) haptic("light");
                onChange(t);
              }}
              className={`relative flex-1 flex flex-col items-center gap-1 pt-3 pb-1 transition-colors duration-150 ${
                active ? "text-bone" : "text-steel"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="tab-indicator"
                  className="absolute top-0 left-3 right-3 h-[2px] bg-blood"
                  transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
                />
              )}
              {ICONS[t]}
              <span className="mono text-[9px] tracking-wider">{LABELS[t]}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
