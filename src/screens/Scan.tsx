import { FaceLandmarker, type FaceLandmarkerResult } from "@mediapipe/tasks-vision";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { Brackets, Button, EASE, Mono } from "../components/ui";
import { checkConditions, detectVideo, loadLandmarker, poseFromResult, type Conditions } from "../lib/face";
import { haptic } from "../lib/haptics";
import { fileToImage, frameToCanvas } from "../lib/image";

export interface Captured {
  front: HTMLCanvasElement;
  profile: HTMLCanvasElement | null;
  manual: boolean; // фото загружено из галереи, условия не проверялись
  turns?: HTMLCanvasElement[]; // кадры с поворотом (поиск ракурса)
}

type Step = "checklist" | "front" | "profile" | "turn1" | "turn2";

const CHECKLIST = [
  "Прошло 1–2 часа после сна",
  "Не после тренировки и не сразу после душа",
  "Лицом к окну, без верхнего света",
  "Волосы убраны со лба, без очков",
  "Нейтральное лицо, без улыбки",
];

export function Scan({
  onCancel,
  onCaptured,
  mode = "full",
}: {
  onCancel: () => void;
  onCaptured: (c: Captured) => void;
  mode?: "full" | "daily" | "angles";
}) {
  const [step, setStep] = useState<Step>("checklist");
  const [front, setFront] = useState<HTMLCanvasElement | null>(null);
  const [turn1, setTurn1] = useState<{ c: HTMLCanvasElement; yaw: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const onFile = async (f?: File | null) => {
    if (!f) return;
    const img = await fileToImage(f);
    onCaptured({ front: frameToCanvas(img), profile: null, manual: true });
  };

  return (
    <div className="absolute inset-0 bg-ink">
      <AnimatePresence mode="wait">
        {step === "checklist" && (
          <motion.div
            key="checklist"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE }}
            className="safe-top safe-bottom absolute inset-0 flex flex-col px-6"
          >
            <div className="flex justify-between items-center pt-2">
              <button onClick={onCancel} className="mono text-[12px] text-steel">
                ← НАЗАД
              </button>
              <Mono>{mode === "daily" ? "ФОТО ДНЯ" : mode === "angles" ? "ПОИСК РАКУРСА" : "ПЕРЕД СЪЁМКОЙ"}</Mono>
            </div>
            <h1 className="display text-[56px] mt-10">ОДИНАКОВЫЕ<br />УСЛОВИЯ</h1>
            <p className="text-steel text-[14px] mt-4 leading-snug">
              Свет, ракурс и утренний отёк меняют оценку сильнее, чем реальные изменения. Снимай каждый раз одинаково — иначе прогресс будет шумом.
            </p>
            <div className="mt-8 flex flex-col">
              {CHECKLIST.map((t, k) => (
                <motion.div
                  key={t}
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.05 * k, duration: 0.2, ease: EASE }}
                  className="flex items-center gap-4 py-3 border-b border-line"
                >
                  <span className="mono text-blood text-[12px]">{String(k + 1).padStart(2, "0")}</span>
                  <span className="text-[15px]">{t}</span>
                </motion.div>
              ))}
            </div>
            <div className="flex-1" />
            <Button onClick={() => setStep("front")}>ГОТОВ</Button>
            <button onClick={() => fileRef.current?.click()} className="mono text-[11px] text-steel py-4">
              ЗАГРУЗИТЬ ФОТО ИЗ ГАЛЕРЕИ
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
          </motion.div>
        )}

        {step === "front" && (
          <Camera
            key="front"
            kind="front"
            onBack={() => setStep("checklist")}
            onShot={(c) => {
              setFront(c);
              if (mode === "daily") onCaptured({ front: c, profile: null, manual: false });
              else setStep(mode === "angles" ? "turn1" : "profile");
            }}
          />
        )}

        {step === "turn1" && front && (
          <Camera
            key="turn1"
            kind="turn"
            label="01 / ПОВОРОТ ~15°"
            onBack={() => setStep("front")}
            onShot={(c, yaw) => {
              setTurn1({ c, yaw: yaw ?? 0 });
              setStep("turn2");
            }}
          />
        )}

        {step === "turn2" && front && turn1 && (
          <Camera
            key="turn2"
            kind="turn"
            label="02 / В ДРУГУЮ СТОРОНУ"
            oppositeOf={turn1.yaw}
            onBack={() => setStep("turn1")}
            onShot={(c) => onCaptured({ front, profile: null, manual: false, turns: [turn1.c, c] })}
          />
        )}

        {step === "profile" && front && (
          <Camera
            key="profile"
            kind="profile"
            onBack={() => setStep("front")}
            onShot={(c) => onCaptured({ front, profile: c, manual: false })}
            onSkip={() => onCaptured({ front, profile: null, manual: false })}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ---------------- Камера с HUD ----------------

const OVAL = FaceLandmarker.FACE_LANDMARKS_FACE_OVAL;
const EYES = [...FaceLandmarker.FACE_LANDMARKS_LEFT_EYE, ...FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE];
const BROWS = [...FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW, ...FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW];
const LIPS = FaceLandmarker.FACE_LANDMARKS_LIPS;

function Camera({
  kind,
  onBack,
  onShot,
  onSkip,
  label,
  oppositeOf,
}: {
  kind: "front" | "profile" | "turn";
  onBack: () => void;
  onShot: (c: HTMLCanvasElement, yaw?: number) => void;
  onSkip?: () => void;
  label?: string;
  oppositeOf?: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "denied" | "error" | "model">("loading");
  const [cond, setCond] = useState<Conditions | null>(null);
  const [yaw, setYaw] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);
  const okSince = useRef<number | null>(null);
  const wasOk = useRef(false);
  const shotDone = useRef(false);

  const turnOk =
    Math.abs(yaw) >= 10 && Math.abs(yaw) <= 25 && (oppositeOf == null || Math.sign(yaw) !== Math.sign(oppositeOf));
  const profileOk = kind === "turn" ? turnOk : Math.abs(yaw) > 35;
  const yawRef = useRef(0);
  yawRef.current = yaw;
  const onShotRef = useRef(onShot);
  onShotRef.current = onShot;

  const shoot = useCallback(() => {
    const v = videoRef.current;
    if (!v || shotDone.current) return;
    shotDone.current = true;
    haptic("heavy");
    setFlash(true);
    const c = frameToCanvas(v);
    setTimeout(() => onShotRef.current(c, yawRef.current), 180);
  }, []);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let alive = true;
    let lastTs = 0;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 1280 } },
          audio: false,
        });
      } catch (e) {
        if (alive) setStatus((e as DOMException)?.name === "NotAllowedError" ? "denied" : "error");
        return;
      }
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play().catch(() => {});
      try {
        await loadLandmarker();
      } catch {
        if (alive) setStatus("model");
        return;
      }
      if (!alive) return;
      setStatus("ready");

      const loop = async () => {
        if (!alive) return;
        const now = performance.now();
        if (v.readyState >= 2 && now - lastTs > 66) {
          lastTs = now;
          const res = await detectVideo(v, now);
          if (!alive) return;
          draw(res);
          const pose = poseFromResult(res);
          setYaw(pose.yaw);
          if (kind === "front") {
            const c = checkConditions(res, v);
            setCond(c);
            if (c.allOk) {
              if (!wasOk.current) haptic("light");
              wasOk.current = true;
              okSince.current ??= now;
              const left = 1000 - (now - okSince.current);
              setCountdown(Math.max(0, Math.ceil(left / 1000)));
              if (left <= 0) shoot();
            } else {
              wasOk.current = false;
              okSince.current = null;
              setCountdown(null);
            }
          }
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    })();

    function draw(res: FaceLandmarkerResult) {
      const c = overlayRef.current, v = videoRef.current;
      if (!c || !v) return;
      if (c.width !== v.videoWidth) {
        c.width = v.videoWidth;
        c.height = v.videoHeight;
      }
      const ctx = c.getContext("2d")!;
      ctx.clearRect(0, 0, c.width, c.height);
      const lms = res.faceLandmarks?.[0];
      if (!lms) return;
      const W = c.width, H = c.height;
      ctx.lineWidth = Math.max(1, W / 640);
      ctx.strokeStyle = "rgba(237,237,230,0.55)";
      const lines = (conn: { start: number; end: number }[]) => {
        ctx.beginPath();
        for (const { start, end } of conn) {
          ctx.moveTo(lms[start].x * W, lms[start].y * H);
          ctx.lineTo(lms[end].x * W, lms[end].y * H);
        }
        ctx.stroke();
      };
      lines(OVAL);
      lines(EYES);
      lines(BROWS);
      lines(LIPS);
      ctx.fillStyle = "rgba(237,237,230,0.5)";
      const r = Math.max(1, W / 700);
      for (let i = 0; i < 468; i += 4) ctx.fillRect(lms[i].x * W - r / 2, lms[i].y * H - r / 2, r, r);
      // перекрестье на кончике носа
      const n = lms[1];
      ctx.strokeStyle = "#E10600";
      ctx.beginPath();
      ctx.moveTo(n.x * W - 14, n.y * H);
      ctx.lineTo(n.x * W + 14, n.y * H);
      ctx.moveTo(n.x * W, n.y * H - 14);
      ctx.lineTo(n.x * W, n.y * H + 14);
      ctx.stroke();
    }

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [kind, shoot]);

  const items: Array<[string, { ok: boolean; hint: string } | undefined]> = cond
    ? [
        ["LIGHT", cond.light],
        ["ANGLE", cond.angle],
        ["DIST", cond.dist],
        ["CENTER", cond.center],
        ["NEUTRAL", cond.neutral],
      ]
    : [];
  const firstBad = items.find(([, v]) => v && !v.ok)?.[1]?.hint;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="absolute inset-0 bg-ink overflow-hidden"
    >
      {/* видео и оверлей с одинаковым object-cover и зеркалированием */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="absolute inset-0 w-full h-full object-cover"
        style={{ transform: "scaleX(-1)", filter: "grayscale(1) contrast(1.15)" }}
      />
      <canvas
        ref={overlayRef}
        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        style={{ transform: "scaleX(-1)" }}
      />

      {/* рамка */}
      <div className="absolute left-[10%] right-[10%] top-[16%] bottom-[24%] pointer-events-none">
        <Brackets color={kind === "front" && cond?.allOk ? "#E10600" : "#EDEDE6"} size={34} />
      </div>

      {/* верх */}
      <div className="safe-top absolute top-0 inset-x-0 px-5 flex justify-between items-center">
        <button onClick={onBack} className="mono text-[12px] text-bone/80 py-2">
          ← НАЗАД
        </button>
        <Mono className="text-bone/80">{label ?? (kind === "front" ? "01 / АНФАС" : "02 / ПРОФИЛЬ")}</Mono>
      </div>

      {/* подсказка */}
      <div className="absolute inset-x-0 top-[9%] flex justify-center px-6 text-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={
              status !== "ready" ? status : kind !== "front" ? String(profileOk) : cond?.allOk ? "ok" : firstBad ?? "wait"
            }
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="display text-[26px]"
          >
            {status === "loading" && "ЗАГРУЗКА СКАНЕРА…"}
            {status === "denied" && <span className="text-blood">НЕТ ДОСТУПА К КАМЕРЕ</span>}
            {status === "error" && <span className="text-blood">КАМЕРА НЕДОСТУПНА</span>}
            {status === "model" && <span className="text-blood">СКАНЕР НЕ ЗАГРУЗИЛСЯ — ПРОВЕРЬ ИНТЕРНЕТ</span>}
            {status === "ready" &&
              (kind !== "front" ? (
                profileOk ? <span className="text-blood">ОК — СНИМАЙ</span> : kind === "turn" ? "ПОВЕРНИ ГОЛОВУ НА ~15°" : "ПОВЕРНИ ГОЛОВУ В ПРОФИЛЬ"
              ) : cond?.allOk ? (
                <span className="text-blood">ДЕРЖИ — {countdown ?? 1}</span>
              ) : (
                firstBad ?? "СМОТРИ В КАМЕРУ"
              ))}
          </motion.div>
        </AnimatePresence>
      </div>

      {status === "denied" && (
        <p className="absolute inset-x-8 top-[22%] text-center text-steel text-[13px]">
          Разреши доступ: Настройки → Safari → Камера → «Разрешить». Или загрузи фото из галереи на прошлом экране.
        </p>
      )}

      {/* низ: индикаторы и кнопки */}
      <div className="safe-bottom absolute bottom-0 inset-x-0 px-5 pb-2 bg-gradient-to-t from-ink via-ink/85 to-transparent pt-16">
        {kind === "front" ? (
          <div className="grid grid-cols-5 gap-1 mb-4">
            {(items.length ? items : (["LIGHT", "ANGLE", "DIST", "CENTER", "NEUTRAL"].map((k) => [k, undefined]) as typeof items)).map(
              ([k, v]) => (
                <div
                  key={k}
                  className={`border py-2 text-center transition-colors duration-150 ${
                    v?.ok ? "border-bone text-bone" : "border-line text-steel"
                  }`}
                >
                  <div className="mono text-[9px]">{k}</div>
                  <div className={`mono text-[10px] mt-1 ${v?.ok ? "text-bone" : "text-blood"}`}>{v ? (v.ok ? "OK" : "—") : "··"}</div>
                </div>
              ),
            )}
          </div>
        ) : (
          <div className="flex justify-between mb-4">
            <Mono>YAW {Math.abs(yaw).toFixed(0)}°</Mono>
            <Mono>{kind === "turn" ? "НУЖНО 10–25°" : "НУЖНО > 35°"}</Mono>
          </div>
        )}

        <div className="flex items-center gap-3">
          <motion.button
            whileTap={{ scale: 0.92 }}
            disabled={kind === "front" ? !cond?.allOk : !profileOk}
            onClick={shoot}
            className="relative w-[74px] h-[74px] shrink-0 rounded-full border-2 border-bone disabled:border-line flex items-center justify-center"
          >
            <span
              className={`block w-[58px] h-[58px] rounded-full transition-colors ${
                (kind === "front" ? cond?.allOk : profileOk) ? "bg-blood" : "bg-graphite-2"
              }`}
            />
          </motion.button>
          <div className="flex-1">
            {kind === "front" ? (
              <p className="mono text-[10px] text-steel leading-relaxed">
                ЗАТВОР ВКЛЮЧИТСЯ, КОГДА ВСЕ ИНДИКАТОРЫ OK. СНИМОК — АВТОМАТИЧЕСКИ.
              </p>
            ) : onSkip ? (
              <Button variant="ghost" onClick={onSkip} className="!text-[18px] !py-3">
                ПРОПУСТИТЬ ПРОФИЛЬ
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {flash && (
          <motion.div
            initial={{ opacity: 0.9 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="absolute inset-0 bg-bone pointer-events-none"
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}
