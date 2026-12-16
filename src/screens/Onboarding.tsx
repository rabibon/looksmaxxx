import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { Brackets, Button, EASE, Mono } from "../components/ui";
import { setSettings } from "../lib/db";

const SLIDES = [
  {
    tag: "01 / СКАН",
    title: "ТОЧНЫЙ\nРАЗБОР\nЛИЦА",
    text: "478 точек лица считаются прямо на телефоне. ИИ оценивает 10 зон по шкале до 10.0.",
  },
  {
    tag: "02 / ПОТЕНЦИАЛ",
    title: "СКОЛЬКО\nТЫ МОЖЕШЬ\nНАБРАТЬ",
    text: "Реальный потолок и сроки: что даст стрижка за недели, а что — уход за кожей за месяцы.",
  },
  {
    tag: "03 / ПРОГРЕСС",
    title: "ФОТО\nКАЖДЫЙ\nДЕНЬ",
    text: "Одинаковые условия съёмки, скользящее среднее и честный график роста.",
  },
];

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const [wake, setWake] = useState("08:00");
  const last = i === SLIDES.length;

  return (
    <div className="safe-top safe-bottom absolute inset-0 flex flex-col px-6 overflow-hidden">
      <div className="flex justify-between items-center pt-2">
        <span className="display text-[20px]">LOOKSMAX</span>
        <Mono>
          {String(Math.min(i + 1, SLIDES.length + 1)).padStart(2, "0")} / {String(SLIDES.length + 1).padStart(2, "0")}
        </Mono>
      </div>

      <div className="flex-1 relative">
        <AnimatePresence mode="wait">
          {!last ? (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -40 }}
              transition={{ duration: 0.22, ease: EASE }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              onDragEnd={(_, info) => {
                if (info.offset.x < -60) setI((v) => v + 1);
                if (info.offset.x > 60 && i > 0) setI((v) => v - 1);
              }}
              className="absolute inset-0 flex flex-col justify-center"
            >
              <div className="relative w-28 h-28 mb-10">
                <Brackets color={i === 1 ? "#E10600" : "#EDEDE6"} />
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="display text-[44px] text-blood">{["10", "→", "30"][i]}</span>
                </div>
              </div>
              <Mono className="text-blood">{SLIDES[i].tag}</Mono>
              <h1 className="display text-[64px] mt-3 whitespace-pre-line">{SLIDES[i].title}</h1>
              <p className="text-steel text-[15px] mt-5 max-w-[320px] leading-snug">{SLIDES[i].text}</p>
            </motion.div>
          ) : (
            <motion.div
              key="setup"
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.22, ease: EASE }}
              className="absolute inset-0 flex flex-col justify-center gap-6"
            >
              <h1 className="display text-[52px]">НАСТРОЙКА</h1>

              <div className="border border-line p-4">
                <Mono>ВО СКОЛЬКО ТЫ ОБЫЧНО ВСТАЁШЬ</Mono>
                <input
                  type="time"
                  value={wake}
                  onChange={(e) => setWake(e.target.value)}
                  className="display block w-full bg-transparent text-[48px] mt-2 outline-none"
                />
                <p className="text-steel text-[13px] mt-1">
                  Лучшее окно для фото — через 1–2 часа после подъёма, когда сходит утренний отёк.
                </p>
              </div>

              <div className="border border-line p-4">
                <Mono className="text-bone">ПРИВАТНОСТЬ</Mono>
                <p className="text-steel text-[13px] mt-2 leading-snug">
                  Фото отправляется в ИИ (Google Gemini) только для анализа и не хранится на нашем сервере.
                  История сканов хранится только на этом телефоне.
                </p>
              </div>

              {!isStandalone() && (
                <div className="border border-blood/60 p-4">
                  <Mono className="text-blood">УСТАНОВИ НА ЭКРАН «ДОМОЙ»</Mono>
                  <p className="text-steel text-[13px] mt-2 leading-snug">
                    Safari → кнопка «Поделиться» → «На экран Домой». Так приложение работает на весь экран и не теряет данные.
                  </p>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="flex gap-1 mb-5">
        {[...SLIDES, null].map((_, k) => (
          <div key={k} className={`h-[2px] flex-1 ${k <= i ? "bg-blood" : "bg-line"} transition-colors`} />
        ))}
      </div>
      <Button
        onClick={() => {
          if (!last) return setI(i + 1);
          setSettings({ onboarded: true, wakeTime: wake });
          onDone();
        }}
      >
        {last ? "НАЧАТЬ" : "ДАЛЬШЕ"}
      </Button>
    </div>
  );
}
