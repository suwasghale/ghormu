"use client"

import { useEffect, useState } from "react"
import { apiClient } from "@/lib/api/client"

export function PushControls({locale, topics}: {locale: "ne" | "en"; topics: string[]}) {
  const ne = locale === "ne"
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>()
  const [publicKey, setPublicKey] = useState("")
  const [subscription, setSubscription] = useState<PushSubscription | null>(null)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!navigator.serviceWorker || !window.PushManager || !window.Notification) return
    let cancelled = false
    async function load() {
      const worker = await navigator.serviceWorker.ready
      if (new URL(worker.scope).pathname !== "/") return
      const current = await worker.pushManager.getSubscription()
      if (cancelled) return
      setRegistration(worker)
      setSubscription(current)
      const result = await fetch("/api/village-push", { cache: "no-store" })
      if (result.ok && !cancelled) setPublicKey((await result.json()).publicKey ?? "")
    }
    void load().catch(() => {})
    return () => { cancelled = true }
  }, [])

  if (!registration || (!publicKey && !subscription)) return null
  async function change(remove: boolean) {
    if (!registration || busy) return
    setBusy(true)
    setMessage("")
    let created: PushSubscription | undefined
    try {
      if (!subscription && await Notification.requestPermission() !== "granted") {
        setMessage(ne ? "ब्राउजरमा सूचनाको अनुमति चाहिन्छ।" : "Allow notifications in your browser settings to continue.")
        return
      }
      if (!subscription) {
        const bytes = atob(publicKey.replaceAll("-", "+").replaceAll("_", "/"))
        created = await registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: Uint8Array.from(bytes, c => c.charCodeAt(0)),
        })
      }
      const current = subscription ?? created
      if (!current) return
      const payload = {endpoint: current.endpoint, ...current.toJSON().keys, locale, topics: remove ? [] : topics}
      if (remove) {
        if (!await current.unsubscribe() && await registration.pushManager.getSubscription()) throw new Error()
        setSubscription(null)
      }
      await apiClient.post("content/alerts", payload)
      setSubscription(remove ? null : current)
      setMessage(remove ? (ne ? "सूचना बन्द भयो।" : "Notifications off.") :
        (ne ? "रोजेका विषयका सूचना सुरक्षित भए।" : "Notification topics saved."))
    } catch {
      await created?.unsubscribe().catch(() => false)
      setMessage(ne ? "परिवर्तन पुष्टि भएन। खाता र इन्टरनेट जाँच्नुहोस्।" : "Change unconfirmed. Check your sign-in and connection.")
    } finally { setBusy(false) }
  }
  return <div className="space-y-2 border-t border-border pt-3">
    <p className="text-sm">{ne ? "यो पृष्ठ बन्द हुँदा पनि सूचना पाउन खातामा प्रवेश गरी विषय रोज्नुहोस्।" :
      "Sign in and choose topics to receive notifications even when this page is closed."}</p>
    <a className="inline-block underline" href={"/login?next=" + encodeURIComponent("/" + locale + "/today")}>{ne ? "खातामा प्रवेश गर्नुहोस्" : "Sign in to Ghormu"}</a>
    <div className="flex flex-wrap gap-3">
      {publicKey && <button type="button" className="min-h-11 rounded bg-brand px-4 text-white disabled:opacity-50" disabled={busy || !topics.length} onClick={() => change(false)}>
        {subscription ? (ne ? "विषय अद्यावधिक गर्नुहोस्" : "Update notification topics") : (ne ? "सूचना खोल्नुहोस्" : "Enable notifications")}
      </button>}
      {subscription && <button type="button" className="min-h-11 underline" disabled={busy} onClick={() => change(true)}>
        {ne ? "सूचना बन्द गर्नुहोस्" : "Turn off notifications"}
      </button>}
    </div>
    <p role="status">{message}</p>
  </div>
}
