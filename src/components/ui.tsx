import { animate, motion, useMotionValue } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";
import { haptic } from "../lib/haptics";

export const EASE = [0.2, 0.8, 0.2, 1] as const;

export function Mono({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`mono text-[11px] uppercase text-steel ${className}`}>{children}</span>;
}

export function Button({
  children,
  onClick,
  variant = "primary",
  disabled,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ghost";
  disabled?: boolean;
  className?: string;
}) {
  const base =
    "display w-full py-4 text-[22px] tracking-wide transition-colors duration-150 disabled:opacity-30 rounded-[2px]";
  const styles =
    variant === "primary"
      ? "bg-blood text-ink active:bg-[#b80500]"
      : "border border-line text-bone active:bg-graphite-2";
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      transition={{ duration: 0.12 }}
      disabled={disabled}
      onClick={() => {
        haptic("light");
        onClick?.();
      }}
      className={`${base} ${styles} ${className}`}
    >
      {children}
    </motion.button>
  );
}

/** Карточка с жёстким появлением через clip-path */
export function Card({
  children,
  className = "",
  delay = 0,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  onClick?: () => void;
}) {
  return (
    <motion.div
      initial={{ clipPath: "inset(0 0 100% 0)", y: 14, opacity: 0 }}
      animate={{ clipPath: "inset(0 0 0% 0)", y: 0, opacity: 1 }}
      transition={{ duration: 0.25, ease: EASE, delay }}
      onClick={onClick}
      className={`bg-graphite border border-line rounded-[2px] ${className}`}
    >
      {children}
    </motion.div>
  );
}

/** Прокручивающийся счётчик балла 1.0–10.0 */
export function useCountUp(target: number, duration = 1.1, start = 0) {
  const mv = useMotionValue(start);
  const [v, setV] = useState(start);
  useEffect(() => {
    const controls = animate(mv, target, { duration, ease: [0.1, 0.7, 0.2, 1] });
    const unsub = mv.on("change", setV);
    return () => {
      controls.stop();
      unsub();
    };
  }, [target, duration, mv]);
  return v;
}

export function ScoreBig({
  value,
  size = 160,
  color = "text-blood",
  glitch = false,
}: {
  value: number;
  size?: number;
  color?: string;
  glitch?: boolean;
}) {
  const v = useCountUp(value);
  const text = v.toFixed(1);
  return (
    <div className="flex items-end gap-2 leading-none">
      <span
        data-text={text}
        className={`display glitch ${glitch ? "glitch-run" : ""} ${color}`}
        style={{ fontSize: size }}
      >
        {text}
      </span>
      <span className="mono text-steel mb-[0.18em]" style={{ fontSize: Math.max(12, size * 0.11) }}>
        /10
      </span>
    </div>
  );
}

/** Горизонтальная полоска балла */
export function ScoreBar({ score, potential }: { score: number; potential?: number }) {
  return (
    <div className="relative h-[3px] w-full bg-graphite-2">
      {potential != null && potential > score && (
        <div className="absolute inset-y-0 left-0 bg-steel/40" style={{ width: `${potential * 10}%` }} />
      )}
      <motion.div
        className="absolute inset-y-0 left-0 bg-bone"
        initial={{ width: 0 }}
        animate={{ width: `${score * 10}%` }}
        transition={{ duration: 0.6, ease: EASE }}
      />
    </div>
  );
}

/** Угловые скобки рамки HUD */
export function Brackets({ color = "#EDEDE6", size = 26, stroke = 2 }: { color?: string; size?: number; stroke?: number }) {
  const s = { position: "absolute" as const, width: size, height: size, borderColor: color };
  return (
    <>
      <span style={{ ...s, top: 0, left: 0, borderTopWidth: stroke, borderLeftWidth: stroke }} />
      <span style={{ ...s, top: 0, right: 0, borderTopWidth: stroke, borderRightWidth: stroke }} />
      <span style={{ ...s, bottom: 0, left: 0, borderBottomWidth: stroke, borderLeftWidth: stroke }} />
      <span style={{ ...s, bottom: 0, right: 0, borderBottomWidth: stroke, borderRightWidth: stroke }} />
    </>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-end justify-between mb-3 mt-8">
      <h2 className="display text-[28px]">{children}</h2>
      {right}
    </div>
  );
}

export function Screen({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -24 }}
      transition={{ duration: 0.2, ease: EASE }}
      className={`absolute inset-0 overflow-y-auto ${className}`}
    >
      {children}
    </motion.div>
  );
}
