export type ImageDimensions = { width: number; height: number };

export function fitImageWithin(
  { width, height }: ImageDimensions,
  maxDimension = 1400,
): ImageDimensions {
  if (width <= 0 || height <= 0 || maxDimension <= 0) {
    throw new Error("Image dimensions must be positive.");
  }

  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
