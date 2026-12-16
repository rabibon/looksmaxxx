import type { ScanRecord } from "./types";

// Локальное состояние: XP, ачивки, кеш AI-разделов, чек-лист дня

const KEY = "looksmax.state";

export interface AppState {
  xp: number;
  achievements: Record<string, number>; // id → время получения
  freezesUsed: string[]; // даты (YYYY-MM-DD), на которые потрачена заморозка
  checklist: { date: string; done: number[] };
  faceshape?: any;
  hair?: { params: Record<string, string>; result: any; favorites: string[] };
  angle?: any;
  advice?: { result: any; scanId: string };
  chat?: { role: "user" | "ai"; text: string }[];
  reports?: { id: string; createdAt: number; days: number; result: any }[];
  tryonDay?: { date: string; count: number; blockedUntil?: number };
  lastBackupReminder?: number;
}

export function getState(): AppState {
  try {
    return { xp: 0, achievements: {}, freezesUsed: [], checklist: { date: "", done: [] }, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { xp: 0, achievements: {}, freezesUsed: [], checklist: { date: "", done: [] } };
  }
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const cur = getState();
  const next = { ...cur, ...(typeof patch === "function" ? patch(cur) : patch) };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* переполнение / приватный режим */
  }
  window.dispatchEvent(new Event("lm-state"));
  return next;
}

// ---------- даты ----------
export const dayKey = (t: number | Date = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const addDays = (key: string, n: number) => {
  const [y, m, d] = key.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d + n));
};

// ---------- стрик ----------
export interface Streak {
  current: number;
  best: number;
  todayDone: boolean;
  freezeAvailable: boolean;
  days: Set<string>;
  frozen: Set<string>;
}

/** Стрик по дням с фото. Пропуск одного дня закрывается заморозкой (1 раз в 7 дней). */
export function computeStreak(scans: ScanRecord[]): Streak {
  const days = new Set(scans.map((s) => dayKey(s.createdAt)));
  const st = getState();
  const frozen = new Set(st.freezesUsed);
  const today = dayKey();
  const todayDone = days.has(today);

  // автоматически тратим заморозку на вчерашний пропуск, если позавчера было фото
  const yesterday = addDays(today, -1);
  if (!days.has(yesterday) && !frozen.has(yesterday) && days.has(addDays(today, -2))) {
    const lastFreeze = [...frozen].sort().pop();
    if (!lastFreeze || lastFreeze <= addDays(today, -7)) {
      frozen.add(yesterday);
      setState({ freezesUsed: [...frozen] });
    }
  }

  const active = (k: string) => days.has(k) || frozen.has(k);
  let cur = 0;
  let k = todayDone ? today : yesterday;
  while (active(k)) {
    if (days.has(k)) cur++;
    k = addDays(k, -1);
  }

  // лучший стрик
  let best = 0;
  const sorted = [...days].sort();
  if (sorted.length) {
    let run = 0;
    let d = sorted[0];
    const last = sorted[sorted.length - 1];
    while (d <= last) {
      if (days.has(d)) run++;
      else if (!frozen.has(d)) run = 0;
      best = Math.max(best, run);
      d = addDays(d, 1);
    }
  }
  const lastFreeze = [...frozen].sort().pop();
  return {
    current: cur,
    best: Math.max(best, cur),
    todayDone,
    freezeAvailable: !lastFreeze || lastFreeze <= addDays(today, -7),
    days,
    frozen,
  };
}

