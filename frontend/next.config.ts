import type { NextConfig } from "next";

import { mapTileOrigins } from "./config/map";

const nextConfig: NextConfig = {
  output: "standalone",

  reactStrictMode: true,

  poweredByHeader: false,

  compress: true,

  experimental: {
    // Two root layouts (public site and account screens) leave no single
    // layout for a 404; app/global-not-found.tsx renders one instead.
    globalNotFound: true,
    // Styles arrive inside the HTML instead of as separate files, so a first
    // visit on a slow connection draws the page one round trip sooner. The
    // Tailwind CSS is small (about 24 KB); most visitors come once.
    inlineCss: true,
  },

  images: {
    remotePatterns: [
      ...(process.env.MEDIA_HOST ? [{ protocol: 'https' as const, hostname: process.env.MEDIA_HOST }] : []),
      // Pictures for songs added in the admin. This server fetches them, so
      // opening the page tells YouTube nothing about the visitor.
      { protocol: 'https', hostname: 'i.ytimg.com', pathname: '/vi/**' },
    ],
    formats: ['image/avif', 'image/webp'],
    // 85 for full-screen hero photos (components/site/photo.tsx), 75 elsewhere.
    qualities: [75, 85],
  },

  async rewrites() {
    return [{ source: '/api/media/:path*', destination: `${process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:8010'}/media/:path*` }]
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders() },
      // The service worker must be re-checked on every visit, or a fixed
      // caching rule would only reach visitors after the browser's own cache
      // expired.
      { source: "/recorder/worker.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
      // Satellite and height pictures: the same address is always the same place.
      { source: "/map/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }] },
      // Administrative image previews can reference external HTTPS images.
      { source: "/admin/:path*", headers: securityHeaders({ anyImageHost: true }) },
    ];
  },
};

/** Origin of the API, so `connect-src` can name it rather than open up. */
function apiOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL;

  if (!raw) return "";

  try {
    return new URL(raw).origin;
  } catch {
    return "";
  }
}

function contentSecurityPolicy({ anyImageHost = false } = {}): string {
  const dev = process.env.NODE_ENV === "development";

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // Next streams inline RSC scripts; nonce-based CSP requires dynamic rendering.
    // 'wasm-unsafe-eval' lets the Google 3D map decode Draco-compressed
    // meshes in WebAssembly; it does not allow eval() of scripts.
    "script-src": ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", ...(dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "font-src": ["'self'", "data:"],
    "img-src": anyImageHost
      ? ["'self'", "data:", "blob:", "https:", ...(dev ? ["http:"] : [])]
      : ["'self'", "data:", "blob:", ...mapTileOrigins, ...(process.env.MEDIA_HOST ? [`https://${process.env.MEDIA_HOST}`] : [])],
    // The village map fetches its terrain and imagery tiles itself.
    "connect-src": ["'self'", apiOrigin(), ...mapTileOrigins].filter(Boolean),
    // Recordings in the collection.
    "media-src": ["'self'", ...(process.env.MEDIA_HOST ? [`https://${process.env.MEDIA_HOST}`] : [])],
    // MapLibre starts its renderer from /vendor and from blob: URLs.
    "worker-src": ["'self'", "blob:"],
    // The songs-and-dances player and films in the collection (privacy-enhanced YouTube).
    "frame-src": ["https://www.youtube-nocookie.com"],
    "frame-ancestors": ["'none'"],

    "base-uri": ["'self'"],
    "form-action": ["'self'"],

    "object-src": ["'none'"],
  };

  const policy = Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
  return dev ? policy : `${policy}; upgrade-insecure-requests`;
}

function securityHeaders({ anyImageHost = false } = {}) {
  const headers = [
    { key: "Content-Security-Policy", value: contentSecurityPolicy({ anyImageHost }) },
    { key: "X-Frame-Options", value: "DENY" },

    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "geolocation=(), microphone=(), camera=(), payment=(), usb=()",
    },
  ];

  if (process.env.NODE_ENV !== "development") {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains; preload",
    });
  }

  return headers;
}

export default nextConfig;
