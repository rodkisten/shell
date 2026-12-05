import { openDB } from 'idb';

const MAX_AGE = 5 * 60 * 1000;
const db = () => openDB('shell-docs-cache', 1, {upgrade(database) { database.createObjectStore('documents'); }});
export async function readCachedDocument<T>(id: string): Promise<T | undefined> {
  try {
    const database = await db();
    try {
      const entry = await database.get('documents', id) as {value:T; savedAt:number} | undefined;
      return entry && Date.now()-entry.savedAt < MAX_AGE ? entry.value : undefined;
    } finally { database.close(); }
  } catch { return undefined; }
}
export async function saveCachedDocument<T>(ids: string[], value:T): Promise<void> {
  try {
    const database = await db();
    try {
      const tx = database.transaction('documents','readwrite');
      for (const id of new Set(ids)) await tx.store.put({value,savedAt:Date.now()},id);
      const keys=await tx.store.getAllKeys();
      for(const key of keys.slice(0,Math.max(0,keys.length-80))) await tx.store.delete(key);
      await tx.done;
    } finally { database.close(); }
  } catch { /* O cache é opcional. */ }
}
