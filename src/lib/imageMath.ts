export type CropBounds = { left: number; top: number; right: number; bottom: number };
export type DocumentCorners = {
  topLeft: { x: number; y: number };
  topRight: { x: number; y: number };
  bottomRight: { x: number; y: number };
  bottomLeft: { x: number; y: number };
};

export function adaptiveThreshold(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  windowSize = 25,
  offset = 12,
): Uint8ClampedArray {
  const stride = width + 1;
  const integral = new Float64Array((width + 1) * (height + 1));
  const output = new Uint8ClampedArray(pixels.length);
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
      rowSum += gray;
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + rowSum;
    }
  }
  const radius = Math.max(1, Math.floor(windowSize / 2));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width, x + radius + 1);
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height, y + radius + 1);
      const area = (x1 - x0) * (y1 - y0);
      const sum = integral[y1 * stride + x1] - integral[y0 * stride + x1] -
        integral[y1 * stride + x0] + integral[y0 * stride + x0];
      const i = (y * width + x) * 4;
      const gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
      const value = gray < sum / area - offset ? 0 : 255;
      output[i] = output[i + 1] = output[i + 2] = value;
      output[i + 3] = pixels[i + 3];
    }
  }
  return output;
}

export function blendThreshold(
  original: Uint8ClampedArray,
  binary: Uint8ClampedArray,
  intensity: number,
): Uint8ClampedArray {
  const strength = Math.max(0, Math.min(1, intensity / 100));
  const output = new Uint8ClampedArray(original.length);
  for (let i = 0; i < original.length; i += 4) {
    const gray = 0.299 * original[i] + 0.587 * original[i + 1] + 0.114 * original[i + 2];
    for (let channel = 0; channel < 3; channel++) {
      output[i + channel] = gray + (binary[i + channel] - gray) * strength;
    }
    output[i + 3] = original[i + 3];
  }
  return output;
}

export function detectDocumentBounds(pixels: Uint8ClampedArray, width: number, height: number): CropBounds {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  const sampleStep = Math.max(1, Math.floor(Math.min(width, height) / 700));
  const borderSamples: number[] = [];
  for (let x = 0; x < width; x += sampleStep) {
    borderSamples.push(luminance(pixels, x, 0, width), luminance(pixels, x, height - 1, width));
  }
  for (let y = 0; y < height; y += sampleStep) {
    borderSamples.push(luminance(pixels, 0, y, width), luminance(pixels, width - 1, y, width));
  }
  const sorted = borderSamples.sort((a, b) => a - b);
  const background = sorted[Math.floor(sorted.length / 2)] ?? 245;
  const tolerance = 36;
  for (let y = 0; y < height; y += sampleStep) {
    for (let x = 0; x < width; x += sampleStep) {
      const i = (y * width + x) * 4;
      const gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
      if (Math.abs(gray - background) > tolerance) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  if (maxX < minX || maxY < minY || (maxX - minX) * (maxY - minY) < width * height * 0.08) {
    return { left: 0, top: 0, right: width, bottom: height };
  }
  const padding = Math.round(Math.min(width, height) * 0.012);
  return {
    left: Math.max(0, minX - padding),
    top: Math.max(0, minY - padding),
    right: Math.min(width, maxX + padding + 1),
    bottom: Math.min(height, maxY + padding + 1),
  };
}

export function detectDocumentCorners(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): DocumentCorners | null {
  const background = estimateBackground(pixels, width, height);
  const step = Math.max(1, Math.floor(Math.min(width, height) / 700));
  let topLeft = { x: width, y: height };
  let topRight = { x: 0, y: height };
  let bottomRight = { x: 0, y: 0 };
  let bottomLeft = { x: width, y: 0 };
  let minSum = Infinity;
  let maxDifference = -Infinity;
  let maxSum = -Infinity;
  let minDifference = Infinity;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (Math.abs(luminance(pixels, x, y, width) - background) <= 36) continue;
      const sum = x + y;
      const difference = x - y;
      if (sum < minSum) { minSum = sum; topLeft = { x, y }; }
      if (difference > maxDifference) { maxDifference = difference; topRight = { x, y }; }
      if (sum > maxSum) { maxSum = sum; bottomRight = { x, y }; }
      if (difference < minDifference) { minDifference = difference; bottomLeft = { x, y }; }
    }
  }
  const polygonArea = Math.abs(
    topLeft.x * topRight.y + topRight.x * bottomRight.y + bottomRight.x * bottomLeft.y + bottomLeft.x * topLeft.y -
    topLeft.y * topRight.x - topRight.y * bottomRight.x - bottomRight.y * bottomLeft.x - bottomLeft.y * topLeft.x,
  ) / 2;
  if (polygonArea < width * height * 0.08) return null;
  return { topLeft, topRight, bottomRight, bottomLeft };
}

function estimateBackground(pixels: Uint8ClampedArray, width: number, height: number): number {
  const step = Math.max(1, Math.floor(Math.min(width, height) / 700));
  const samples: number[] = [];
  for (let x = 0; x < width; x += step) {
    samples.push(luminance(pixels, x, 0, width), luminance(pixels, x, height - 1, width));
  }
  for (let y = 0; y < height; y += step) {
    samples.push(luminance(pixels, 0, y, width), luminance(pixels, width - 1, y, width));
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)] ?? 245;
}

function luminance(pixels: Uint8ClampedArray, x: number, y: number, width: number): number {
  const i = (y * width + x) * 4;
  return 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
}
