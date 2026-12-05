import type { ScanPage } from "../types";

export async function createPdf(pages: ScanPage[], title: string): Promise<Blob> {
  if (pages.length === 0) throw new Error("Add at least one page before exporting.");
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4", compress: true });
  for (const [index, page] of pages.entries()) {
    const source = page.processed ?? page.original;
    const data = await blobToDataUrl(await fetch(source).then((response) => response.blob()));
    const dimensions = await getImageDimensions(data);
    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const scale = Math.min(pageWidth / dimensions.width, pageHeight / dimensions.height);
    const width = dimensions.width * scale;
    const height = dimensions.height * scale;
    if (index > 0) doc.addPage("a4", "portrait");
    const format = data.startsWith("data:image/png") ? "PNG" : "JPEG";
    doc.addImage(data, format, (pageWidth - width) / 2, (pageHeight - height) / 2, width, height, undefined, "MEDIUM");
  }
  doc.setProperties({ title, subject: "Document scan" });
  return doc.output("blob");
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Unable to read scanned page."));
    reader.onerror = () => reject(new Error("Unable to read scanned page."));
    reader.readAsDataURL(blob);
  });
}

function getImageDimensions(data: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error("Unable to decode scanned page for PDF export."));
    image.src = data;
  });
}
