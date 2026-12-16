// Общие типы клиента и API

export type CategoryId =
  | "jawline"
  | "cheekbones"
  | "eyes"
  | "eyebrows"
  | "nose"
  | "lips"
  | "skin"
  | "symmetry"
  | "harmony"
  | "hair";

export interface FaceMetrics {
  symmetry: number; // %, 100 = идеально симметрично
  thirds: { upper: number; middle: number; lower: number }; // доли, сумма = 1
  fifths: { eyeWidthToIntercanthal: number }; // ширина глаза / межглазное расстояние (идеал ≈ 1)
  canthalTilt: number; // °, плюс = внешние уголки выше
  widths: { forehead: number; cheekbones: number; jaw: number }; // относительно скул = 1
  lengthToWidth: number; // длина лица / ширина скул
  fwhr: number; // ширина скул / высота верхней части лица
  chinToJaw: number; // ширина подбородка / ширина челюсти
  gonialAngle: number | null; // ° по профилю, если есть кадр
  pose: { yaw: number; pitch: number; roll: number };
  eyes?: { r: { x: number; y: number }; l: { x: number; y: number } }; // нормализованные центры зрачков
}

export interface TimelineStep {
  score: number;
  timeframe: string;
  weeks: number;
  drivers: string[];
}

export interface CategoryResult {
  id: CategoryId;
  score: number;
  potential: number;
  verdict: string;
  observations: string[];
  changeable: boolean;
  howToImprove: string[];
}

export interface AnalysisResult {
  overall: number;
  potential: number;
  potentialTimeline: TimelineStep[];
  potentialSummary: string;
  confidence: "low" | "medium" | "high";
  photoIssues: string[];
  categories: CategoryResult[];
  topStrengths: string[];
  topWeaknesses: string[];
  quickWins: string[];
}

export interface DailyFlags {
  outOfWindow: boolean;
}

export interface AnalyzeRequest {
  mode: "full" | "daily";
  front: string; // base64 JPEG без префикса data:
  profile?: string;
  metrics: FaceMetrics;
}

export interface ScanRecord {
  id: string;
  createdAt: number;
  mode: "full" | "daily";
  front: Blob;
  profile?: Blob;
  metrics: FaceMetrics;
  result: AnalysisResult;
  source: "ai" | "local"; // local = фолбэк по метрикам без ИИ
  outOfWindow?: boolean; // снято вне рекомендованного окна
}

export const CATEGORY_LABELS: Record<CategoryId, string> = {
  jawline: "ЧЕЛЮСТЬ",
  cheekbones: "СКУЛЫ",
  eyes: "ГЛАЗА",
  eyebrows: "БРОВИ",
  nose: "НОС",
  lips: "ГУБЫ",
  skin: "КОЖА",
  symmetry: "СИММЕТРИЯ",
  harmony: "ГАРМОНИЯ",
  hair: "ВОЛОСЫ",
};
