export type ProcessingMode = "original" | "blackwhite" | "grayscale" | "color";

export type Point = {
  x: number;
  y: number;
};

export type PageCorners = {
  topLeft: Point;
  topRight: Point;
  bottomRight: Point;
  bottomLeft: Point;
};

export type ScanPage = {
  id: string;
  scanId: string;
  position: number;
  originalUri: string;
  processedUri: string | null;
  mode: ProcessingMode;
  intensity: number;
  rotation: number;
  corners: PageCorners;
};

export type ScanSummary = {
  id: string;
  title: string;
  author: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  pageCount: number;
  coverUri: string | null;
  pdfUri: string | null;
};

export type RootStackParamList = {
  Home: undefined;
  ScanSetup: { scanId: string };
  Camera: { scanId: string };
  PagePreview: { scanId: string; imageUri: string };
  Crop: { scanId: string; imageUri: string; pageId?: string; queueUris?: string[]; initialCorners?: PageCorners };
  Review: { scanId: string };
  Pdf: { scanId: string };
};
