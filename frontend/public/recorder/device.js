export const recorderStorage = "ghormu.ceremony-recorder.v1"
export function bytes(text) { return Uint8Array.from(atob(text), char => char.charCodeAt(0)) }
export async function readRecorder(envelope, key) {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(envelope.iv) }, key, bytes(envelope.data))
  return JSON.parse(new TextDecoder().decode(plain))
}

const enc = new TextEncoder()
export async function derive(pass, saltBytes) {
  const material = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"])
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: saltBytes, iterations: 600000, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
}

export function session(t) {
  async function api(path, body) {
    const res = await fetch("/api/proxy/" + path, {
      method: body ? "POST" : "GET", cache: "no-store", signal: AbortSignal.timeout(12000),
      headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) {
      const error = Error(res.status === 401 ? t("पोर्टलमा उही खाताबाट फेरि प्रवेश गर्नुहोस्।", "Sign in again through the portal with the original account.") :
        t("सर्भरमा अनुरोध पूरा भएन।", "The server could not complete the request.") + " (" + res.status + ")")
      error.status = res.status
      throw error
    }
    return res.json()
  }
  async function identity() {
    // Renew only once for the whole sync, before sending entries.
    try { return (await api("auth/me")).data.id }
    catch (error) {
      if (error.status !== 401) throw error
      const renewed = await fetch("/api/auth/refresh", { method: "POST", signal: AbortSignal.timeout(12000) })
      if (!renewed.ok) throw error
      return (await api("auth/me")).data.id
    }
  }
  return { api, identity }
}
