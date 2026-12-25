import { useCallback, useRef } from "react";
import * as FileSystem from "expo-file-system/legacy";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import {
  AdaptiveThresholdTypes,
  BorderTypes,
  ColorConversionCodes,
  ContourApproximationModes,
  DataTypes,
  DecompTypes,
  InterpolationFlags,
  Mat,
  MorphShapes,
  MorphTypes,
  OpenCV,
  Point2f,
  Point2fVector,
  PointVector,
  PointVectorOfVectors,
  RetrievalModes,
  RotateFlags,
  Scalar,
  Size,
  ThresholdTypes,
} from "react-native-fast-opencv";
import { useRunOnJS, useWorklet } from "react-native-worklets-core";
import * as Crypto from "expo-crypto";
import type { PageCorners, ProcessingMode } from "../types";
import { makeScanDirectory } from "../services/localFiles";

type WorkletResult = {
  base64?: string;
  corners?: PageCorners;
  error?: string;
};

type PendingJob = {
  resolve: (value: WorkletResult) => void;
  reject: (error: Error) => void;
};

async function loadSmallImage(uri: string): Promise<{ base64: string; width: number; height: number }> {
  const { width: originalWidth, height: originalHeight } = await new Promise<{ width: number; height: number }>(
    (resolve, reject) => {
      import("react-native").then(({ Image }) => {
        Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
      }).catch(reject);
    },
  );
  const resize = Math.max(originalWidth, originalHeight) > 2200
    ? originalWidth >= originalHeight ? { width: 2200 } : { height: 2200 }
    : undefined;
  const image = await manipulateAsync(uri, resize ? [{ resize }] : [], {
    base64: true,
    compress: 0.94,
    format: SaveFormat.JPEG,
  });
  if (!image.base64) throw new Error("Could not read the selected page image.");
  return { base64: image.base64, width: image.width, height: image.height };
}

