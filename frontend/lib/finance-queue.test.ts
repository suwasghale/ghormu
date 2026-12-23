import { afterEach, expect, it, vi } from "vitest"
import { apiClient } from "@/lib/api/client"
import { openBox, seal, syncRow } from "./finance-queue"

const row = {
  submission_id: "one", project: "road", reference: "P-25", transaction_kind: "expense",
  amount_npr: 450, source_ne: "Local fund", description_ne: "Stone",
  recorded_on: "2025-01-01", receipt: "private proof",
} as const

function key() {
  return crypto.subtle.generateKey({name:"AES-GCM",length:256}, false, ["encrypt","decrypt"])
}

afterEach(() => { vi.restoreAllMocks() })

it("keeps receipts encrypted and bound to the correct queue item", async () => {
  const secret = await key()
  const box = await seal(secret, row.submission_id, row)
  expect(new TextDecoder().decode(box.data)).not.toContain(row.receipt)
  expect(await openBox(secret, box)).toEqual(row)
  await expect(openBox(await key(), box)).rejects.toThrow()
  await expect(openBox(secret, { ...box, id: "different" })).rejects.toThrow()
})

it("keeps the account and submission ID on retries and rejects a mismatched acknowledgement", async () => {
  const vault = { key: await key(), account: "staff-A" }
  const send = vi.spyOn(apiClient, "post")
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ submission_id: "other", entry: "draft" })
  await expect(syncRow(vault, row)).rejects.toThrow("offline")
  await expect(syncRow(vault, row)).rejects.toThrow("No confirmation")
  for (const [, payload] of send.mock.calls) expect(payload).toEqual({ ...row, account: "staff-A" })
})
