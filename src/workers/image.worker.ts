import { adaptiveThreshold, blendThreshold, detectDocumentBounds, detectDocumentCorners } from "../lib/imageMath";
import type { ScanMode } from "../types";

type Request = {
  source: Blob;
  mode: ScanMode;
  crop: { top: number; right: number; bottom: number; left: number };
  rotation: number;
  intensity: number;
};

self.onmessage = async (event: MessageEvent<Request>) => {
  try {
    const { source, mode, crop, rotation, intensity } = event.data;
    const bitmap = await createImageBitmap(source);
    try {
      const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const inputCanvas = new OffscreenCanvas(width, height);
      const inputContext = inputCanvas.getContext("2d", { willReadFrequently: true });
      if (!inputContext) throw new Error("Canvas image processing is not supported in this browser.");
      inputContext.drawImage(bitmap, 0, 0, width, height);
      const sourcePixels = inputContext.getImageData(0, 0, width, height);
      self.postMessage({ progress: 25 });

      const corners = detectDocumentCorners(sourcePixels.data, width, height);
      let documentCanvas = inputCanvas;
      let documentWidth = width;
      let documentHeight = height;
      let auto = detectDocumentBounds(sourcePixels.data, width, height);
      if (corners) {
        documentWidth = Math.max(
          1,
          Math.round(Math.max(distance(corners.topLeft, corners.topRight), distance(corners.bottomLeft, corners.bottomRight))),
        );
        documentHeight = Math.max(
          1,
          Math.round(Math.max(distance(corners.topLeft, corners.bottomLeft), distance(corners.topRight, corners.bottomRight))),
        );
        const warpedPixels = new ImageData(documentWidth, documentHeight);
        for (let y = 0; y < documentHeight; y++) {
          const v = documentHeight > 1 ? y / (documentHeight - 1) : 0;
          for (let x = 0; x < documentWidth; x++) {
            const u = documentWidth > 1 ? x / (documentWidth - 1) : 0;
            const sourceX =
              (1 - u) * (1 - v) * corners.topLeft.x +
              u * (1 - v) * corners.topRight.x +
              u * v * corners.bottomRight.x +
              (1 - u) * v * corners.bottomLeft.x;
            const sourceY =
              (1 - u) * (1 - v) * corners.topLeft.y +
              u * (1 - v) * corners.topRight.y +
              u * v * corners.bottomRight.y +
              (1 - u) * v * corners.bottomLeft.y;
            sampleBilinear(sourcePixels.data, width, height, sourceX, sourceY, warpedPixels.data, (y * documentWidth + x) * 4);
          }
        }
        documentCanvas = new OffscreenCanvas(documentWidth, documentHeight);
        const warpedContext = documentCanvas.getContext("2d");
        if (!warpedContext) throw new Error("Could not correct page perspective.");
        warpedContext.putImageData(warpedPixels, 0, 0);
        auto = { left: 0, top: 0, right: documentWidth, bottom: documentHeight };
      }
      const bounds = {
        left: Math.min(documentWidth - 1, Math.max(auto.left, Math.round(crop.left * documentWidth))),
        top: Math.min(documentHeight - 1, Math.max(auto.top, Math.round(crop.top * documentHeight))),
        right: Math.max(1, Math.min(auto.right, Math.round((1 - crop.right) * documentWidth))),
        bottom: Math.max(1, Math.min(auto.bottom, Math.round((1 - crop.bottom) * documentHeight))),
      };
      const cropWidth = Math.max(1, bounds.right - bounds.left);
      const cropHeight = Math.max(1, bounds.bottom - bounds.top);
      const croppedSource = new OffscreenCanvas(cropWidth, cropHeight);
      const croppedContext = croppedSource.getContext("2d");
      if (!croppedContext) throw new Error("Canvas image processing is not supported in this browser.");
      croppedContext.drawImage(documentCanvas, bounds.left, bounds.top, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
      const rotated = rotation % 180 !== 0;
      const canvas = new OffscreenCanvas(rotated ? cropHeight : cropWidth, rotated ? cropWidth : cropHeight);
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Canvas image processing is not supported in this browser.");
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate((rotation * Math.PI) / 180);
      context.drawImage(croppedSource, -cropWidth / 2, -cropHeight / 2);
      const outputPixels = context.getImageData(0, 0, canvas.width, canvas.height);
      if (mode === "blackwhite") {
        const binary = adaptiveThreshold(outputPixels.data, canvas.width, canvas.height);
        outputPixels.data.set(blendThreshold(outputPixels.data, binary, intensity));
      } else if (mode === "grayscale") {
        for (let i = 0; i < outputPixels.data.length; i += 4) {
          const gray = 0.299 * outputPixels.data[i] + 0.587 * outputPixels.data[i + 1] + 0.114 * outputPixels.data[i + 2];
          outputPixels.data[i] = outputPixels.data[i + 1] = outputPixels.data[i + 2] = gray;
        }
      } else if (mode === "color") {
        for (let i = 0; i < outputPixels.data.length; i += 4) {
          for (let channel = 0; channel < 3; channel++) {
            outputPixels.data[i + channel] = Math.max(0, Math.min(255, (outputPixels.data[i + channel] - 128) * 1.12 + 134));
          }
        }
      }
      context.putImageData(outputPixels, 0, 0);
      self.postMessage({ progress: 80 });
      const image = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
      self.postMessage({ progress: 100, image });
    } finally {
      bitmap.close();
    }
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Page processing failed." });
  }
};

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function sampleBilinear(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  output: Uint8ClampedArray,
  targetIndex: number,
): void {
  const left = Math.max(0, Math.min(width - 1, Math.floor(x)));
  const top = Math.max(0, Math.min(height - 1, Math.floor(y)));
  const right = Math.min(width - 1, left + 1);
  const bottom = Math.min(height - 1, top + 1);
  const xRatio = Math.max(0, Math.min(1, x - left));
  const yRatio = Math.max(0, Math.min(1, y - top));
  for (let channel = 0; channel < 4; channel++) {
    const topLeft = source[(top * width + left) * 4 + channel];
    const topRight = source[(top * width + right) * 4 + channel];
    const bottomLeft = source[(bottom * width + left) * 4 + channel];
    const bottomRight = source[(bottom * width + right) * 4 + channel];
    const topValue = topLeft + (topRight - topLeft) * xRatio;
    const bottomValue = bottomLeft + (bottomRight - bottomLeft) * xRatio;
    output[targetIndex + channel] = topValue + (bottomValue - topValue) * yRatio;
  }
}
