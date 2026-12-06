export type ScanMode = "original" | "blackwhite" | "grayscale" | "color";
export type PageStatus = "processing" | "ready" | "error";
export type ScanPage = {
  id: string;
  original: string;
  processed?: string;
  mode: ScanMode;
  status: PageStatus;
  progress: number;
  rotation: number;
  crop: { top: number; right: number; bottom: number; left: number };
  intensity: number;
  error?: string;
};
