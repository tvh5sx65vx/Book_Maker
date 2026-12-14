import { getPublicStorageRelativePath } from "../src/services/publicPdf";

describe("Android public PDF folder paths", () => {
  test("reads Android internal storage root and Folio Scanner tree URIs", () => {
    expect(getPublicStorageRelativePath(
      "content://com.android.externalstorage.documents/tree/primary%3A/document/primary%3A",
    )).toBe("");
    expect(getPublicStorageRelativePath(
      "content://com.android.externalstorage.documents/tree/primary%3AFolio%20Scanner",
    )).toBe("Folio Scanner");
  });

  test("reads a PDF path returned from the Storage Access Framework", () => {
    expect(getPublicStorageRelativePath(
      "content://com.android.externalstorage.documents/tree/primary%3AFolio%20Scanner/document/primary%3AFolio%20Scanner%2Fbiology.pdf",
    )).toBe("Folio Scanner/biology.pdf");
  });
});
