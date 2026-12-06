/**
 * Decided 06/12/2026 (owner): a client file chosen on "Nhập khách hàng" can be looked at as a
 * spreadsheet on a page of its own, before and after "Kiểm tra file". The file never leaves this
 * computer for that: it is kept in this browser's IndexedDB (moving between pages and a reload keep
 * it), at most a day, and dropped once its import is written or cancelled.
 *
 * Every call fails soft: a browser that refuses IndexedDB (private windows, blocked storage) just
 * gets no spreadsheet view, and the import itself works as before.
 */

const DB_NAME = 'ga-crm-staged-files'
const STORE = 'files'
const KEPT_MS = 24 * 60 * 60 * 1000

export interface StagedFile {
  key: string
  name: string
  data: ArrayBuffer
  savedAt: number
  /** The import made from this file, once "Kiểm tra file" has created it. */
  importId: string | null
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: 'key' })
      store.createIndex('importId', 'importId')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('indexedDB'))
  })
}

/** Runs one request on the store and resolves with its result; the database closes afterwards. */
async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('indexedDB'))
    })
  } finally {
    db.close()
  }
}

/** Keeps the file and returns its key, or null when this browser cannot keep it. */
export async function stageFile(file: File, now = Date.now()): Promise<string | null> {
  try {
    const staged: StagedFile = { key: crypto.randomUUID(), name: file.name, data: await file.arrayBuffer(), savedAt: now, importId: null }
    await run('readwrite', (store) => store.put(staged))
    return staged.key
  } catch {
    return null
  }
}

/** The kept file, or null when it is gone, too old or unreadable. */
export async function stagedFile(key: string, now = Date.now()): Promise<StagedFile | null> {
  try {
    const found = await run<StagedFile | undefined>('readonly', (store) => store.get(key) as IDBRequest<StagedFile | undefined>)
    return found && now - found.savedAt <= KEPT_MS ? found : null
  } catch {
    return null
  }
}

/** Ties the kept file to the import "Kiểm tra file" made from it, so its errors can show on the cells. */
export async function linkImport(key: string, importId: string): Promise<void> {
  try {
    const found = await stagedFile(key)
    if (found) await run('readwrite', (store) => store.put({ ...found, importId }))
  } catch {
    // Nothing to do: the spreadsheet then opens without the errors
  }
}

/** The key of the file an import was made from, if this browser still keeps it. */
export async function stagedKeyOf(importId: string, now = Date.now()): Promise<string | null> {
  try {
    const found = await run<StagedFile | undefined>('readonly', (store) => store.index('importId').get(importId) as IDBRequest<StagedFile | undefined>)
    return found && now - found.savedAt <= KEPT_MS ? found.key : null
  } catch {
    return null
  }
}

export async function dropStaged(key: string): Promise<void> {
  try {
    await run('readwrite', (store) => store.delete(key))
  } catch {
    // Already gone, or storage refused: it expires on its own
  }
}

/** Drops every kept file older than a day. */
export async function dropOldStaged(now = Date.now()): Promise<void> {
  try {
    const all = await run<StagedFile[]>('readonly', (store) => store.getAll() as IDBRequest<StagedFile[]>)
    for (const item of all) if (now - item.savedAt > KEPT_MS) await dropStaged(item.key)
  } catch {
    // Storage refused: nothing was kept
  }
}
