import type { ScanPage } from "../types";

export function reorderPages(pages: ScanPage[], fromId: string, toId: string): ScanPage[] {
  const from = pages.findIndex((page) => page.id === fromId);
  const to = pages.findIndex((page) => page.id === toId);
  if (from < 0 || to < 0 || from === to) return pages;
  const next = [...pages];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function rotatePage(page: ScanPage, degrees: number): ScanPage {
  return { ...page, rotation: ((page.rotation + degrees) % 360 + 360) % 360 };
}

export function revokePageUrls(page: ScanPage): void {
  URL.revokeObjectURL(page.original);
  if (page.processed) URL.revokeObjectURL(page.processed);
}
