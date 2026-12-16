import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { TabBar, type Tab } from "./components/TabBar";
import { EASE } from "./components/ui";
import { getSettings, requestPersistence } from "./lib/db";
import { Analyzing } from "./screens/Analyzing";
import { Home } from "./screens/Home";
import { Locked } from "./screens/Locked";
import { Onboarding } from "./screens/Onboarding";
import { Results } from "./screens/Results";
import { Scan, type Captured } from "./screens/Scan";

type View =
  | { name: "tabs" }
  | { name: "scan" }
  | { name: "analyzing"; captured: Captured }
  | { name: "result"; id: string; fresh: boolean };

export default function App() {
  const [onboarded, setOnboarded] = useState(() => getSettings().onboarded);
  const [tab, setTab] = useState<Tab>("home");
  const [view, setView] = useState<View>({ name: "tabs" });

  if (!onboarded) {
    return (
      <>
        <Onboarding
          onDone={() => {
            requestPersistence();
            setOnboarded(true);
          }}
        />
        <div className="grain" />
      </>
    );
  }

  return (
    <div className="absolute inset-0 overflow-hidden bg-ink">
      <AnimatePresence mode="wait">
        {view.name === "tabs" && (
          <motion.div
            key={`tab-${tab}`}
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -18 }}
            transition={{ duration: 0.18, ease: EASE }}
            className="absolute inset-0 overflow-y-auto"
          >
            {tab === "home" && (
              <Home onScan={() => setView({ name: "scan" })} onOpen={(id) => setView({ name: "result", id, fresh: false })} />
            )}
            {tab === "shape" && (
              <Locked
                stage="ЭТАП 3"
                title={"ФОРМА\nЛИЦА"}
                text="Определение формы лица, правила для причёски, бороды, бровей и оправ, плюс поиск лучшего ракурса."
              />
            )}
            {tab === "hair" && (
              <Locked
                stage="ЭТАП 3"
                title={"ПОДБОР\nПРИЧЁСКИ"}
                text="5–6 причёсок под твою форму лица и тип волос, инструкция для барбера и примерка."
              />
            )}
            {tab === "advice" && (
              <Locked
                stage="ЭТАП 4"
                title={"AI\nADVICE"}
                text="Персональный разбор по приоритетам, уход за кожей и чат с ИИ про твоё лицо."
              />
            )}
            {tab === "progress" && (
              <Locked
                stage="ЭТАП 2"
                title={"ПРОГРЕСС\nИ СТРИК"}
                text="Фото дня, огонёк-серия, скользящее среднее, сравнение периодов и видео-итог месяца."
              />
            )}
          </motion.div>
        )}

        {view.name === "scan" && (
          <motion.div key="scan" className="absolute inset-0" exit={{ opacity: 0 }}>
            <Scan
              onCancel={() => setView({ name: "tabs" })}
              onCaptured={(captured) => setView({ name: "analyzing", captured })}
            />
          </motion.div>
        )}

        {view.name === "analyzing" && (
          <motion.div key="analyzing" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Analyzing
              captured={view.captured}
              onRetake={() => setView({ name: "scan" })}
              onDone={(id) => setView({ name: "result", id, fresh: true })}
            />
          </motion.div>
        )}

        {view.name === "result" && (
          <motion.div
            key={`result-${view.id}`}
            className="absolute inset-0"
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: EASE }}
          >
            <Results id={view.id} fresh={view.fresh} onBack={() => setView({ name: "tabs" })} />
          </motion.div>
        )}
      </AnimatePresence>

      {view.name === "tabs" && <TabBar tab={tab} onChange={setTab} />}
      <div className="grain" />
    </div>
  );
}
