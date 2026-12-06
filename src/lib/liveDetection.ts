import type { PageCorners, Point } from "../types";

type FrameOrientation = "portrait" | "portrait-upside-down" | "landscape-left" | "landscape-right";

export function orientFrameCorners(corners: PageCorners, orientation: FrameOrientation): PageCorners {
  "worklet";
  const orient = (point: Point): Point => {
    "worklet";
    switch (orientation) {
      case "landscape-left":
        return { x: 1 - point.y, y: point.x };
      case "landscape-right":
        return { x: point.y, y: 1 - point.x };
      case "portrait-upside-down":
        return { x: 1 - point.x, y: 1 - point.y };
      default:
        return point;
    }
  };
  return {
    topLeft: orient(corners.topLeft),
    topRight: orient(corners.topRight),
    bottomRight: orient(corners.bottomRight),
    bottomLeft: orient(corners.bottomLeft),
  };
}

export function areCornersStable(previous: PageCorners | null, next: PageCorners, tolerance = 0.035): boolean {
  "worklet";
  if (!previous) return false;
  return (Object.keys(next) as (keyof PageCorners)[]).every((corner) =>
    Math.hypot(next[corner].x - previous[corner].x, next[corner].y - previous[corner].y) <= tolerance,
  );
}
