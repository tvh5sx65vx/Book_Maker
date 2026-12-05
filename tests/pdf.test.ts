import { describe, expect, it } from "vitest";
import { createPdf } from "../src/lib/pdf";

describe("PDF generation", () => {
  it("requires at least one approved page", async () => {
    await expect(createPdf([], "empty.pdf")).rejects.toThrow("Add at least one page");
  });
});
