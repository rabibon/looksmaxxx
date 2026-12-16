import { motion } from "framer-motion";

/** Огонёк-стрик: размер и искры растут со стриком */
export function Flame({ streak, size = 72 }: { streak: number; size?: number }) {
  const lvl = streak >= 100 ? 3 : streak >= 30 ? 2 : streak >= 7 ? 1 : 0;
  const scale = [0.7, 0.85, 1, 1.12][lvl];
  const dead = streak === 0;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <motion.svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        style={{ scale }}
        animate={dead ? {} : { scaleY: [1, 1.06, 0.97, 1.04, 1], rotate: [0, -1.5, 1, -0.5, 0] }}
        transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
      >
        <path
          d="M32 4c3 10 14 16 14 32a14 14 0 0 1-28 0c0-7 3-11 6-14 0 6 3 9 6 9-4-9 0-19 2-27z"
          fill={dead ? "none" : "#E10600"}
          stroke={dead ? "#2A2A2A" : "#E10600"}
          strokeWidth="2"
        />
        {!dead && <path d="M32 30c2 6 7 8 7 15a7 7 0 0 1-14 0c0-4 2-6 4-8 0 3 1 4 3 5-1-4-1-8 0-12z" fill="#EDEDE6" opacity="0.9" />}
      </motion.svg>
      {lvl >= 2 &&
        [0, 1, 2, 3].map((i) => (
          <motion.span
            key={i}
            className="absolute w-[3px] h-[3px] bg-blood"
            style={{ left: `${30 + i * 12}%`, bottom: "60%" }}
            animate={{ y: [0, -26 - i * 4], opacity: [1, 0] }}
            transition={{ duration: 1 + i * 0.2, repeat: Infinity, delay: i * 0.3 }}
          />
        ))}
    </div>
  );
}
