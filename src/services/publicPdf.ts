import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";

const FOLDER_NAME = "Folio Scanner";

export async function savePdfToPublicFolder(sourceUri: string, fileName: string): Promise<string | null> {
  if (Platform.OS !== "android") return null;

  const { StorageAccessFramework } = FileSystem;
  if (
    typeof StorageAccessFramework.getUriForDirectoryInRoot !== "function" ||
    typeof StorageAccessFramework.requestDirectoryPermissionsAsync !== "function" ||
    typeof StorageAccessFramework.readDirectoryAsync !== "function" ||
    typeof StorageAccessFramework.makeDirectoryAsync !== "function" ||
    typeof StorageAccessFramework.createFileAsync !== "function" ||
    typeof StorageAccessFramework.deleteAsync !== "function" ||
    typeof StorageAccessFramework.writeAsStringAsync !== "function" ||
    typeof FileSystem.readAsStringAsync !== "function"
  ) {
    throw new Error("Android folder export is unavailable in this app build.");
  }
  const initialUri = StorageAccessFramework.getUriForDirectoryInRoot(FOLDER_NAME);
  const permission = await StorageAccessFramework.requestDirectoryPermissionsAsync(initialUri);
  if (!permission.granted) return null;

  let directoryUri = permission.directoryUri;
  const relativePath = getPublicStorageRelativePath(directoryUri);
  if (relativePath === "") {
    const children = await StorageAccessFramework.readDirectoryAsync(directoryUri);
    const existingFolder = children.find((uri) => getPublicStorageRelativePath(uri) === FOLDER_NAME);
    directoryUri = existingFolder ?? await StorageAccessFramework.makeDirectoryAsync(directoryUri, FOLDER_NAME);
  } else if (relativePath !== FOLDER_NAME) {
    throw new Error(`Select Android internal storage or the "${FOLDER_NAME}" folder.`);
  }

  const safeName = fileName.replace(/\.pdf$/i, "");
  const children = await StorageAccessFramework.readDirectoryAsync(directoryUri);
  const previousFile = children.find((uri) => getPublicStorageRelativePath(uri) === `${FOLDER_NAME}/${safeName}.pdf`);
  if (previousFile) await StorageAccessFramework.deleteAsync(previousFile, { idempotent: true });

  const destination = await StorageAccessFramework.createFileAsync(directoryUri, safeName, "application/pdf");
  const base64 = await FileSystem.readAsStringAsync(sourceUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  await StorageAccessFramework.writeAsStringAsync(destination, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return destination;
}

export function getPublicStorageRelativePath(uri: string): string | null {
  const decoded = decodeURIComponent(uri);
  const documentMatch = decoded.match(/\/document\/primary:([^?]*)/);
  if (documentMatch) return documentMatch[1];
  const treeMatch = decoded.match(/\/tree\/primary:([^/?&]*)/);
  return treeMatch?.[1] ?? null;
}
