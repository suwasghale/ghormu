"use client"

import { useSyncExternalStore } from "react"

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange)
  return () => window.removeEventListener("hashchange", onChange)
}

function read() {
  try {
    return decodeURIComponent(window.location.hash.slice(1))
  } catch {
    return ""
  }
}

/**
 * The part of the address after `#`, or "" while the page is drawn on the
 * server. It lets a link point at one song, one photograph or one kind of
 * item while the page itself stays static.
 */
export function useHash(): string {
  return useSyncExternalStore(subscribe, read, () => "")
}
