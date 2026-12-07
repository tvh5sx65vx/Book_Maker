import type { PageCorners } from "../types";

export function areCornersStable(previous: PageCorners | null, next: PageCorners, tolerance = 0.035): boolean {
  if (!previous) return false;
  return (Object.keys(next) as (keyof PageCorners)[]).every((corner) =>
    Math.hypot(next[corner].x - previous[corner].x, next[corner].y - previous[corner].y) <= tolerance,
  );
}
