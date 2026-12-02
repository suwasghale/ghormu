import type { MetadataRoute } from "next"

/**
 * Lets visitors add Ghormu to their phone's home screen and open it like an
 * app: its own icon, its own window, no browser bars. Icons come from the
 * logo's favicon package (RealFaviconGenerator, kept in brand/). Nepali first, as on the site; `/` then sends each
 * visitor to the language they last chose.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "घोर्मु · Ghormu",
    short_name: "घोर्मु",
    description: "घोर्मु गाउँको वेबसाइट · Ghormu village website",
    lang: "ne",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1d5c45",
    categories: ["travel", "news", "social"],
    // The logo on a white square with room around it, so phones that crop
    // icons to a circle or squircle ("maskable") keep all of it.
    icons: [
      { src: "/icons/web-app-manifest-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/web-app-manifest-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/web-app-manifest-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
