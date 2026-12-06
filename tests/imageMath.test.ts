import { adaptiveThreshold, blendThreshold } from "../src/lib/imageMath";

describe("scan enhancement", () => {
  test("adaptive threshold preserves white page background and dark content", () => {
    const pixels = new Uint8ClampedArray(5 * 5 * 4);
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 245;
      pixels[i + 3] = 255;
    }
    const center = (2 * 5 + 2) * 4;
    pixels[center] = pixels[center + 1] = pixels[center + 2] = 20;
    const binary = adaptiveThreshold(pixels, 5, 5, 3, 5);
    expect(binary[center]).toBe(0);
    expect(binary[0]).toBe(255);
    expect(binary[3]).toBe(255);
  });

  test("black-and-white intensity blends original gray detail back into the scan", () => {
    const source = new Uint8ClampedArray([100, 120, 140, 255]);
    const binary = new Uint8ClampedArray([0, 0, 0, 255]);
    expect(blendThreshold(source, binary, 0)[0]).toBe(116);
    expect(blendThreshold(source, binary, 100)[0]).toBe(0);
    expect(blendThreshold(source, binary, 50)[0]).toBe(58);
  });
});
