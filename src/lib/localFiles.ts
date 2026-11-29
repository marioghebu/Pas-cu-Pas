export type LocalFileRecord = {
  id: string
  name: string
  type: string
  size: number
  blob: Blob
}

const DB_NAME = 'pascupas-local-files'
const STORE_NAME = 'files'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB nu este disponibil.'))
  })
}

export async function saveLocalFile(file: File): Promise<LocalFileRecord> {
  const database = await openDatabase()
  const record: LocalFileRecord = {
    id: crypto.randomUUID(),
    name: file.name,
    type: file.type,
    size: file.size,
    blob: file,
  }
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).put(record)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('Fișierul nu a putut fi salvat local.'))
  })
  database.close()
  return record
}

export async function getLocalFile(id: string): Promise<LocalFileRecord | undefined> {
  const database = await openDatabase()
  const record = await new Promise<LocalFileRecord | undefined>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).get(id)
    request.onsuccess = () => resolve(request.result as LocalFileRecord | undefined)
    request.onerror = () => reject(request.error ?? new Error('Fișierul local nu a putut fi citit.'))
  })
  database.close()
  return record
}
