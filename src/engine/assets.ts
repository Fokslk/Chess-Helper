export interface AssetRecord {
  id: string;
  name: string;
  bytes: number;
  sha256: string;
  file: string;
  bundled?: boolean;
}
export const storeRelease = import.meta.env.VITE_STORE_RELEASE === 'true';
const permittedAsset = (id: string) => !storeRelease || id === 'maia3';
const db = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('aca-engine-assets', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('assets');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
export async function manifest(): Promise<AssetRecord[]> {
  const response = await fetch(new URL('engine/optional-assets.json', document.baseURI));
  if (!response.ok) throw new Error('The verified model manifest could not be read.');
  return response.json();
}
export async function readAsset(id: string): Promise<Blob | undefined> {
  if (!permittedAsset(id)) return;
  const connection = await db();
  try {
    return await new Promise((resolve, reject) => {
      const r = connection.transaction('assets').objectStore('assets').get(id);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } finally {
    connection.close();
  }
}
export async function installedAssets(): Promise<string[]> {
  const connection = await db();
  try {
    return await new Promise((resolve, reject) => {
      const r = connection.transaction('assets').objectStore('assets').getAllKeys();
      r.onsuccess = () => resolve(r.result.map(String).filter(permittedAsset));
      r.onerror = () => reject(r.error);
    });
  } finally {
    connection.close();
  }
}
async function verifyAsset(record: AssetRecord, data: ArrayBuffer) {
  if (data.byteLength !== record.bytes)
    throw new Error(`Expected ${record.bytes.toLocaleString()} bytes for ${record.name}.`);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
  if (hash !== record.sha256) throw new Error('Asset SHA-256 does not match the verified release.');
}
export async function hasMaiaModel() {
  const record = (await manifest()).find((item) => item.id === 'maia3');
  return !!record && (record.bundled === true || (await installedAssets()).includes('maia3'));
}
export async function loadMaiaModel() {
  const record = (await manifest()).find((item) => item.id === 'maia3');
  if (!record) throw new Error('The verified Maia3 model is missing from this build.');
  let data: ArrayBuffer;
  if (record.bundled) {
    const response = await fetch(new URL('models/maia3-5m.onnx', document.baseURI));
    if (!response.ok)
      throw new Error('Could not read bundled Maia3. Reload the extension and retry.');
    data = await response.arrayBuffer();
  } else {
    const imported = await readAsset(record.id);
    if (!imported) throw new Error('Import the verified Maia3 ONNX file in Engine settings.');
    data = await imported.arrayBuffer();
  }
  await verifyAsset(record, data);
  return data;
}
export async function installAsset(record: AssetRecord, file: File) {
  if (!permittedAsset(record.id)) throw new Error('Store releases use bundled code only.');
  const verified = (await manifest()).find((r) => r.id === record.id);
  if (!verified || verified.bytes !== record.bytes || verified.sha256 !== record.sha256)
    throw new Error('Asset is not in this release’s verified manifest.');
  if (file.size !== record.bytes)
    throw new Error(`Expected ${record.bytes.toLocaleString()} bytes for ${record.name}.`);
  await verifyAsset(verified, await file.arrayBuffer());
  await saveAsset(record.id, file);
}
async function saveAsset(id: string, data: Blob, signal?: AbortSignal) {
  const connection = await db();
  try {
    signal?.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      const tx = connection.transaction('assets', 'readwrite');
      const abort = () => tx.abort();
      signal?.addEventListener('abort', abort, { once: true });
      tx.objectStore('assets').put(data, id);
      tx.oncomplete = () => {
        signal?.removeEventListener('abort', abort);
        resolve();
      };
      tx.onabort = () => {
        signal?.removeEventListener('abort', abort);
        reject(signal?.reason ?? tx.error);
      };
    });
  } finally {
    connection.close();
  }
}
export async function removeAsset(id: string) {
  const connection = await db();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = connection.transaction('assets', 'readwrite');
      tx.objectStore('assets').delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    connection.close();
  }
}