// ---------- окно съёмки ----------
export function photoWindow(wake: string) {
  const [h, m] = wake.split(":").map(Number);
  const start = new Date();
  start.setHours(h + 1, m, 0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const now = Date.now();
  const fmt = (d: Date) => d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  return { start, end, inWindow: now >= start.getTime() && now <= end.getTime(), label: `${fmt(start)}–${fmt(end)}` };
}

// ---------- скользящее среднее ----------
export function weightOf(s: ScanRecord) {
  return s.result.confidence === "low" || s.outOfWindow ? 0.5 : 1;
}

/** Взвешенное среднее за 7 дней, заканчивая днём `at` */
export function rollingAvg(scans: ScanRecord[], at = Date.now(), field?: string) {
  const from = at - 7 * 864e5;
  let sw = 0, sv = 0;
  for (const s of scans) {
    if (s.createdAt > at || s.createdAt <= from) continue;
    const v = field ? s.result.categories.find((c) => c.id === field)?.score : s.result.overall;
    if (v == null) continue;
    const w = weightOf(s);
    sw += w;
    sv += v * w;
  }
  return sw ? Math.round((sv / sw) * 10) / 10 : null;
}

// ---------- XP, ранги, ачивки ----------
export const RANKS = [
  { name: "RECRUIT", xp: 0 },
  { name: "INITIATE", xp: 200 },
  { name: "CONTENDER", xp: 600 },
  { name: "SHARP", xp: 1400 },
  { name: "ELITE", xp: 3000 },
  { name: "APEX", xp: 6000 },
];

export function rankOf(xp: number) {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++;
  const next = RANKS[i + 1];
  return { index: i, name: RANKS[i].name, next: next?.name, progress: next ? (xp - RANKS[i].xp) / (next.xp - RANKS[i].xp) : 1, toNext: next ? next.xp - xp : 0 };
}

export const ACHIEVEMENTS: { id: string; title: string; text: string }[] = [
  { id: "first_scan", title: "ПЕРВЫЙ СКАН", text: "Сделай первый полный скан" },
  { id: "streak7", title: "7 ДНЕЙ ОГНЯ", text: "Стрик 7 дней" },
  { id: "streak30", title: "30 ДНЕЙ ОГНЯ", text: "Стрик 30 дней" },
  { id: "streak100", title: "100 ДНЕЙ ОГНЯ", text: "Стрик 100 дней" },
  { id: "skin05", title: "+0.5 К КОЖЕ", text: "Средний балл кожи вырос на 0.5" },
  { id: "avg05", title: "+0.5 К СРЕДНЕМУ", text: "Среднее за 7 дней выросло на 0.5" },
  { id: "stage1", title: "ПЕРВЫЙ ЭТАП ПОТЕНЦИАЛА", text: "Достигнут первый этап прогноза" },
  { id: "perfect10", title: "ИДЕАЛЬНЫЕ УСЛОВИЯ ×10", text: "10 фото в окне съёмки" },
  { id: "month", title: "ПЕРВЫЙ ИТОГ МЕСЯЦА", text: "Получи отчёт за месяц" },
  { id: "hair", title: "ВЫБРАЛ ПРИЧЁСКУ", text: "Добавь причёску в избранное" },
  { id: "angle", title: "ЛУЧШИЙ РАКУРС НАЙДЕН", text: "Пройди поиск ракурса" },
];

/** Начисляет XP; возвращает новый ранг, если он повысился */
export function addXp(amount: number): string | null {
  const before = rankOf(getState().xp).index;
  const s = setState((st) => ({ xp: st.xp + amount }));
  const after = rankOf(s.xp);
  return after.index > before ? after.name : null;
}

export function unlock(id: string): boolean {
  if (getState().achievements[id]) return false;
  setState((st) => ({ achievements: { ...st.achievements, [id]: Date.now() } }));
  return true;
}

/** Проверка ачивок по истории сканов */
export function checkAchievements(scans: ScanRecord[]): string[] {
  const got: string[] = [];
  const t = (id: string, cond: boolean) => cond && unlock(id) && got.push(id);
  const full = scans.filter((s) => s.mode === "full");
  t("first_scan", full.length > 0);
  const st = computeStreak(scans);
  t("streak7", st.current >= 7);
  t("streak30", st.current >= 30);
  t("streak100", st.current >= 100);
  t("perfect10", scans.filter((s) => !s.outOfWindow && s.result.confidence !== "low").length >= 10);
  if (scans.length >= 2) {
    const oldest = scans[scans.length - 1].createdAt;
    const base = rollingAvg(scans, oldest + 7 * 864e5);
    const now = rollingAvg(scans);
    if (base != null && now != null) t("avg05", now - base >= 0.5);
    const sb = rollingAvg(scans, oldest + 7 * 864e5, "skin");
    const sn = rollingAvg(scans, Date.now(), "skin");
    if (sb != null && sn != null) t("skin05", sn - sb >= 0.5);
  }
  const lastFull = full[full.length - 1];
  const firstStep = lastFull?.result.potentialTimeline?.[0]?.score;
  const avg = rollingAvg(scans);
  if (firstStep && avg != null) t("stage1", avg >= firstStep);
  return got;
}
