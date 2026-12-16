import {
  FaceLandmarker,
  FilesetResolver,
  type FaceLandmarkerResult,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import type { FaceMetrics } from "./types";

const WASM_PATH = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

let landmarker: FaceLandmarker | null = null;
let loading: Promise<FaceLandmarker> | null = null;
let mode: "VIDEO" | "IMAGE" = "VIDEO";

export function loadLandmarker(): Promise<FaceLandmarker> {
  if (landmarker) return Promise.resolve(landmarker);
  if (loading) return loading;
  loading = (async () => {
    const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
    const make = (delegate: "GPU" | "CPU") =>
      FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
    try {
      landmarker = await make("GPU");
    } catch {
      landmarker = await make("CPU");
    }
    mode = "VIDEO";
    return landmarker;
  })();
  loading.catch(() => (loading = null));
  return loading;
}

async function setMode(m: "VIDEO" | "IMAGE") {
  const lm = await loadLandmarker();
  if (mode !== m) {
    await lm.setOptions({ runningMode: m });
    mode = m;
  }
  return lm;
}

export async function detectVideo(video: HTMLVideoElement, ts: number) {
  const lm = await setMode("VIDEO");
  return lm.detectForVideo(video, ts);
}

export async function detectImage(img: HTMLCanvasElement | HTMLImageElement) {
  const lm = await setMode("IMAGE");
  return lm.detect(img);
}

// ---------- Индексы лендмарков (канонический face mesh MediaPipe) ----------
export const LM = {
  top: 10,
  glabella: 9,
  nasion: 168,
  noseTip: 1,
  subnasale: 2,
  upperLip: 0,
  chin: 152,
  cheekR: 234,
  cheekL: 454,
  foreheadR: 54,
  foreheadL: 284,
  jawR: 172,
  jawL: 397,
  chinR: 148,
  chinL: 377,
  eyeOuterR: 33,
  eyeInnerR: 133,
  eyeInnerL: 362,
  eyeOuterL: 263,
  irisR: 468,
  irisL: 473,
} as const;

// Пары для зеркальной симметрии (правая сторона, левая сторона)
const SYM_PAIRS: Array<[number, number]> = [
  [33, 263], [133, 362], [70, 300], [105, 334], [61, 291], [234, 454],
  [172, 397], [58, 288], [127, 356], [48, 278], [50, 280], [148, 377], [159, 386], [145, 374],
];

type P = { x: number; y: number };

function px(l: NormalizedLandmark, w: number, h: number): P {
  return { x: l.x * w, y: l.y * h };
}
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

/** yaw / pitch / roll в градусах из матрицы трансформации лица (column-major 4x4) */
export function poseFromResult(res: FaceLandmarkerResult) {
  const m = res.facialTransformationMatrixes?.[0]?.data;
  if (!m) return { yaw: 0, pitch: 0, roll: 0 };
  const r00 = m[0], r10 = m[1], r20 = m[2], r21 = m[6], r22 = m[10];
  const deg = 180 / Math.PI;
  return {
    pitch: Math.atan2(r21, r22) * deg,
    yaw: Math.asin(Math.max(-1, Math.min(1, -r20))) * deg,
    roll: Math.atan2(r10, r00) * deg,
  };
}

function angleAt(vertex: P, a: P, b: P) {
  const v1 = { x: a.x - vertex.x, y: a.y - vertex.y };
  const v2 = { x: b.x - vertex.x, y: b.y - vertex.y };
  const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** Геометрические метрики анфас. w/h — размеры изображения в пикселях. */
export function computeMetrics(
  res: FaceLandmarkerResult,
  w: number,
  h: number,
  profile?: { res: FaceLandmarkerResult; w: number; h: number } | null,
): FaceMetrics | null {
  const lms = res.faceLandmarks?.[0];
  if (!lms) return null;

  // убираем наклон головы (roll), чтобы углы считались относительно линии глаз
  const innerR = px(lms[LM.eyeInnerR], w, h);
  const innerL = px(lms[LM.eyeInnerL], w, h);
  const rollRad = Math.atan2(innerL.y - innerR.y, innerL.x - innerR.x);
  const cx = (innerR.x + innerL.x) / 2;
  const cy = (innerR.y + innerL.y) / 2;
  const cos = Math.cos(-rollRad), sin = Math.sin(-rollRad);
  const p = (i: number): P => {
    const q = px(lms[i], w, h);
    const dx = q.x - cx, dy = q.y - cy;
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  };

  const cheekW = dist(p(LM.cheekR), p(LM.cheekL));
  const foreheadW = dist(p(LM.foreheadR), p(LM.foreheadL));
  const jawW = dist(p(LM.jawR), p(LM.jawL));
  const chinW = dist(p(LM.chinR), p(LM.chinL));

  // трети: верх (верх сетки → межбровье), середина (межбровье → низ носа), низ (низ носа → подбородок)
  const upper = Math.abs(p(LM.glabella).y - p(LM.top).y);
  const middle = Math.abs(p(LM.subnasale).y - p(LM.glabella).y);
  const lower = Math.abs(p(LM.chin).y - p(LM.subnasale).y);
  const sum = upper + middle + lower;

  // пятые: средняя ширина глаза / межглазное расстояние
  const eyeWR = dist(p(LM.eyeOuterR), p(LM.eyeInnerR));
  const eyeWL = dist(p(LM.eyeOuterL), p(LM.eyeInnerL));
  const intercanthal = dist(p(LM.eyeInnerR), p(LM.eyeInnerL));

  // canthal tilt: внешний уголок выше внутреннего = плюс (y вниз)
  const tilt = (outer: P, inner: P) =>
    (Math.atan2(inner.y - outer.y, Math.abs(outer.x - inner.x)) * 180) / Math.PI;
  const canthalTilt =
    (tilt(p(LM.eyeOuterR), p(LM.eyeInnerR)) + tilt(p(LM.eyeOuterL), p(LM.eyeInnerL))) / 2;

  // симметрия: отражение относительно средней линии (переносица → подбородок)
  const a = p(LM.nasion), b = p(LM.chin);
  const axis = { x: b.x - a.x, y: b.y - a.y };
  const axisLen = Math.hypot(axis.x, axis.y);
  const n = { x: axis.x / axisLen, y: axis.y / axisLen };
  const coords = (q: P) => {
    const d = { x: q.x - a.x, y: q.y - a.y };
    return { along: d.x * n.x + d.y * n.y, across: d.x * n.y - d.y * n.x };
  };
  let asym = 0;
  for (const [r, l] of SYM_PAIRS) {
    const cr = coords(p(r)), cl = coords(p(l));
    asym += (Math.abs(Math.abs(cr.across) - Math.abs(cl.across)) + Math.abs(cr.along - cl.along)) / cheekW;
  }
  asym /= SYM_PAIRS.length;
  const symmetry = Math.max(0, Math.min(100, 100 - asym * 100 * 2));

  // FWHR: ширина скул / высота от межбровья до верхней губы
  const upperFaceH = Math.abs(p(LM.upperLip).y - p(LM.glabella).y);

  let gonialAngle: number | null = null;
  if (profile) {
    const pl = profile.res.faceLandmarks?.[0];
    if (pl) {
      const q = (i: number) => px(pl[i], profile.w, profile.h);
      // видимая сторона — та, чья щека дальше от кончика носа по горизонтали
      const nose = q(LM.noseTip);
      const useRight = Math.abs(q(LM.cheekR).x - nose.x) > Math.abs(q(LM.cheekL).x - nose.x);
      const gonion = q(useRight ? LM.jawR : LM.jawL);
      const ramus = q(useRight ? LM.cheekR : LM.cheekL);
      gonialAngle = angleAt(gonion, ramus, q(LM.chin));
    }
  }

  return {
    symmetry,
    thirds: { upper: upper / sum, middle: middle / sum, lower: lower / sum },
    fifths: { eyeWidthToIntercanthal: (eyeWR + eyeWL) / 2 / intercanthal },
    canthalTilt,
    widths: { forehead: foreheadW / cheekW, cheekbones: 1, jaw: jawW / cheekW },
    lengthToWidth: dist(p(LM.top), p(LM.chin)) / cheekW,
    fwhr: cheekW / upperFaceH,
    chinToJaw: chinW / jawW,
    gonialAngle,
    pose: poseFromResult(res),
    eyes: {
      r: { x: lms[LM.irisR].x, y: lms[LM.irisR].y },
      l: { x: lms[LM.irisL].x, y: lms[LM.irisL].y },
    },
  };
}

// ---------- Проверка условий съёмки ----------
export interface Conditions {
  face: boolean;
  light: { ok: boolean; hint: string };
  angle: { ok: boolean; hint: string };
  dist: { ok: boolean; hint: string };
  center: { ok: boolean; hint: string };
  neutral: { ok: boolean; hint: string };
  allOk: boolean;
}

export const LIMITS = {
  angle: 5,
  ipdMin: 0.2, // межзрачковое расстояние / ширина кадра
  ipdMax: 0.29,
  centerTol: 0.08,
  lumaMin: 75,
  lumaMax: 205,
  sideDiffMax: 28,
  smileMax: 0.35,
  jawOpenMax: 0.2,
};

const lumaCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;

/** Средняя яркость лица и разница левой/правой половины по уменьшенному кадру */
function measureLight(video: HTMLVideoElement, lms: NormalizedLandmark[]) {
  if (!lumaCanvas) return { mean: 128, diff: 0, clipped: 0 };
  const W = 96, H = Math.round((96 * video.videoHeight) / video.videoWidth) || 128;
  lumaCanvas.width = W;
  lumaCanvas.height = H;
  const ctx = lumaCanvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(video, 0, 0, W, H);
  const left = lms[LM.cheekR].x, right = lms[LM.cheekL].x;
  const x0 = Math.max(0, Math.floor(Math.min(left, right) * W));
  const x1 = Math.min(W, Math.ceil(Math.max(left, right) * W));
  const y0 = Math.max(0, Math.floor(lms[LM.top].y * H));
  const y1 = Math.min(H, Math.ceil(lms[LM.chin].y * H));
  if (x1 - x0 < 4 || y1 - y0 < 4) return { mean: 128, diff: 0, clipped: 0 };
  const data = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  const mid = (x1 - x0) / 2;
  let sL = 0, nL = 0, sR = 0, nR = 0, clipped = 0;
  for (let i = 0, k = 0; i < data.length; i += 4, k++) {
    const yv = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (yv > 245) clipped++;
    if (k % (x1 - x0) < mid) { sL += yv; nL++; } else { sR += yv; nR++; }
  }
  const mL = sL / Math.max(1, nL), mR = sR / Math.max(1, nR);
  return { mean: (mL + mR) / 2, diff: Math.abs(mL - mR), clipped: clipped / Math.max(1, nL + nR) };
}

export function checkConditions(res: FaceLandmarkerResult, video: HTMLVideoElement): Conditions {
  const lms = res.faceLandmarks?.[0];
  const off = (hint: string) => ({ ok: false, hint });
  if (!lms) {
    const none = off("ЛИЦО НЕ НАЙДЕНО");
    return { face: false, light: none, angle: none, dist: none, center: none, neutral: none, allOk: false };
  }
  const pose = poseFromResult(res);
  const L = LIMITS;

  const angleOk = Math.abs(pose.yaw) < L.angle && Math.abs(pose.pitch) < L.angle && Math.abs(pose.roll) < L.angle;
  let angleHint = "OK";
  if (!angleOk) {
    if (Math.abs(pose.yaw) >= L.angle) angleHint = "ПОВЕРНИ ГОЛОВУ ПРЯМО";
    else if (Math.abs(pose.pitch) >= L.angle) angleHint = "ДЕРЖИ ГОЛОВУ РОВНО, КАМЕРА НА УРОВНЕ ГЛАЗ";
    else angleHint = "НЕ НАКЛОНЯЙ ГОЛОВУ";
  }

  const w = video.videoWidth, h = video.videoHeight;
  const ipd = Math.hypot((lms[LM.irisR].x - lms[LM.irisL].x) * w, (lms[LM.irisR].y - lms[LM.irisL].y) * h) / w;
  const distOk = ipd >= L.ipdMin && ipd <= L.ipdMax;

  const nose = lms[LM.noseTip];
  const centerOk = Math.abs(nose.x - 0.5) < L.centerTol && Math.abs(nose.y - 0.47) < L.centerTol * 1.4;

  const bs = res.faceBlendshapes?.[0]?.categories ?? [];
  const get = (name: string) => bs.find((c) => c.categoryName === name)?.score ?? 0;
  const smile = (get("mouthSmileLeft") + get("mouthSmileRight")) / 2;
  const jawOpen = get("jawOpen");
  const neutralOk = smile < L.smileMax && jawOpen < L.jawOpenMax;

  const light = measureLight(video, lms);
  let lightHint = "OK";
  let lightOk = true;
  if (light.mean < L.lumaMin) { lightOk = false; lightHint = "МАЛО СВЕТА"; }
  else if (light.mean > L.lumaMax || light.clipped > 0.06) { lightOk = false; lightHint = "ПЕРЕСВЕТ"; }
  else if (light.diff > L.sideDiffMax) { lightOk = false; lightHint = "СВЕТ СБОКУ — ВСТАНЬ ЛИЦОМ К ОКНУ"; }

  const result = {
    face: true,
    light: { ok: lightOk, hint: lightHint },
    angle: { ok: angleOk, hint: angleHint },
    dist: { ok: distOk, hint: distOk ? "OK" : ipd < L.ipdMin ? "БЛИЖЕ" : "ДАЛЬШЕ" },
    center: { ok: centerOk, hint: centerOk ? "OK" : "ЛИЦО В ЦЕНТР" },
    neutral: { ok: neutralOk, hint: neutralOk ? "OK" : jawOpen >= L.jawOpenMax ? "ЗАКРОЙ РОТ" : "БЕЗ УЛЫБКИ" },
    allOk: false,
  };
  result.allOk = lightOk && angleOk && distOk && centerOk && neutralOk;
  return result;
}
