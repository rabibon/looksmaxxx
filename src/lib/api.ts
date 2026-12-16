import type { AnalysisResult, AnalyzeRequest } from "./types";

export class AiError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(message);
  }
}

export async function analyzeFace(req: AnalyzeRequest, signal?: AbortSignal): Promise<AnalysisResult> {
  let res: Response;
  try {
    res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
      signal,
    });
  } catch {
    throw new AiError("OFFLINE", "Нет соединения", 0);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.result) {
    throw new AiError(json?.error ?? "AI_ERROR", json?.message ?? `Ошибка ${res.status}`, res.status);
  }
  return json.result as AnalysisResult;
}
