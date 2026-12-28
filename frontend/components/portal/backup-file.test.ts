import { expect, it } from "vitest"
import { decryptBackup, encryptBackup } from "./backup-file"

it("rejects exports that would exceed the restore limit in UTF-8 bytes", async () => {
  await expect(encryptBackup("घ".repeat(3 * 1024 * 1024), "private passphrase")).rejects.toThrow("Invalid backup input")
})

it("opens the original archive only with the correct passphrase and intact bytes", async () => {
  const pass = "a private test passphrase"
  const data = "example-signed-community-records"
  const file = await encryptBackup(data, pass)
  expect(await file.text()).not.toContain(data)
  expect(await decryptBackup(file, pass)).toBe(data)
  await expect(decryptBackup(file, "another passphrase")).rejects.toThrow()
  const bytes = new Uint8Array(await file.arrayBuffer())
  bytes[bytes.length - 1] ^= 1
  await expect(decryptBackup(new Blob([bytes]), pass)).rejects.toThrow()
  await expect(decryptBackup(file.slice(0,20), pass)).rejects.toThrow()
  await expect(encryptBackup(data, "short")).rejects.toThrow()
}, 15000)
