import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Button, Card, Mono, SectionTitle } from "../components/ui";
import { getScans, getSettings, saveScan, setSettings } from "../lib/db";
import { ACHIEVEMENTS, RANKS, computeStreak, getState, rankOf, setState } from "../lib/store";
import { shareFile } from "../lib/timelapse";
import type { ScanRecord } from "../lib/types";
import { toast } from "./Analyzing";

const BACKUP_VERSION = 1;

export function Profile({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState(getState());
  const [wake, setWake] = useState(getSettings().wakeTime);
  const [scans, setScans] = useState<ScanRecord[]>([]);
  const [busy, setBusy] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    getScans().then(setScans);
  }, []);
  const rank = rankOf(st.xp);
  const streak = computeStreak(scans);

  const exportZip = async () => {
    setBusy("export");
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const meta = scans.map((s) => {
        zip.file(`photos/${s.id}-front.jpg`, s.front);
        if (s.profile) zip.file(`photos/${s.id}-profile.jpg`, s.profile);
        const { front, profile, ...rest } = s;
        return { ...rest, hasProfile: !!profile };
      });
      zip.file("data.json", JSON.stringify({ version: BACKUP_VERSION, exportedAt: Date.now(), settings: getSettings(), state: getState(), scans: meta }));
      const blob = await zip.generateAsync({ type: "blob" });
      await shareFile(blob, `looksmax-backup-${new Date().toISOString().slice(0, 10)}.zip`);
      setState({ lastBackupReminder: Date.now() });
    } catch (e) {
      toast(`ОШИБКА ЭКСПОРТА: ${(e as Error).message}`);
    } finally {
      setBusy("");
    }
  };

  const importZip = async (f?: File | null) => {
    if (!f) return;
    setBusy("import");
    try {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(f);
      const data = JSON.parse(await zip.file("data.json")!.async("string"));
      if (data.version !== BACKUP_VERSION) throw new Error("Неподдерживаемая версия бэкапа");
      for (const s of data.scans) {
        const front = await zip.file(`photos/${s.id}-front.jpg`)!.async("blob");
        const profile = s.hasProfile ? await zip.file(`photos/${s.id}-profile.jpg`)?.async("blob") : undefined;
        const { hasProfile, ...rest } = s;
        await saveScan({ ...rest, front: new Blob([front], { type: "image/jpeg" }), profile: profile ? new Blob([profile], { type: "image/jpeg" }) : undefined });
      }
      setState(data.state);
      setSettings(data.settings);
      setSt(getState());
      setScans(await getScans());
      toast(`ВОССТАНОВЛЕНО: ${data.scans.length} СКАНОВ`);
    } catch (e) {
      toast(`ОШИБКА ИМПОРТА: ${(e as Error).message}`);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="absolute inset-0 overflow-y-auto bg-ink">
      <div className="px-5 pb-16">
        <header className="safe-top flex justify-between items-center pt-2">
          <button onClick={onBack} className="mono text-[12px] text-bone py-2">← НАЗАД</button>
          <Mono>ПРОФИЛЬ</Mono>
        </header>

        <Card className="mt-6 p-5">
          <Mono>РАНГ</Mono>
          <div className="display text-[60px] text-blood leading-none">{rank.name}</div>
          <div className="flex justify-between mt-3">
            <Mono className="text-bone">{st.xp} XP</Mono>
            <Mono>{rank.next ? `ДО ${rank.next}: ${rank.toNext} XP` : "МАКСИМУМ"}</Mono>
          </div>
          <div className="h-[3px] bg-graphite-2 mt-2">
            <motion.div className="h-full bg-blood" initial={{ width: 0 }} animate={{ width: `${rank.progress * 100}%` }} transition={{ duration: 0.6 }} />
          </div>
          <div className="flex justify-between mt-3">
            {RANKS.map((r, i) => (
              <span key={r.name} className={`mono text-[8px] ${i <= rank.index ? "text-bone" : "text-steel/50"}`}>{r.name}</span>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1 mt-4">
            <Stat k="СТРИК" v={streak.current} />
            <Stat k="ЛУЧШИЙ" v={streak.best} />
            <Stat k="СКАНОВ" v={scans.length} />
          </div>
          <p className="mono text-[9px] text-steel mt-3 leading-relaxed">
            XP: ФОТО ДНЯ +20 · ПОЛНЫЙ СКАН +50 · ПУНКТ ПЛАНА +5 · ИТОГ МЕСЯЦА +200
          </p>
        </Card>

        <SectionTitle right={<Mono>{Object.keys(st.achievements).length}/{ACHIEVEMENTS.length}</Mono>}>АЧИВКИ</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {ACHIEVEMENTS.map((a) => {
            const got = st.achievements[a.id];
            return (
              <div key={a.id} className={`border p-3 ${got ? "border-blood" : "border-line opacity-50"}`}>
                <div className={`w-7 h-7 border mb-2 flex items-center justify-center ${got ? "border-blood bg-blood/20" : "border-steel"}`}>
                  <span className={`mono text-[10px] ${got ? "text-blood" : "text-steel"}`}>{got ? "✓" : "?"}</span>
                </div>
                <div className="display text-[15px] leading-tight">{a.title}</div>
                <div className="text-[11px] text-steel mt-1">{a.text}</div>
              </div>
            );
          })}
        </div>

        <SectionTitle>НАСТРОЙКИ</SectionTitle>
        <Card className="p-4">
          <Mono>ВРЕМЯ ПОДЪЁМА</Mono>
          <input
            type="time"
            value={wake}
            onChange={(e) => {
              setWake(e.target.value);
              setSettings({ wakeTime: e.target.value });
            }}
            className="display block w-full bg-transparent text-[40px] mt-1 outline-none"
          />
          <p className="text-[12px] text-steel">Окно для фото дня — через 1–2 часа после подъёма.</p>
        </Card>

        <SectionTitle>БЭКАП</SectionTitle>
        <Card className="p-4 border-blood/60">
          <Mono className="text-blood">ДАННЫЕ ХРАНЯТСЯ ТОЛЬКО НА ТЕЛЕФОНЕ</Mono>
          <p className="text-[12px] text-steel mt-1">Очистка данных Safari удалит всю историю. Делай бэкап раз в пару недель.</p>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <Button onClick={exportZip} disabled={!!busy} className="!text-[17px] !py-3">{busy === "export" ? "…" : "ЭКСПОРТ"}</Button>
            <Button variant="ghost" onClick={() => fileRef.current?.click()} disabled={!!busy} className="!text-[17px] !py-3">
              {busy === "import" ? "…" : "ИМПОРТ"}
            </Button>
          </div>
          <input ref={fileRef} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => importZip(e.target.files?.[0])} />
        </Card>

        <p className="mono text-[10px] text-steel mt-8 leading-relaxed">
          ОЦЕНКА РАЗВЛЕКАТЕЛЬНАЯ, НЕ НАУЧНАЯ. ФОТО ОТПРАВЛЯЮТСЯ В GOOGLE GEMINI ТОЛЬКО ДЛЯ АНАЛИЗА.
        </p>
      </div>
    </div>
  );
}

function Stat({ k, v }: { k: string; v: number }) {
  return (
    <div className="border border-line p-2">
      <div className="mono text-[9px] text-steel">{k}</div>
      <div className="display text-[26px]">{v}</div>
    </div>
  );
}
