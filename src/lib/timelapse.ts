import type { ScanRecord } from "./types";
import { rollingAvg } from "./store";

const W = 720, H = 1280;
const EYE_L = { x: W * 0.38, y: H * 0.42 }; // правый глаз человека — слева на фото
const EYE_R = { x: W * 0.62, y: H * 0.42 };

function loadImg(b: Blob) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = URL.createObjectURL(b);
  });
}

function pickMime() {
  for (const m of ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"]) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return m;
  }
  return "";
}

/** Таймлапс 9:16: кадры выравниваются по зрачкам, поверх — день и среднее. */
export async function makeTimelapse(
  scansAsc: ScanRecord[],
  onProgress?: (p: number) => void,
): Promise<{ blob: Blob; ext: string }> {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const mime = pickMime();
  if (!mime) throw new Error("Запись видео не поддерживается в этом браузере");
  const stream = c.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));

  const frameMs = Math.max(120, Math.min(400, 6000 / scansAsc.length));
  const first = scansAsc[0];
  const firstAvg = rollingAvg(scansAsc, first.createdAt) ?? first.result.overall;
  let lastAvg = firstAvg;

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  rec.start();

  for (let i = 0; i < scansAsc.length; i++) {
    const s = scansAsc[i];
    const img = await loadImg(s.front);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    const e = s.metrics.eyes;
    if (e) {
      // подобие: переводим зрачки фото в целевые точки
      const a = { x: e.r.x * img.naturalWidth, y: e.r.y * img.naturalHeight };
      const b = { x: e.l.x * img.naturalWidth, y: e.l.y * img.naturalHeight };
      const [p1, p2] = a.x < b.x ? [a, b] : [b, a];
      const srcAng = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const k = (EYE_R.x - EYE_L.x) / Math.hypot(p2.x - p1.x, p2.y - p1.y);
      ctx.translate(EYE_L.x, EYE_L.y);
      ctx.rotate(-srcAng);
      ctx.scale(k, k);
      ctx.translate(-p1.x, -p1.y);
    } else {
      const k = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      ctx.translate((W - img.naturalWidth * k) / 2, (H - img.naturalHeight * k) / 2);
      ctx.scale(k, k);
    }
    ctx.filter = "grayscale(1) contrast(1.3)";
    ctx.drawImage(img, 0, 0);
    ctx.filter = "none";
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    URL.revokeObjectURL(img.src);

    lastAvg = rollingAvg(scansAsc, s.createdAt) ?? s.result.overall;
    const day = Math.round((s.createdAt - first.createdAt) / 864e5) + 1;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, H - 170, W, 170);
    ctx.fillStyle = "#EDEDE6";
    ctx.font = "500 26px 'JetBrains Mono', monospace";
    ctx.fillText(`DAY ${String(day).padStart(3, "0")}`, 40, H - 110);
    ctx.fillText(new Date(s.createdAt).toLocaleDateString("ru-RU"), 40, H - 70);
    ctx.textAlign = "right";
    ctx.fillStyle = "#E10600";
    ctx.font = "700 96px Oswald, Impact, sans-serif";
    ctx.fillText(lastAvg.toFixed(1), W - 40, H - 52);
    ctx.textAlign = "left";
    ctx.fillStyle = "#EDEDE6";
    ctx.font = "700 34px Oswald, Impact, sans-serif";
    ctx.fillText("LOOKSMAX", 40, 80);
    onProgress?.((i + 1) / (scansAsc.length + 1));
    await sleep(frameMs);
  }

  // финальная карточка
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#6B6B6B";
  ctx.font = "500 30px 'JetBrains Mono', monospace";
  ctx.fillText(`${scansAsc.length} ДНЕЙ`, W / 2, H * 0.32);
  ctx.fillStyle = "#EDEDE6";
  ctx.font = "700 120px Oswald, Impact, sans-serif";
  ctx.fillText(`${firstAvg.toFixed(1)} → ${lastAvg.toFixed(1)}`, W / 2, H * 0.46);
  const diff = lastAvg - firstAvg;
  ctx.fillStyle = "#E10600";
  ctx.font = "700 180px Oswald, Impact, sans-serif";
  ctx.fillText(`${diff >= 0 ? "+" : ""}${diff.toFixed(1)}`, W / 2, H * 0.62);
  ctx.fillStyle = "#EDEDE6";
  ctx.font = "700 40px Oswald, Impact, sans-serif";
  ctx.fillText("LOOKSMAX", W / 2, H * 0.9);
  ctx.textAlign = "left";
  await sleep(1800);
  onProgress?.(1);
  rec.stop();
  await done;
  const type = mime.split(";")[0];
  return { blob: new Blob(chunks, { type }), ext: type.includes("mp4") ? "mp4" : "webm" };
}

/** Карточка для сторис 9:16 (PNG) */
export async function makeStoryCard(scan: ScanRecord, extra: { streak?: number; shape?: string }) {
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1920;
  const ctx = c.getContext("2d")!;
  const img = await loadImg(scan.front);
  const k = Math.max(1080 / img.naturalWidth, 1300 / img.naturalHeight);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.filter = "grayscale(1) contrast(1.35)";
  ctx.drawImage(img, (1080 - img.naturalWidth * k) / 2, 0, img.naturalWidth * k, img.naturalHeight * k);
  ctx.filter = "none";
  const g = ctx.createLinearGradient(0, 900, 0, 1400);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "#000");
  ctx.fillStyle = g;
  ctx.fillRect(0, 900, 1080, 1020);
  const r = scan.result;
  ctx.fillStyle = "#E10600";
  ctx.font = "700 340px Oswald, Impact, sans-serif";
  ctx.fillText(r.overall.toFixed(1), 70, 1500);
  ctx.fillStyle = "#6B6B6B";
  ctx.font = "500 44px 'JetBrains Mono', monospace";
  ctx.fillText("/10", 640, 1500);
  ctx.fillStyle = "#EDEDE6";
  ctx.font = "700 72px Oswald, Impact, sans-serif";
  ctx.fillText(`→ ${r.potential.toFixed(1)}`, 760, 1380);
  ctx.font = "500 30px 'JetBrains Mono', monospace";
  const cells = [
    ["SYM", `${scan.metrics.symmetry.toFixed(1)}%`],
    ["CANTHAL", `${scan.metrics.canthalTilt.toFixed(1)}°`],
    ["FWHR", scan.metrics.fwhr.toFixed(2)],
    ["SHAPE", (extra.shape ?? "—").toUpperCase()],
    ["STREAK", String(extra.streak ?? 0)],
    ["CONF", r.confidence.toUpperCase()],
  ];
  cells.forEach(([a, b], i) => {
    const x = 70 + (i % 3) * 330, y = 1610 + Math.floor(i / 3) * 110;
    ctx.fillStyle = "#6B6B6B";
    ctx.fillText(a, x, y);
    ctx.fillStyle = "#EDEDE6";
    ctx.fillText(b, x, y + 44);
  });
  ctx.font = "700 44px Oswald, Impact, sans-serif";
  ctx.fillStyle = "#EDEDE6";
  ctx.fillText("LOOKSMAX", 70, 110);
  URL.revokeObjectURL(img.src);
  return new Promise<Blob>((res) => c.toBlob((b) => res(b!), "image/png"));
}

export async function shareFile(blob: Blob, name: string) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch {
      /* отменено */
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
