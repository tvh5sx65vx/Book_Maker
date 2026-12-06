import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function scanImage(page: import("@playwright/test").Page, background: string, mark: string): Promise<Buffer> {
  const dataUrl = await page.evaluate(([paperBackground, lineColor]) => {
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 480;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.fillStyle = paperBackground;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "white";
    context.fillRect(36, 40, 288, 400);
    context.strokeStyle = lineColor;
    context.lineWidth = 7;
    for (const y of [110, 145, 180]) {
      context.beginPath();
      context.moveTo(75, y);
      context.lineTo(y === 145 ? 250 : 265, y);
      context.stroke();
    }
    return canvas.toDataURL("image/png");
  }, [background, mark]);
  return Buffer.from(dataUrl.split(",")[1], "base64");
}

test("uploads, reviews, and downloads a multi-page PDF", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').first().setInputFiles([
    { name: "chapter-one.png", mimeType: "image/png", buffer: await scanImage(page, "#354039", "#171717") },
    { name: "chapter-two.png", mimeType: "image/png", buffer: await scanImage(page, "#51433b", "#292020") },
  ]);

  await expect(page.getByAltText("Page 1 thumbnail")).toBeVisible();
  await expect(page.getByAltText("Page 2 thumbnail")).toBeVisible();
  const review = page.getByRole("button", { name: "Review pages" });
  await expect(review).toBeEnabled();
  await review.click();

  const approve = page.getByRole("button", { name: /Approve & create PDF/ });
  await expect(approve).toBeEnabled();
  await expect(page.getByRole("button", { name: "Original" })).toBeVisible();
  const intensity = page.getByRole("slider", { name: "Black and white intensity" });
  await intensity.focus();
  await intensity.press("End");
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
  await expect(page.getByText("Enhancing…")).toBeVisible();
  await expect(approve).toBeEnabled();
  await page.getByRole("button", { name: "Enhanced" }).click();
  await approve.click();
  await expect(page.getByText("READY TO DOWNLOAD")).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: /Download PDF/ }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^folio-scan-\d{4}-\d{2}-\d{2}\.pdf$/);
  const file = await readFile(await download.path() ?? "");
  expect(file.subarray(0, 5).toString()).toBe("%PDF-");
  await expect(page.getByTitle("PDF preview")).toBeVisible();
});

test("shows the full camera frame and confirms a cropped capture before adding it", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          const canvas = document.createElement("canvas");
          canvas.width = 640;
          canvas.height = 480;
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Canvas is unavailable");
          context.fillStyle = "#313a34";
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.fillStyle = "#fff";
          context.fillRect(80, 35, 480, 410);
          context.fillStyle = "#222";
          context.fillRect(130, 100, 370, 12);
          return canvas.captureStream(12);
        },
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Start a new scan/ }).click();
  const liveCamera = page.getByLabel("Live camera preview");
  await expect(liveCamera).toBeVisible();
  await expect.poll(() => liveCamera.evaluate((video: HTMLVideoElement) => video.videoWidth)).toBe(640);
  const liveBox = await liveCamera.boundingBox();
  expect(liveBox).not.toBeNull();
  expect(Math.abs((liveBox?.width ?? 0) / (liveBox?.height ?? 1) - 4 / 3)).toBeLessThan(0.02);
  await expect(page.getByLabel("Live camera crop")).toBeVisible();

  await page.getByRole("button", { name: "Capture page" }).click();
  await expect(page.getByAltText("Captured page preview")).toBeVisible();
  await expect(page.getByLabel("Captured page crop")).toBeVisible();
  const cropFrame = page.locator(".crop-selection");
  const widthBeforeCrop = Number.parseFloat(await cropFrame.evaluate((node) => getComputedStyle(node).width));
  const cropHandle = await page.getByRole("button", { name: "Move bottom right crop corner" }).boundingBox();
  expect(cropHandle).not.toBeNull();
  await page.mouse.move((cropHandle?.x ?? 0) + 12, (cropHandle?.y ?? 0) + 12);
  await page.mouse.down();
  await page.mouse.move((cropHandle?.x ?? 0) - 10, (cropHandle?.y ?? 0) - 10, { steps: 4 });
  await page.mouse.up();
  const widthAfterCrop = Number.parseFloat(await cropFrame.evaluate((node) => getComputedStyle(node).width));
  expect(widthAfterCrop).toBeLessThan(widthBeforeCrop);
  await page.getByRole("button", { name: "Retake" }).click();
  await expect(liveCamera).toBeVisible();
  await page.getByRole("button", { name: "Capture page" }).click();
  await page.getByRole("button", { name: "Use this page" }).click();

  await expect(page.getByAltText("Page 1 thumbnail")).toBeVisible();
  await expect(liveCamera).toBeVisible();
  await expect(page.getByRole("button", { name: "Review pages" })).toBeEnabled();
  await page.getByRole("button", { name: "Review pages" }).click();
  await expect(page.getByAltText("Preview page 1")).toBeVisible();
  await page.getByRole("button", { name: "Original" }).click();
  await expect.poll(() => page.getByAltText("Preview page 1").evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeLessThan(640);
});
