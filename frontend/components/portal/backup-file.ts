import { derive } from "@/public/recorder/device.js"

const encoder = new TextEncoder()
const header = encoder.encode("GHORMU1\n")
const overhead = header.length + 16 + 12 + 16
const limit = 8 * 1024 * 1024

export async function encryptBackup(archive: string, passphrase: string) {
  if (passphrase.trim().length < 12 || !archive || archive.length > limit) throw Error("Invalid backup input")
  const payload = encoder.encode(archive)
  if (payload.byteLength > limit) throw Error("Invalid backup input")
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await derive(passphrase, salt)
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: header }, key, payload)
  return new Blob([header, salt, iv, data], { type: "application/octet-stream" })
}

export async function decryptBackup(file: Blob, passphrase: string) {
  if (file.size <= overhead || file.size > limit + overhead) throw Error("Invalid size")
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!header.every((value, i) => bytes[i] === value)) throw Error("Invalid format")
  const offset = header.length
  const key = await derive(passphrase, bytes.slice(offset, offset + 16))
  const iv = bytes.slice(offset + 16, offset + 28)
  const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: header }, key, bytes.slice(offset + 28))
  return new TextDecoder("utf-8", { fatal: true }).decode(data)
}
