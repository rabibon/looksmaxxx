import { AiError } from "./api";

export async function aiTask<T = any>(task: string, body: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ task, ...body }),
    });
  } catch {
    throw new AiError("OFFLINE", "Нет соединения", 0);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw new AiError(json?.error ?? "AI_ERROR", json?.message ?? `Ошибка ${res.status}`, res.status);
  return (json.result ?? json) as T;
}

/** Стриминг ответа чата; onChunk получает накопленный текст */
export async function aiChat(
  messages: { role: "user" | "ai"; text: string }[],
  context: unknown,
  onChunk: (text: string) => void,
) {
  const res = await fetch("/api/ai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ task: "chat", messages, context }),
  }).catch(() => null);
  if (!res) throw new AiError("OFFLINE", "Нет соединения", 0);
  if (!res.ok || !res.body) {
    const j = await res.json().catch(() => null);
    throw new AiError(j?.error ?? "AI_ERROR", j?.message ?? `Ошибка ${res.status}`, res.status);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    text += dec.decode(value, { stream: true });
    onChunk(text);
  }
  return text;
}

export const blobToBase64 = (b: Blob) =>
  new Promise<string>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.readAsDataURL(b);
  });

export function errText(e: unknown) {
  const err = e as AiError;
  if (err?.code === "RATE_LIMIT") return "ИИ ПЕРЕГРУЖЕН — ПОПРОБУЙ ЧЕРЕЗ МИНУТУ";
  if (err?.code === "OFFLINE") return "НЕТ СЕТИ";
  return err?.message ? `ОШИБКА: ${err.message}` : "ОШИБКА";
}
