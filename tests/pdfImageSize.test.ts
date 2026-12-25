import { fitImageWithin } from "../src/lib/pdfImageSize";

describe("PDF image sizing", () => {
  test("scales large portrait pages within the limit and preserves aspect ratio", () => {
    expect(fitImageWithin({ width: 2200, height: 3200 })).toEqual({ width: 963, height: 1400 });
  });

  test("does not upscale small landscape pages", () => {
    expect(fitImageWithin({ width: 1200, height: 800 })).toEqual({ width: 1200, height: 800 });
  });
});
