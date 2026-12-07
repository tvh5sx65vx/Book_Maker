import { areCornersStable } from "../src/lib/liveDetection";
import { DEFAULT_CORNERS } from "../src/lib/corners";

describe("live page detection geometry", () => {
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
