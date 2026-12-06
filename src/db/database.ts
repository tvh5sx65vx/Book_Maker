import * as SQLite from "expo-sqlite";
import type { ProcessingMode, ScanPage, ScanSummary } from "../types";

let connection: Promise<SQLite.SQLiteDatabase> | undefined;

export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  connection ??= SQLite.openDatabaseAsync("folio.db").then(async (db) => {
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS scans (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        author TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        cover_uri TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        pdf_uri TEXT
      );
      CREATE TABLE IF NOT EXISTS pages (
        id TEXT PRIMARY KEY NOT NULL,
        scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        original_uri TEXT NOT NULL,
        processed_uri TEXT,
        mode TEXT NOT NULL,
        intensity INTEGER NOT NULL,
        rotation INTEGER NOT NULL,
        corners TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(scan_id, position)
      );
      CREATE INDEX IF NOT EXISTS pages_scan_position ON pages(scan_id, position);
    `);
    const scanColumns = await db.getAllAsync<{ name: string }>("PRAGMA table_info(scans)");
    const existingColumns = new Set(scanColumns.map((column) => column.name));
    if (!existingColumns.has("author")) await db.execAsync("ALTER TABLE scans ADD COLUMN author TEXT NOT NULL DEFAULT ''");
    if (!existingColumns.has("description")) await db.execAsync("ALTER TABLE scans ADD COLUMN description TEXT NOT NULL DEFAULT ''");
    if (!existingColumns.has("cover_uri")) await db.execAsync("ALTER TABLE scans ADD COLUMN cover_uri TEXT");
    return db;
  });
  return connection;
}

type PageRow = Omit<ScanPage, "originalUri" | "processedUri" | "scanId" | "position" | "corners" | "mode"> & {
  scan_id: string;
  position: number;
  original_uri: string;
  processed_uri: string | null;
  mode: ProcessingMode;
  corners: string;
};

export async function listScans(): Promise<ScanSummary[]> {
  const db = await getDatabase();
  return db.getAllAsync<ScanSummary>(`
    SELECT scans.id, scans.title, scans.created_at AS createdAt, scans.updated_at AS updatedAt,
      scans.author, scans.description, COUNT(pages.id) AS pageCount,
    COALESCE(scans.cover_uri, (SELECT original_uri FROM pages WHERE scan_id = scans.id ORDER BY position LIMIT 1)) AS coverUri,
    scans.pdf_uri AS pdfUri
    FROM scans LEFT JOIN pages ON pages.scan_id = scans.id
    GROUP BY scans.id ORDER BY scans.updated_at DESC
  `);
}

export async function createScan(id: string, title: string, now: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync("INSERT INTO scans (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)", id, title, now, now);
}

export async function renameScan(id: string, title: string, now: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync("UPDATE scans SET title = ?, updated_at = ? WHERE id = ?", title, now, id);
}

export async function updateScanDetails(
  id: string,
  details: { title: string; author: string; description: string; coverUri: string | null },
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    "UPDATE scans SET title = ?, author = ?, description = ?, cover_uri = ?, updated_at = ?, pdf_uri = NULL WHERE id = ?",
    details.title, details.author, details.description, details.coverUri, new Date().toISOString(), id,
  );
}

export async function saveScanPdf(id: string, uri: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync("UPDATE scans SET pdf_uri = ?, updated_at = ? WHERE id = ?", uri, new Date().toISOString(), id);
}

export async function deleteScan(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync("DELETE FROM scans WHERE id = ?", id);
}

export async function getPages(scanId: string): Promise<ScanPage[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<PageRow>(
    "SELECT * FROM pages WHERE scan_id = ? ORDER BY position",
    scanId,
  );
  return rows.map((row) => ({
    id: row.id,
    scanId: row.scan_id,
    position: row.position,
    originalUri: row.original_uri,
    processedUri: row.processed_uri,
    mode: row.mode,
    intensity: row.intensity,
    rotation: row.rotation,
    corners: JSON.parse(row.corners) as ScanPage["corners"],
  }));
}

export async function insertPage(page: ScanPage): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO pages (id, scan_id, position, original_uri, processed_uri, mode, intensity, rotation, corners, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      page.id, page.scanId, page.position, page.originalUri, page.processedUri, page.mode,
      page.intensity, page.rotation, JSON.stringify(page.corners), new Date().toISOString(),
    );
    await db.runAsync("UPDATE scans SET updated_at = ?, pdf_uri = NULL WHERE id = ?", new Date().toISOString(), page.scanId);
  });
}

export async function updatePage(page: ScanPage): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE pages SET position = ?, processed_uri = ?, mode = ?, intensity = ?, rotation = ?, corners = ?
     WHERE id = ? AND scan_id = ?`,
    page.position, page.processedUri, page.mode, page.intensity, page.rotation,
    JSON.stringify(page.corners), page.id, page.scanId,
  );
  await db.runAsync("UPDATE scans SET updated_at = ?, pdf_uri = NULL WHERE id = ?", new Date().toISOString(), page.scanId);
}

export async function deletePage(id: string, scanId: string): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM pages WHERE id = ? AND scan_id = ?", id, scanId);
    const pages = await db.getAllAsync<{ id: string }>(
      "SELECT id FROM pages WHERE scan_id = ? ORDER BY position",
      scanId,
    );
    for (const [position, page] of pages.entries()) {
      await db.runAsync("UPDATE pages SET position = ? WHERE id = ?", position, page.id);
    }
    await db.runAsync("UPDATE scans SET updated_at = ?, pdf_uri = NULL WHERE id = ?", new Date().toISOString(), scanId);
  });
}

export async function savePageOrder(pages: ScanPage[]): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    const positionOffset = pages.length;
    for (const [position, page] of pages.entries()) {
      await db.runAsync("UPDATE pages SET position = ? WHERE id = ?", position + positionOffset, page.id);
    }
    for (const [position, page] of pages.entries()) {
      await db.runAsync("UPDATE pages SET position = ? WHERE id = ?", position, page.id);
    }
    if (pages[0]) {
      await db.runAsync("UPDATE scans SET updated_at = ?, pdf_uri = NULL WHERE id = ?", new Date().toISOString(), pages[0].scanId);
    }
  });
}
