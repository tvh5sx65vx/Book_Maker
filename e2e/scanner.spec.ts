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
