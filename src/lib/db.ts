import { openDB, type DBSchema } from "idb";
import type { ScanRecord } from "./types";

interface LooksmaxDB extends DBSchema {
  scans: { key: string; value: ScanRecord; indexes: { byDate: number } };
}

const dbPromise = openDB<LooksmaxDB>("looksmax", 1, {
  upgrade(db) {
    const store = db.createObjectStore("scans", { keyPath: "id" });
    store.createIndex("byDate", "createdAt");
  },
});

export async function saveScan(scan: ScanRecord) {
  await (await dbPromise).put("scans", scan);
}

export async function getScans(): Promise<ScanRecord[]> {
  const all = await (await dbPromise).getAllFromIndex("scans", "byDate");
  return all.reverse(); // новые сверху
}

export async function getScan(id: string) {
  return (await dbPromise).get("scans", id);
}

export async function deleteScan(id: string) {
  await (await dbPromise).delete("scans", id);
}

// Просим браузер не удалять данные при нехватке места
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* не поддерживается */
  }
}

// ---------- Настройки ----------
export interface Settings {
  onboarded: boolean;
  wakeTime: string; // "07:30"
}

const SETTINGS_KEY = "looksmax.settings";

export function getSettings(): Settings {
  try {
    return { onboarded: false, wakeTime: "08:00", ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") };
  } catch {
    return { onboarded: false, wakeTime: "08:00" };
  }
}

export function setSettings(patch: Partial<Settings>) {
  const next = { ...getSettings(), ...patch };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    /* приватный режим */
  }
  return next;
}
