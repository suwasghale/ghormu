import { API_BASE } from "@/lib/api/server-config"
import { backendFetch } from "@/lib/api/transport"

export async function publicFeed(feed: "proposals" | "today" | "transport" | "emergency") {
  const headers = { "Cache-Control": "no-store" }
  try {
    const response = await backendFetch(API_BASE + "/api/v1/content/" + feed + "/", {
      cache: "no-store", signal: AbortSignal.timeout(8000),
    })
    if (response.ok) return Response.json(await response.json(), { headers })
  } catch {
    // Do not substitute a previous report when verification fails.
  }
  return new Response(null, { status: 503, headers })
}
