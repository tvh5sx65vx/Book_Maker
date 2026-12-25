import { requireOptionalNativeModule } from "expo-modules-core";

type FolioPdfNativeModule = {
  createPdf(imageUris: string[], outputPath: string): Promise<string>;
};

const nativePdf = requireOptionalNativeModule<FolioPdfNativeModule>("FolioPdf");

export async function createNativePdf(imageUris: string[], outputPath: string): Promise<string> {
  if (!nativePdf) throw new Error("Native PDF generation is unavailable on this device.");
  return nativePdf.createPdf(imageUris, outputPath);
}
