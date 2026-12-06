import { cornersForRatio, DEFAULT_CORNERS, isValidQuadrilateral, moveCorner, quadrilateralOutputSize } from "../src/lib/corners";
import { reorder } from "../src/lib/reorder";

describe("freeform page crop", () => {
  test("presets produce centered corners at the requested ratio", () => {
    const a4 = cornersForRatio("A4", 3 / 4);
    const { width, height } = quadrilateralOutputSize(a4, 600, 800);
    expect(width / height).toBeCloseTo(210 / 297, 2);
    expect(cornersForRatio("Original", 3 / 4).topLeft.x).toBeCloseTo(0.06, 2);
  });

  test("free crop gives an independent movable corner and rejects crossing corners", () => {
    const moved = moveCorner(DEFAULT_CORNERS, "topLeft", { x: 0.18, y: 0.12 });
    expect(moved.topLeft).toEqual({ x: 0.18, y: 0.12 });
    expect(isValidQuadrilateral(moved)).toBe(true);
    expect(moveCorner(moved, "topLeft", { x: 0.99, y: 0.99 })).toEqual(moved);
  });

  test("reorders page records without mutating the saved order", () => {
    const order = ["first", "second", "third"];
    expect(reorder(order, 2, 0)).toEqual(["third", "first", "second"]);
    expect(order).toEqual(["first", "second", "third"]);
  });
});
