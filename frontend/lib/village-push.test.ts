import { createECDH, generateKeyPairSync } from "node:crypto"
import { afterEach, expect, it, vi } from "vitest"
import { encryptReport } from "./village-push"
import { GET, POST } from "@/app/api/village-push/route"

const decode = (value: string) => Buffer.from(value,"base64url")
const recipient = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"
const auth = "BTBZMqHH6r4Tts7J_aSIgg"

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

it("matches the RFC 8291 Appendix A single-record encryption vector", () => {
  const sender = createECDH("prime256v1")
  sender.setPrivateKey(decode("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"))
  const output = encryptReport(decode("V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24"),
    decode(recipient),decode(auth),decode("DGv6ra1nlYgDCS1FRnbzlw"),sender)
  expect(output.subarray(86)).toEqual(decode("8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ"))
})

it("only relays authenticated messages to approved services and maps expired subscriptions",async () => {
  const key = generateKeyPairSync("ec",{namedCurve:"prime256v1"}).privateKey
  const secret = "test".repeat(10)
  vi.stubEnv("WEB_PUSH_PRIVATE_KEY",key.export({format:"der",type:"pkcs8"}).toString("base64"))
  vi.stubEnv("WEB_PUSH_CONTACT","mailto:test@example.org")
  vi.stubEnv("WEB_PUSH_SECRET",secret)
  expect((await GET().json()).publicKey).toHaveLength(87)
  const send = vi.fn().mockResolvedValue(new Response(null,{status:410}))
  vi.stubGlobal("fetch",send)
  const request = (endpoint:string, token=secret) => new Request("https://example.org/api/village-push", {
    method:"POST", headers:{"x-push-secret":token}, body:JSON.stringify({endpoint,p256dh:recipient,auth,
      locale:"ne",topic:"road",note:"Notice",expires:new Date(Date.now()+60000).toISOString(),ttl:60}),
  })
  const endpoint = "https://fcm.googleapis.com/fcm/send/sample"
  expect((await POST(request(endpoint,""))).status).toBe(403)
  expect((await POST(request("https://example.org/private"))).status).toBe(400)
  expect(send).not.toHaveBeenCalled()
  expect((await POST(request(endpoint))).status).toBe(410)
  expect(send.mock.calls[0][1].headers.Authorization).toMatch(/^vapid t=/)
})
