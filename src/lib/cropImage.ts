export type CropRect = { top: number; right: number; bottom: number; left: number };

export async function cropImage(source: Blob, crop: CropRect): Promise<Blob> {
  const image = await createImageBitmap(source);
  try {
    const left = Math.round(image.width * crop.left);
    const top = Math.round(image.height * crop.top);
    const width = Math.max(1, Math.round(image.width * (1 - crop.left - crop.right)));
    const height = Math.max(1, Math.round(image.height * (1 - crop.top - crop.bottom)));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image cropping is not supported in this browser.");
    context.drawImage(image, left, top, width, height, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob
        ? resolve(blob)
        : reject(new Error("Could not save the cropped image.")), "image/jpeg", 0.94);
    });
  } finally {
    image.close();
  }
}
