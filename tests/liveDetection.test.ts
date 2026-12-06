import { areCornersStable, orientFrameCorners } from "../src/lib/liveDetection";
import { DEFAULT_CORNERS } from "../src/lib/corners";

describe("live page detection geometry", () => {
  test("maps detected corners to the portrait preview for landscape frames", () => {
    const left = orientFrameCorners(DEFAULT_CORNERS, "landscape-left");
    expect(left.topLeft.x).toBeCloseTo(0.94);
    expect(left.topLeft.y).toBeCloseTo(0.06);
    expect(left.topRight.x).toBeCloseTo(0.94);
    expect(left.topRight.y).toBeCloseTo(0.94);
    expect(left.bottomRight.x).toBeCloseTo(0.06);
    expect(left.bottomRight.y).toBeCloseTo(0.94);
    expect(left.bottomLeft.x).toBeCloseTo(0.06);
    expect(left.bottomLeft.y).toBeCloseTo(0.06);

    const right = orientFrameCorners(DEFAULT_CORNERS, "landscape-right");
    expect(right.topLeft.x).toBeCloseTo(0.06);
    expect(right.topLeft.y).toBeCloseTo(0.94);
    expect(right.topRight.x).toBeCloseTo(0.06);
    expect(right.topRight.y).toBeCloseTo(0.06);
    expect(right.bottomRight.x).toBeCloseTo(0.94);
    expect(right.bottomRight.y).toBeCloseTo(0.06);
    expect(right.bottomLeft.x).toBeCloseTo(0.94);
    expect(right.bottomLeft.y).toBeCloseTo(0.94);
  });

  test("requires all four corners to remain steady within the tolerance", () => {
    expect(areCornersStable(null, DEFAULT_CORNERS)).toBe(false);
    expect(areCornersStable(DEFAULT_CORNERS, DEFAULT_CORNERS)).toBe(true);

    const shifted = {
      ...DEFAULT_CORNERS,
      topLeft: { x: DEFAULT_CORNERS.topLeft.x + 0.04, y: DEFAULT_CORNERS.topLeft.y },
    };
    expect(areCornersStable(DEFAULT_CORNERS, shifted)).toBe(false);
  });
});
