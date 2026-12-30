import { openDB, type IDBPDatabase } from "idb";
import type { Group } from "@/lib/mallExport";

/** 本地缓存：图片二进制 + 全部表单状态存 IndexedDB，刷新 / 关浏览器都不丢 */

export interface CachedState {
  pool: string[];
  groups: Group[];
  cat: string;
  images: { key: string; name: string }[];
}

const DB_NAME = "goods-uploader";
let dbp: Promise<IDBPDatabase> | null = null;

function db() {
  if (!dbp) {
    dbp = openDB(DB_NAME, 1, {
      upgrade(d) {
        d.createObjectStore("kv");
        d.createObjectStore("files");
      },
    });
  }
  return dbp;
}

export async function saveState(state: CachedState) {
  await (await db()).put("kv", state, "state");
}

export async function loadState(): Promise<CachedState | undefined> {
  return (await db()).get("kv", "state");
}

export async function saveFile(key: string, blob: Blob) {
  await (await db()).put("files", blob, key);
}

export async function getFile(key: string): Promise<Blob | undefined> {
  return (await db()).get("files", key);
}

export async function clearCache() {
  const d = await db();
  await d.clear("kv");
  await d.clear("files");
}
