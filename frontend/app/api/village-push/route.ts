import { timingSafeEqual } from "node:crypto"
import { z } from "zod"
import { credentials, encryptReport } from "@/lib/village-push"

export function GET() {
  return Response.json({ publicKey: credentials()?.publicKey ?? null }, { headers: { "Cache-Control": "no-store" } })
}

const requestSchema = z.object({
  endpoint: z.string().max(1500).regex(/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com)\/[A-Za-z0-9_:/=-]+$/),
  p256dh: z.string().length(87), auth: z.string().length(22),
  topic: z.enum(["road","power","network","water","transport"]),
  note: z.string().max(640), locale: z.enum(["en","ne"]),
  expires: z.string(), ttl: z.number().int().positive().max(86400),
})

export async function POST(request: Request) {
  const expected = Buffer.from(process.env.WEB_PUSH_SECRET ?? "")
  const supplied = Buffer.from(request.headers.get("x-push-secret") ?? "")
  if (expected.length < 32 || supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) return new Response(null, { status: 403 })
  const config = credentials()
  if (!config) return new Response(null, { status: 503 })
  const parsed = requestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return new Response(null, { status: 400 })
  const { endpoint, auth, p256dh, ttl, ...payload } = parsed.data
  try {
    const bytes = encryptReport(Buffer.from(JSON.stringify(payload)), Buffer.from(p256dh, "base64url"), Buffer.from(auth, "base64url"))
    const response = await fetch(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Authorization: config.authorization(new URL(endpoint).origin), TTL: String(ttl),
        Topic: "ghormu-" + payload.topic, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream" },
      body: new Uint8Array(bytes),
    })
    const expired = response.status === 404 || response.status === 410
    return new Response(null, { status: expired ? 410 : response.ok ? 204 : 502 })
  } catch { return new Response(null, { status: 502 }) }
}
