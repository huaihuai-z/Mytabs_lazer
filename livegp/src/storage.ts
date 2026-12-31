import { msg } from "./i18n";
import * as db from "idb-keyval";

// Some embedded browsers expose storage APIs but reject the first operation.
const files = new Map<string, unknown>();
const values = new Map<string, string>();
export let temporary = false;
let available = true;
try {
  localStorage.setItem("livegp:probe", "1");
  localStorage.removeItem("livegp:probe");
} catch {
  temporary = true;
  available = false;
}
export const settings = {
  keys: () => [...new Set([...values.keys(), ...(available ? Object.keys(localStorage) : [])])],
  getItem(key: string) {
    if (values.has(key)) return values.get(key);
    return available ? localStorage.getItem(key) : null;
  },
  setItem(key: string, value: string) {
    if (!temporary) {
      try {
        localStorage.setItem(key, value);
        return;
      } catch {
        temporary = true;
      }
    }
    values.set(key, value);
  },
  removeItem(key: string) {
    if (available) localStorage.removeItem(key);
    values.delete(key);
  },
};
let database = available;
export async function keys() {
  if (database) {
    try {
      return [...(await db.keys()), ...files.keys()];
    } catch {
      database = false;
      temporary = true;
    }
  }
  return [...files.keys()];
}
export async function get<T = any>(key: string): Promise<T | undefined> {
  if (files.has(key)) return structuredClone(files.get(key)) as T;
  if (database) return db.get<T>(key);
}
export async function set(key: string, value: unknown) {
  if (!temporary) {
    try {
      await db.set(key, value);
      return;
    } catch {
      temporary = true;
    }
  }
  files.set(key, structuredClone(value));
}
export async function del(key: string) {
  if (!files.delete(key) && database) await db.del(key);
}

export async function restore(records: Map<string,string>, assets: [string,unknown][]) {
  if (temporary) throw Error(msg("本机存储受限，暂时无法恢复。"));
  const before = new Map<string,string | null>();
  try {
    for (const [key,value] of records) {
      before.set(key, localStorage.getItem(key));
      localStorage.setItem(key,value);
    }
    // A single IndexedDB transaction commits all files or none.
    if (assets.length) await db.setMany(assets);
    for (const key of records.keys()) values.delete(key);
  } catch {
    for (const [key,value] of before) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key,value);
    }
    throw Error(msg("恢复失败，请检查本机可用空间和浏览器存储权限。"));
  }
}

