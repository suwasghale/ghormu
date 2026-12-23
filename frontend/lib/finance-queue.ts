import { apiClient } from "@/lib/api/client"

export type RecordInput = {
  submission_id: string
  project: string
  reference: string
  transaction_kind: "expense" | "funding"
  recorded_on: string
  amount_npr: number
  description_ne: string
  source_ne: string
  receipt: string
}

type Box = { id: string; iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }
type Header = Box & { salt: Uint8Array<ArrayBuffer> }
export type Vault = { account: string; key: CryptoKey }
const endpoint = "content/finance-recorder"
const enc = new TextEncoder()

async function store<T>(operation: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("ghormu-finance", 1)
    request.onupgradeneeded = () => request.result.createObjectStore("records", { keyPath: "id" })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("records", "readwrite")
      const request = operation(tx.objectStore("records"))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}

export async function seal(key: CryptoKey, id: string, value: unknown): Promise<Box> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(id) },
    key, enc.encode(JSON.stringify(value)))
  return { id, iv, data }
}

export async function openBox<T>(key: CryptoKey, box: Box): Promise<T> {
  const plain = await crypto.subtle.decrypt({
    name: "AES-GCM", iv: box.iv, additionalData: enc.encode(box.id),
  }, key, box.data)
  return JSON.parse(new TextDecoder().decode(plain))
}

export async function unlock(pass: string): Promise<Vault> {
  const header: Header | undefined = await store(s => s.get("account"))
  const salt = header?.salt ?? crypto.getRandomValues(new Uint8Array(16))
  const material = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"])
  const key = await crypto.subtle.deriveKey({
    name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256",
  }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
  if (header) return { key, account: await openBox<string>(key, header) }
  const { account } = await apiClient.get<{ account: string }>(endpoint, { cache: "no-store" })
  if (!account) throw Error("Missing account")
  const box = await seal(key, "account", account)
  await store(s => s.add({ ...box, salt }))
  return { key, account }
}

export async function enqueue(vault: Vault, row: RecordInput) {
  const box = await seal(vault.key, row.submission_id, row)
  await store(s => s.add(box))
}

export async function pending(vault: Vault) {
  const boxes: Box[] = await store(s => s.getAll())
  return Promise.all(boxes.filter(b => b.id !== "account").map(b => openBox<RecordInput>(vault.key, b)))
}

export async function discard(id: string) {
  if (id === "account") throw Error("Reserved key")
  await store(s => s.delete(id))
}

export async function syncRow(vault: Vault, row: RecordInput) {
  const result = await apiClient.post<{ submission_id: string; entry: string }>(endpoint,
    { ...row, account: vault.account }, { signal: AbortSignal.timeout(30000) })
  if (result?.submission_id !== row.submission_id || !result.entry) throw Error("No confirmation")
  await discard(row.submission_id)
}

export async function receiptPhoto(file: File) {
  if (!file.size) return ""
  if (file.size > 15000000) throw Error("Large photo")
  const image = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const ctx = canvas.getContext("2d")
    if (!ctx) throw Error("Photo unavailable")
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.86, 0.7, 0.5]) {
      const data = canvas.toDataURL("image/jpeg", quality).split(",")[1]
      if (data && data.length <= 900000) return data
    }
    throw Error("Large photo")
  } finally { image.close() }
}
