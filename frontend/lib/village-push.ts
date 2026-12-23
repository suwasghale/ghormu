import { createCipheriv, createECDH, createPrivateKey, createPublicKey, hkdfSync, randomBytes, sign } from "node:crypto"

// RFC 8291 single-record aes128gcm. Generate fresh ephemeral keys for each send.
export function encryptReport(payload: Buffer, recipient: Buffer, auth: Buffer,
  salt: Buffer = randomBytes(16), sender?: ReturnType<typeof createECDH>) {
  if (payload.length > 3993 || recipient.length !== 65 || recipient[0] !== 4 || auth.length !== 16) {
    throw new Error("Invalid push parameters")
  }
  if (!sender) {
    sender = createECDH("prime256v1")
    sender.generateKeys()
  }
  const publicKey = sender.getPublicKey()
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), recipient, publicKey])
  const secret = hkdfSync("sha256", sender.computeSecret(recipient), auth, info, 32)
  const key = hkdfSync("sha256", Buffer.from(secret), salt, "Content-Encoding: aes128gcm\0", 16)
  const nonce = hkdfSync("sha256", Buffer.from(secret), salt, "Content-Encoding: nonce\0", 12)
  const cipher = createCipheriv("aes-128-gcm", Buffer.from(key), Buffer.from(nonce))
  const header = Buffer.concat([salt, Buffer.from([0, 0, 16, 0, 65]), publicKey])
  return Buffer.concat([header, cipher.update(payload), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()])
}

export function credentials() {
  const contact = process.env.WEB_PUSH_CONTACT
  const encoded = process.env.WEB_PUSH_PRIVATE_KEY
  if (!encoded || !contact || !/^mailto:[^\s@]+@[^\s@]+$/.test(contact) || (process.env.WEB_PUSH_SECRET?.length ?? 0) < 32) return
  try {
    const key = createPrivateKey({ key: Buffer.from(encoded, "base64"), format: "der", type: "pkcs8" })
    const jwk = createPublicKey(key).export({ format: "jwk" })
    if (jwk.crv !== "P-256" || !jwk.x || !jwk.y) return
    const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]).toString("base64url")
    return { publicKey, authorization(origin: string) {
      const header = Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })).toString("base64url")
      const claims = Buffer.from(JSON.stringify({ aud: origin, exp: Math.floor(Date.now()/1000)+3600, sub: contact })).toString("base64url")
      const input = header + "." + claims
      const signature = sign("sha256", Buffer.from(input), { key, dsaEncoding: "ieee-p1363" })
      return "vapid t=" + input + "." + signature.toString("base64url") + ", k=" + publicKey
    } }
  } catch { return }
}
