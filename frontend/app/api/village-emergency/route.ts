import { publicFeed } from "@/lib/api/public-feed"

export function GET() {
  return publicFeed("emergency")
}