export function useScanProcessor() {
  const jobs = useRef(new Map<string, PendingJob>());

  const complete = useRunOnJS((jobId: string, result: WorkletResult) => {
    const pending = jobs.current.get(jobId);
    if (!pending) return;
    jobs.current.delete(jobId);
    if (result.error) pending.reject(new Error(result.error));
    else pending.resolve(result);
  }, []);

  const processImage = useWorklet(
    "default",
    (
      jobId: string,
      sourceBase64: string,
      corners: PageCorners,
      mode: ProcessingMode,
      intensity: number,
      rotation: number,
    ) => {
      "worklet";
      try {
        const source = Mat.createFromBase64(sourceBase64);
        const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
          Math.hypot((a.x - b.x) * source.cols, (a.y - b.y) * source.rows);
        const outputWidth = Math.max(1, Math.round(Math.max(
          distance(corners.topLeft, corners.topRight),
          distance(corners.bottomLeft, corners.bottomRight),
        )));
        const outputHeight = Math.max(1, Math.round(Math.max(
          distance(corners.topLeft, corners.bottomLeft),
          distance(corners.topRight, corners.bottomRight),
        )));
        const sourcePoints = Point2fVector.create();
        sourcePoints.push(Point2f.create(corners.topLeft.x * source.cols, corners.topLeft.y * source.rows));
        sourcePoints.push(Point2f.create(corners.topRight.x * source.cols, corners.topRight.y * source.rows));
        sourcePoints.push(Point2f.create(corners.bottomRight.x * source.cols, corners.bottomRight.y * source.rows));
        sourcePoints.push(Point2f.create(corners.bottomLeft.x * source.cols, corners.bottomLeft.y * source.rows));
        const destinationPoints = Point2fVector.create();
        destinationPoints.push(Point2f.create(0, 0));
        destinationPoints.push(Point2f.create(outputWidth - 1, 0));
        destinationPoints.push(Point2f.create(outputWidth - 1, outputHeight - 1));
        destinationPoints.push(Point2f.create(0, outputHeight - 1));
        if (sourcePoints.length !== 4 || destinationPoints.length !== 4) {
          throw new Error("Page corners could not be prepared for perspective correction.");
        }
        const transform = OpenCV.getPerspectiveTransform(sourcePoints, destinationPoints, DecompTypes.DECOMP_LU);
        const rectified = Mat.create(outputHeight, outputWidth, DataTypes.CV_8UC3);
        OpenCV.warpPerspective(
          source,
          rectified,
          transform,
          Size.create(outputWidth, outputHeight),
          InterpolationFlags.INTER_LINEAR,
          BorderTypes.BORDER_CONSTANT,
          Scalar.create(255, 255, 255, 255),
        );

        let output = rectified;
        if (mode === "blackwhite" || mode === "grayscale") {
          const gray = Mat.create(outputHeight, outputWidth, DataTypes.CV_8UC1);
          OpenCV.cvtColor(rectified, gray, ColorConversionCodes.COLOR_BGR2GRAY);
          if (mode === "blackwhite") {
            const binary = Mat.create(outputHeight, outputWidth, DataTypes.CV_8UC1);
            OpenCV.adaptiveThreshold(
              gray,
              binary,
              255,
              AdaptiveThresholdTypes.ADAPTIVE_THRESH_GAUSSIAN_C,
              ThresholdTypes.THRESH_BINARY,
              31,
              10,
            );
            output = Mat.create(outputHeight, outputWidth, DataTypes.CV_8UC1);
            const strength = Math.max(0, Math.min(1, intensity / 100));
            OpenCV.addWeighted(gray, 1 - strength, binary, strength, 0, output);
            binary.release();
            gray.release();
          } else {
            output = gray;
          }
        } else if (mode === "color") {
          output = Mat.create(outputHeight, outputWidth, DataTypes.CV_8UC3);
          OpenCV.convertScaleAbs(rectified, output, 1.08, 4);
        }

        if (rotation % 360 !== 0) {
          const normalized = ((rotation % 360) + 360) % 360;
          const isQuarterTurn = normalized === 90 || normalized === 270;
          const outputChannels = mode === "blackwhite" || mode === "grayscale"
            ? DataTypes.CV_8UC1
            : DataTypes.CV_8UC3;
          const rotated = Mat.create(
            isQuarterTurn ? outputWidth : outputHeight,
            isQuarterTurn ? outputHeight : outputWidth,
            outputChannels,
          );
          const direction = normalized === 180
            ? RotateFlags.ROTATE_180
            : normalized === 270 ? RotateFlags.ROTATE_90_COUNTERCLOCKWISE : RotateFlags.ROTATE_90_CLOCKWISE;
          OpenCV.rotate(output, rotated, direction);
          if (output !== rectified) output.release();
          output = rotated;
        }
        const base64 = output.toBase64();
        source.release();
        rectified.release();
        transform.release();
        sourcePoints.release();
        destinationPoints.release();
        if (output !== rectified) output.release();
        complete(jobId, { base64 });
      } catch (error) {
        complete(jobId, { error: error instanceof Error ? error.message : "Could not enhance this page." });
      }
    },
  );

  const findCorners = useWorklet("default", (jobId: string, sourceBase64: string) => {
    "worklet";
    try {
      const source = Mat.createFromBase64(sourceBase64);
      const gray = Mat.create(source.rows, source.cols, DataTypes.CV_8UC1);
      const blurred = Mat.create(source.rows, source.cols, DataTypes.CV_8UC1);
      const edges = Mat.create(source.rows, source.cols, DataTypes.CV_8UC1);
      const closedEdges = Mat.create(source.rows, source.cols, DataTypes.CV_8UC1);
      const blurKernel = Size.create(5, 5);
      const closeKernelSize = Size.create(5, 5);
      const closeKernel = OpenCV.getStructuringElement(MorphShapes.MORPH_RECT, closeKernelSize);
      OpenCV.cvtColor(source, gray, ColorConversionCodes.COLOR_BGR2GRAY);
      OpenCV.GaussianBlur(gray, blurred, blurKernel, 0);
      OpenCV.Canny(blurred, edges, 30, 90);
      OpenCV.morphologyEx(edges, closedEdges, MorphTypes.MORPH_CLOSE, closeKernel);
      const contours = PointVectorOfVectors.create();
      OpenCV.findContours(closedEdges, contours, RetrievalModes.RETR_EXTERNAL, ContourApproximationModes.CHAIN_APPROX_SIMPLE);
      let best: PageCorners | undefined;
      let bestArea = source.cols * source.rows * 0.12;
      for (let index = 0; index < contours.length; index++) {
        const contour = contours.get(index);
        const perimeter = OpenCV.arcLength(contour, true).value;
        const approximation = PointVector.create();
        for (const precision of [0.02, 0.035, 0.05]) {
          OpenCV.approxPolyDP(contour, approximation, perimeter * precision, true);
          if (approximation.length === 4) break;
        }
        if (approximation.length === 4) {
          const area = Math.abs(OpenCV.contourArea(approximation).value);
          if (area > bestArea) {
            const points = approximation.getAll();
            best = orderCorners(
              points.map((point) => ({ x: point.x / source.cols, y: point.y / source.rows })),
            );
            bestArea = area;
          }
        }
        approximation.release();
        contour.release();
      }
      source.release();
      gray.release();
      blurred.release();
      edges.release();
      closedEdges.release();
      blurKernel.release();
      closeKernelSize.release();
      closeKernel.release();
      contours.release();
      if (!best) throw new Error("No page outline found. Adjust the corners manually.");
      complete(jobId, { corners: best });
    } catch (error) {
      complete(jobId, { error: error instanceof Error ? error.message : "Automatic page detection failed." });
    }
  });

  const runJob = useCallback(async (runner: (jobId: string, base64: string) => Promise<unknown>, uri: string) => {
    const image = await loadSmallImage(uri);
    const jobId = Crypto.randomUUID();
    return new Promise<WorkletResult>((resolve, reject) => {
      jobs.current.set(jobId, { resolve, reject });
      void runner(jobId, image.base64).catch((error: unknown) => {
        jobs.current.delete(jobId);
        reject(error instanceof Error ? error : new Error("Image processing failed."));
      });
    });
  }, []);

  const detect = useCallback(async (uri: string): Promise<PageCorners> => {
    const result = await runJob(findCorners, uri);
    if (!result.corners) throw new Error("No page outline found. Adjust the corners manually.");
    return result.corners;
  }, [findCorners, runJob]);

  const process = useCallback(async (
    scanId: string,
    uri: string,
    corners: PageCorners,
    mode: ProcessingMode,
    intensity: number,
    rotation: number,
  ) => {
    const image = await loadSmallImage(uri);
    const jobId = Crypto.randomUUID();
    const result = new Promise<WorkletResult>((resolve, reject) => jobs.current.set(jobId, { resolve, reject }));
    try {
      await processImage(jobId, image.base64, corners, mode, intensity, rotation);
    } catch (error) {
      jobs.current.delete(jobId);
      throw error instanceof Error ? error : new Error("Image processing failed.");
    }
    const processed = await result;
    if (!processed.base64) throw new Error("Image processing returned no image.");
    const directory = await makeScanDirectory(scanId);
    const uriOut = `${directory}enhanced-${Crypto.randomUUID()}.jpg`;
    await FileSystem.writeAsStringAsync(uriOut, processed.base64, { encoding: FileSystem.EncodingType.Base64 });
    return uriOut;
  }, [processImage]);

  return { detect, process };
}

function orderCorners(points: { x: number; y: number }[]): PageCorners {
  "worklet";
  const bySum = [...points].sort((a, b) => a.x + a.y - b.x - b.y);
  const topLeft = bySum[0];
  const bottomRight = bySum[3];
  const remaining = bySum.slice(1, 3).sort((a, b) => a.x - a.y - (b.x - b.y));
  return {
    topLeft,
    topRight: remaining[1],
    bottomRight,
    bottomLeft: remaining[0],
  };
}
