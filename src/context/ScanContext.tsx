import * as Crypto from "expo-crypto";
import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import {
  createScan as insertScan,
  deletePage as deletePageRecord,
  deleteScan as deleteScanRecord,
  getPages,
  insertPage,
  listScans,
  renameScan as renameScanRecord,
  saveScanPdf as saveScanPdfRecord,
  savePageOrder,
  updateScanDetails as updateScanDetailsRecord,
  updatePage as updatePageRecord,
} from "../db/database";
import { removeLocalFile, removeScanDirectory } from "../services/localFiles";
import type { ScanPage, ScanSummary } from "../types";

type ScanContextValue = {
  scans: ScanSummary[];
  pages: ScanPage[];
  activeScanId: string | null;
  refreshScans: () => Promise<void>;
  startScan: () => Promise<string>;
  loadScan: (scanId: string) => Promise<void>;
  addPage: (page: ScanPage) => Promise<void>;
  updatePage: (page: ScanPage) => Promise<void>;
  removePage: (pageId: string) => Promise<void>;
  reorderScanPages: (scanId: string, pages: ScanPage[]) => Promise<void>;
  deleteScan: (scanId: string) => Promise<void>;
  renameScan: (scanId: string, title: string) => Promise<void>;
  updateScanDetails: (scanId: string, details: { title: string; author: string; description: string; coverUri: string | null }) => Promise<void>;
  savePdf: (scanId: string, uri: string) => Promise<void>;
};

const ScanContext = createContext<ScanContextValue | null>(null);

export function ScanProvider({ children }: React.PropsWithChildren) {
  const [scans, setScans] = useState<ScanSummary[]>([]);
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [activeScanId, setActiveScanId] = useState<string | null>(null);

  const refreshScans = useCallback(async () => setScans(await listScans()), []);
  const startScan = useCallback(async () => {
    const id = Crypto.randomUUID();
    const now = new Date().toISOString();
    await insertScan(id, "Untitled scan", now);
    setActiveScanId(id);
    setPages([]);
    await refreshScans();
    return id;
  }, [refreshScans]);
  const loadScan = useCallback(async (scanId: string) => {
    setActiveScanId(scanId);
    setPages(await getPages(scanId));
  }, []);
  const addPage = useCallback(async (page: ScanPage) => {
    await insertPage(page);
    setPages((current) => [...current.filter((item) => item.scanId === page.scanId), page]);
    setActiveScanId(page.scanId);
    await refreshScans();
  }, [refreshScans]);
  const updatePage = useCallback(async (page: ScanPage) => {
    const previous = pages.find((item) => item.id === page.id);
    await updatePageRecord(page);
    setPages((current) => current.map((item) => item.id === page.id ? page : item));
    await refreshScans();
    if (previous) {
      await Promise.all([
        previous.originalUri === page.originalUri ? Promise.resolve() : removeLocalFile(previous.originalUri),
        previous.processedUri === page.processedUri ? Promise.resolve() : removeLocalFile(previous.processedUri),
      ]);
    }
  }, [pages, refreshScans]);
  const removePage = useCallback(async (pageId: string) => {
    const page = pages.find((item) => item.id === pageId);
    if (!page) return;
    await deletePageRecord(pageId, page.scanId);
    await Promise.all([removeLocalFile(page.originalUri), removeLocalFile(page.processedUri)]);
    const updated = await getPages(page.scanId);
    setPages(updated);
    await refreshScans();
  }, [pages, refreshScans]);
  const reorderScanPages = useCallback(async (scanId: string, ordered: ScanPage[]) => {
    const normalized = ordered.map((page, position) => ({ ...page, position }));
    await savePageOrder(normalized);
    if (activeScanId === scanId) setPages(normalized);
    await refreshScans();
  }, [activeScanId, refreshScans]);
  const deleteScan = useCallback(async (scanId: string) => {
    await deleteScanRecord(scanId);
    await removeScanDirectory(scanId);
    if (activeScanId === scanId) {
      setActiveScanId(null);
      setPages([]);
    }
    await refreshScans();
  }, [activeScanId, refreshScans]);
  const renameScan = useCallback(async (scanId: string, title: string) => {
    await renameScanRecord(scanId, title, new Date().toISOString());
    await refreshScans();
  }, [refreshScans]);
  const updateScanDetails = useCallback(async (
    scanId: string,
    details: { title: string; author: string; description: string; coverUri: string | null },
  ) => {
    const previousCover = scans.find((scan) => scan.id === scanId)?.coverUri;
    await updateScanDetailsRecord(scanId, details);
    await refreshScans();
    if (previousCover && previousCover !== details.coverUri && previousCover.includes(`/scans/${scanId}/cover-`)) {
      await removeLocalFile(previousCover);
    }
  }, [refreshScans, scans]);
  const savePdf = useCallback(async (scanId: string, uri: string) => {
    await saveScanPdfRecord(scanId, uri);
    await refreshScans();
  }, [refreshScans]);

  const value = useMemo(() => ({
    scans, pages, activeScanId, refreshScans, startScan, loadScan, addPage,
    updatePage, removePage, reorderScanPages, deleteScan, renameScan, updateScanDetails, savePdf,
  }), [
    scans, pages, activeScanId, refreshScans, startScan, loadScan, addPage,
    updatePage, removePage, reorderScanPages, deleteScan, renameScan, updateScanDetails, savePdf,
  ]);
  return <ScanContext.Provider value={value}>{children}</ScanContext.Provider>;
}

export function useScanStore(): ScanContextValue {
  const context = useContext(ScanContext);
  if (!context) throw new Error("useScanStore must be used inside ScanProvider.");
  return context;
}
