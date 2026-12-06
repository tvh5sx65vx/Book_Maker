import * as FileSystem from "expo-file-system/legacy";
import * as Crypto from "expo-crypto";

function documentDirectory(): string {
  if (!FileSystem.documentDirectory) throw new Error("App storage is unavailable on this device.");
  return FileSystem.documentDirectory;
}

export async function makeScanDirectory(scanId: string): Promise<string> {
  const uri = `${documentDirectory()}scans/${scanId}/`;
  await FileSystem.makeDirectoryAsync(uri, { intermediates: true });
  return uri;
}

export async function persistScanImage(scanId: string, sourceUri: string, role = "page"): Promise<string> {
  const directory = await makeScanDirectory(scanId);
  const destination = `${directory}${role}-${Crypto.randomUUID()}.jpg`;
  await FileSystem.copyAsync({ from: sourceUri, to: destination });
  return destination;
}

export async function removeLocalFile(uri: string | null | undefined): Promise<void> {
  if (!uri || !uri.startsWith(documentDirectory())) return;
  await FileSystem.deleteAsync(uri, { idempotent: true });
}

export async function removeScanDirectory(scanId: string): Promise<void> {
  const directory = `${documentDirectory()}scans/${scanId}/`;
  await FileSystem.deleteAsync(directory, { idempotent: true });
}

export async function readImageBase64(uri: string): Promise<string> {
  return FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
}

export async function writeImageBase64(scanId: string, base64: string, role = "enhanced"): Promise<string> {
  const directory = await makeScanDirectory(scanId);
  const uri = `${directory}${role}-${Crypto.randomUUID()}.jpg`;
  await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
  return uri;
}
