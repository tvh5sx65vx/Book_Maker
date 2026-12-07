import { useMemo } from "react";
import { useRunOnJS, useSharedValue } from "react-native-worklets-core";
import { runAtTargetFps, useFrameProcessor } from "react-native-vision-camera";
import {
  BorderTypes,
  ColorConversionCodes,
  ContourApproximationModes,
  DataTypes,
  Mat,
  MatVector,
  OpenCV,
  PointVector,
  RetrievalModes,
  Size,
} from "react-native-fast-opencv";
import type { PageCorners } from "../types";
import { areCornersStable, orientFrameCorners } from "../lib/liveDetection";

type DetectionState = {
  corners: PageCorners | null;
  steadyFrames: number;
  alreadyReported: boolean;
};

const MAX_DETECTION_PIXELS = 1280 * 720;

export function useLivePageDetection(
  enabled: boolean,
  onDetection: (corners: PageCorners | null, stable: boolean, unsupported?: boolean) => void,
) {
  const state = useSharedValue<DetectionState>({
    corners: null,
    steadyFrames: 0,
    alreadyReported: false,
  });
  const report = useRunOnJS(onDetection, [onDetection]);

  const frameProcessor = useFrameProcessor((frame) => {
    "worklet";
    runAtTargetFps(2, () => {
      "worklet";
      if (!enabled) {
        state.value = { corners: null, steadyFrames: 0, alreadyReported: false };
        return;
      }
      if (frame.width * frame.height > MAX_DETECTION_PIXELS) {
        report(null, false, true);
        return;
      }
      try {
        const source = Mat.createFromVisionCameraFrameBuffer(
          frame.height,
          frame.width,
          3,
          new Uint8Array(frame.toArrayBuffer()),
        );
        const gray = Mat.create(source.rows, source.cols, DataTypes.CV_8UC1);
        const edges = Mat.create(source.rows, source.cols, DataTypes.CV_8UC1);
        const contours = MatVector.create();
        let best: PageCorners | null = null;
        let bestArea = source.cols * source.rows * 0.2;
        try {
          OpenCV.cvtColor(source, gray, ColorConversionCodes.COLOR_RGB2GRAY);
          OpenCV.GaussianBlur(gray, gray, Size.create(5, 5), 0, 0, BorderTypes.BORDER_DEFAULT);
          OpenCV.Canny(gray, edges, 45, 130);
          OpenCV.findContours(edges, contours, RetrievalModes.RETR_EXTERNAL, ContourApproximationModes.CHAIN_APPROX_SIMPLE);

          for (let index = 0; index < contours.length; index++) {
            const contour = contours.get(index);
            const perimeter = OpenCV.arcLength(contour, true).value;
            const approximation = PointVector.create();
            try {
              OpenCV.approxPolyDP(contour, approximation, perimeter * 0.025, true);
              if (approximation.length === 4) {
                const area = Math.abs(OpenCV.contourArea(approximation).value);
                if (area > bestArea) {
                  const points = approximation.getAll();
                  const sorted = [...points].sort((a, b) => a.x + a.y - b.x - b.y);
                  const remaining = sorted.slice(1, 3).sort((a, b) => a.x - a.y - (b.x - b.y));
                  bestArea = area;
                  best = {
                    topLeft: { x: sorted[0].x / source.cols, y: sorted[0].y / source.rows },
                    topRight: { x: remaining[1].x / source.cols, y: remaining[1].y / source.rows },
                    bottomRight: { x: sorted[3].x / source.cols, y: sorted[3].y / source.rows },
                    bottomLeft: { x: remaining[0].x / source.cols, y: remaining[0].y / source.rows },
                  };
                }
              }
            } finally {
              approximation.release();
              contour.release();
            }
          }
        } finally {
          contours.release();
          edges.release();
          gray.release();
          source.release();
        }

        if (!best) {
          state.value = { corners: null, steadyFrames: 0, alreadyReported: false };
          report(null, false);
          return;
        }
        const corners = orientFrameCorners(best, frame.orientation);
        const previous = state.value;
        const steadyFrames = areCornersStable(previous.corners, corners) ? previous.steadyFrames + 1 : 1;
        const stable = steadyFrames >= 4;
        state.value = {
          corners,
          steadyFrames,
          alreadyReported: previous.alreadyReported || stable,
        };
        if (stable && !previous.alreadyReported) report(corners, true);
        else if (steadyFrames === 1 || steadyFrames % 3 === 0) report(corners, false);
      } catch {
        state.value = { corners: null, steadyFrames: 0, alreadyReported: false };
        report(null, false);
      }
    });
  }, [enabled, report, state]);

  return useMemo(() => frameProcessor, [frameProcessor]);
}
