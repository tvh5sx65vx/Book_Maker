import { describe, expect, it } from "vitest";
import { adaptiveThreshold, blendThreshold, detectDocumentBounds, detectDocumentCorners } from "../src/lib/imageProcessing";

function rgba(width: number, height: number, color: [number, number, number]): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = color[0]; pixels[i + 1] = color[1]; pixels[i + 2] = color[2]; pixels[i + 3] = 255;
  }
  return pixels;
}

describe("image processing utilities", () => {
  it("adaptive threshold preserves white paper and dark text", () => {
    const pixels = rgba(5, 5, [245, 245, 245]);
    const center = (2 * 5 + 2) * 4;
    pixels[center] = pixels[center + 1] = pixels[center + 2] = 20;
    const result = adaptiveThreshold(pixels, 5, 5, 3, 5);
    expect(result[center]).toBe(0);
    expect(result[0]).toBe(255);
    expect(result[3]).toBe(255);
  });

  it("uses intensity to blend the binary scan with original grayscale details", () => {
    const original = new Uint8ClampedArray([100, 120, 140, 255]);
    const threshold = new Uint8ClampedArray([0, 0, 0, 255]);
    expect(blendThreshold(original, threshold, 0)[0]).toBe(116);
    expect(blendThreshold(original, threshold, 100)[0]).toBe(0);
    expect(blendThreshold(original, threshold, 50)[0]).toBe(58);
  });

  it("detects a contrasting document against an even background", () => {
    const width = 100;
    const height = 120;
    const pixels = rgba(width, height, [40, 40, 40]);
    for (let y = 12; y < 108; y++) {
      for (let x = 15; x < 85; x++) {
        const i = (y * width + x) * 4;
        pixels[i] = pixels[i + 1] = pixels[i + 2] = 240;
      }
    }
    const bounds = detectDocumentBounds(pixels, width, height);
    expect(bounds.left).toBeLessThanOrEqual(15);
    expect(bounds.top).toBeLessThanOrEqual(12);
    expect(bounds.right).toBeGreaterThanOrEqual(85);
    expect(bounds.bottom).toBeGreaterThanOrEqual(108);
  });

  it("falls back to the full frame if no distinct page is found", () => {
    expect(detectDocumentBounds(rgba(40, 40, [255, 255, 255]), 40, 40)).toEqual({
      left: 0, top: 0, right: 40, bottom: 40,
    });
  });

  it("finds the four corners of a skewed page for perspective correction", () => {
    const width = 100;
    const height = 120;
    const pixels = rgba(width, height, [35, 35, 35]);
    const corners = [{ x: 20, y: 10 }, { x: 80, y: 20 }, { x: 70, y: 105 }, { x: 30, y: 105 }];
    const inside = (x: number, y: number) => {
      let found = false;
      for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
        const a = corners[i];
        const b = corners[j];
        if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) found = !found;
      }
      return found;
    };
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!inside(x, y)) continue;
        const i = (y * width + x) * 4;
        pixels[i] = pixels[i + 1] = pixels[i + 2] = 245;
      }
    }
    const detected = detectDocumentCorners(pixels, width, height);
    expect(detected).not.toBeNull();
    expect(detected?.topLeft.x).toBeLessThan(25);
    expect(detected?.topRight.x).toBeGreaterThan(75);
    expect(detected?.topRight.y).toBeLessThan(25);
    expect(detected?.bottomRight.y).toBeGreaterThan(100);
  });
});
