import type { PageCorners, Point } from "../types";

export const DEFAULT_CORNERS: PageCorners = {
  topLeft: { x: 0.06, y: 0.06 },
  topRight: { x: 0.94, y: 0.06 },
  bottomRight: { x: 0.94, y: 0.94 },
  bottomLeft: { x: 0.06, y: 0.94 },
};

export const CROP_RATIOS: Record<string, number | null> = {
  Free: null,
  Original: 0,
  A4: 210 / 297,
  Letter: 8.5 / 11,
  Square: 1,
  "4:3": 4 / 3,
};

const orderedNames = ["topLeft", "topRight", "bottomRight", "bottomLeft"] as const;

export function cornersForRatio(ratioName: string, imageAspect: number): PageCorners {
  const targetRatio = CROP_RATIOS[ratioName];
  if (targetRatio === null || targetRatio === undefined) return DEFAULT_CORNERS;
  const ratio = targetRatio === 0 ? imageAspect : targetRatio;
  const maxFraction = 0.88;
  const width = ratio >= imageAspect ? maxFraction : maxFraction * ratio / imageAspect;
  const height = ratio >= imageAspect ? maxFraction * imageAspect / ratio : maxFraction;
  const left = (1 - width) / 2;
  const top = (1 - height) / 2;
  return {
    topLeft: { x: left, y: top },
    topRight: { x: left + width, y: top },
    bottomRight: { x: left + width, y: top + height },
    bottomLeft: { x: left, y: top + height },
  };
}

export function moveCorner(
  corners: PageCorners,
  name: keyof PageCorners,
  point: Point,
  minimumEdge = 0.06,
): PageCorners {
  const next = { ...corners, [name]: { x: clamp(point.x), y: clamp(point.y) } };
  if (!isValidQuadrilateral(next, minimumEdge)) return corners;
  return next;
}

export function isValidQuadrilateral(corners: PageCorners, minimumEdge = 0.02): boolean {
  const points = orderedNames.map((name) => corners[name]);
  for (let index = 0; index < points.length; index++) {
    const start = points[index];
    const end = points[(index + 1) % points.length];
    if (Math.hypot(end.x - start.x, end.y - start.y) < minimumEdge) return false;
  }
  let sign = 0;
  for (let index = 0; index < points.length; index++) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    const c = points[(index + 2) % points.length];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 0.0001) return false;
    if (sign !== 0 && Math.sign(cross) !== sign) return false;
    sign = Math.sign(cross);
  }
  return true;
}

export function quadrilateralOutputSize(corners: PageCorners, width: number, height: number) {
  const tl = pixel(corners.topLeft, width, height);
  const tr = pixel(corners.topRight, width, height);
  const br = pixel(corners.bottomRight, width, height);
  const bl = pixel(corners.bottomLeft, width, height);
  return {
    width: Math.max(distance(tl, tr), distance(bl, br)),
    height: Math.max(distance(tl, bl), distance(tr, br)),
  };
}

function pixel(point: Point, width: number, height: number): Point {
  return { x: point.x * width, y: point.y * height };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}
