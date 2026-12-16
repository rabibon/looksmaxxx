import { motion } from "framer-motion";
import { Brackets, EASE, Mono } from "../components/ui";

export function Locked({ title, stage, text }: { title: string; stage: string; text: string }) {
  return (
    <div className="safe-top px-5 pb-32">
      <header className="flex justify-between items-center pt-2">
        <span className="display text-[24px]">LOOKSMAX</span>
        <Mono>{stage}</Mono>
      </header>
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE }}
        className="mt-20"
      >
        <div className="relative w-24 h-24">
          <Brackets color="#6B6B6B" />
          <div className="absolute inset-0 flex items-center justify-center mono text-steel text-[12px]">LOCKED</div>
        </div>
        <h1 className="display text-[56px] mt-8 whitespace-pre-line">{title}</h1>
        <p className="text-steel text-[14px] mt-4 max-w-[320px]">{text}</p>
      </motion.div>
    </div>
  );
}
