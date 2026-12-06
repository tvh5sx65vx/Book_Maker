import { describe, expect, it } from "vitest";
import { reorderPages, rotatePage } from "../src/lib/pages";
import type { ScanPage } from "../src/types";

const page = (id: string): ScanPage => ({
  id, original: `blob:${id}`, mode: "original", status: "ready", progress: 100,
  rotation: 0, crop: { top: 0, right: 0, bottom: 0, left: 0 }, intensity: 55,
});

describe("page editing utilities", () => {
  it("reorders pages without losing or duplicating entries", () => {
    const pages = [page("a"), page("b"), page("c")];
    expect(reorderPages(pages, "c", "a").map(({ id }) => id)).toEqual(["c", "a", "b"]);
    expect(pages.map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("leaves page order unchanged when a page cannot be moved", () => {
    const pages = [page("a"), page("b")];
    expect(reorderPages(pages, "missing", "b")).toBe(pages);
    expect(reorderPages(pages, "a", "a")).toBe(pages);
  });

  it("normalizes page rotation to quarter turns", () => {
    expect(rotatePage(page("a"), -90).rotation).toBe(270);
    expect(rotatePage({ ...page("a"), rotation: 270 }, 90).rotation).toBe(0);
  });
});
