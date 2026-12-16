import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { TabBar, type Tab } from "./components/TabBar";
import { Brackets, Button, EASE, Mono } from "./components/ui";
import { getSettings, requestPersistence } from "./lib/db";
import { aiTask, errText } from "./lib/ai";
import { canvasToBase64 } from "./lib/image";
import { photoWindow, setState, unlock } from "./lib/store";
import { haptic } from "./lib/haptics";
import { Advice } from "./screens/Advice";
import { Analyzing } from "./screens/Analyzing";
import { Hair } from "./screens/Hair";
import { Home } from "./screens/Home";
import { Onboarding } from "./screens/Onboarding";
import { Profile } from "./screens/Profile";
import { Progress } from "./screens/Progress";
import { Results } from "./screens/Results";
import { Scan, type Captured } from "./screens/Scan";
import { Shape } from "./screens/Shape";

type ScanMode = "full" | "daily" | "angles";
type View =
  | { name: "tabs" }
  | { name: "scan"; mode: ScanMode }
  | { name: "analyzing"; captured: Captured; mode: "full" | "daily"; outOfWindow: boolean }
  | { name: "angles"; captured: Captured }
  | { name: "result"; id: string; fresh: boolean }
  | { name: "profile" };

export default function App() {
  const [onboarded, setOnboarded] = useState(() => getSettings().onboarded);
  const [tab, setTab] = useState<Tab>("home");
  const [view, setView] = useState<View>({ name: "tabs" });
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);

  useEffect(() => {
    const on = (e: Event) => {
      const text = (e as CustomEvent).detail as string;
      const id = Date.now() + Math.random();
      if (/РАНГ|АЧИВКА/.test(text)) haptic("heavy");
      setToasts((t) => [...t, { id, text }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
    };
    window.addEventListener("lm-toast", on);
    return () => window.removeEventListener("lm-toast", on);
  }, []);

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

  const startScan = (mode: ScanMode) => setView({ name: "scan", mode });
  const openResult = (id: string) => setView({ name: "result", id, fresh: false });
  const back = () => setView({ name: "tabs" });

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
              <Home
                onScan={() => startScan("full")}
                onDaily={() => startScan("daily")}
                onOpen={openResult}
                onProfile={() => setView({ name: "profile" })}
              />
            )}
            {tab === "shape" && <Shape onScan={() => startScan("full")} onAngles={() => startScan("angles")} />}
            {tab === "hair" && <Hair onScan={() => startScan("full")} />}
            {tab === "advice" && <Advice onScan={() => startScan("full")} />}
            {tab === "progress" && <Progress onDaily={() => startScan("daily")} onOpen={openResult} />}
          </motion.div>
        )}

        {view.name === "scan" && (
          <motion.div key="scan" className="absolute inset-0" exit={{ opacity: 0 }}>
            <Scan
              mode={view.mode}
              onCancel={back}
              onCaptured={(captured) => {
                if (view.mode === "angles") return setView({ name: "angles", captured });
                const outOfWindow = view.mode === "daily" && !photoWindow(getSettings().wakeTime).inWindow;
                setView({ name: "analyzing", captured, mode: view.mode, outOfWindow });
              }}
            />
          </motion.div>
        )}

        {view.name === "analyzing" && (
          <motion.div key="analyzing" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Analyzing
              captured={view.captured}
              mode={view.mode}
              outOfWindow={view.outOfWindow}
              onRetake={() => startScan(view.mode)}
              onDone={(id) => setView({ name: "result", id, fresh: true })}
            />
          </motion.div>
        )}

        {view.name === "angles" && (
          <motion.div key="angles" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <AnglesBusy
              captured={view.captured}
              onDone={() => {
                setTab("shape");
                back();
              }}
              onRetry={() => startScan("angles")}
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
            <Results id={view.id} fresh={view.fresh} onBack={back} />
          </motion.div>
        )}

        {view.name === "profile" && (
          <motion.div key="profile" className="absolute inset-0" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
            <Profile onBack={back} />
          </motion.div>
        )}
      </AnimatePresence>

      {view.name === "tabs" && <TabBar tab={tab} onChange={setTab} />}

      <div className="fixed top-0 inset-x-0 z-[90] safe-top px-4 pointer-events-none flex flex-col gap-2">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ y: -30, opacity: 0, clipPath: "inset(0 100% 0 0)" }}
              animate={{ y: 0, opacity: 1, clipPath: "inset(0 0% 0 0)" }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.22, ease: EASE }}
              className={`border px-4 py-3 bg-ink ${/РАНГ/.test(t.text) ? "border-blood" : "border-bone"}`}
            >
              <span data-text={t.text} className={`display text-[20px] glitch glitch-run ${/РАНГ/.test(t.text) ? "text-blood" : ""}`}>
                {t.text}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="grain" />
    </div>
  );
}

function AnglesBusy({ captured, onDone, onRetry }: { captured: Captured; onDone: () => void; onRetry: () => void }) {
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const shots = [captured.front, ...(captured.turns ?? [])];
        const result = await aiTask("angle", {
          images: shots.map((c) => canvasToBase64(c)),
          labels: ["анфас", "поворот 1", "поворот 2"].slice(0, shots.length),
        });
        if (!alive) return;
        setState({ angle: result });
        if (unlock("angle")) window.dispatchEvent(new CustomEvent("lm-toast", { detail: "АЧИВКА: ЛУЧШИЙ РАКУРС НАЙДЕН" }));
        onDone();
      } catch (e) {
        if (alive) setErr(errText(e));
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="absolute inset-0 safe-top safe-bottom px-6 flex flex-col justify-center">
      <div className="relative w-24 h-24 mb-8">
        <Brackets color={err ? "#6B6B6B" : "#E10600"} />
      </div>
      {err ? (
        <>
          <h2 className="display text-[36px] text-blood">{err}</h2>
          <div className="mt-6 flex flex-col gap-2">
            <Button onClick={onRetry}>ПЕРЕСНЯТЬ</Button>
            <Button variant="ghost" onClick={onDone}>НАЗАД</Button>
          </div>
        </>
      ) : (
        <>
          <h2 className="display text-[40px]">ИЩУ ЛУЧШИЙ РАКУРС…</h2>
          <Mono className="mt-2">COMPARING 3 SHOTS</Mono>
        </>
      )}
    </div>
  );
}
