import { publicFeed } from "@/lib/api/public-feed"

export function GET(request: Request) {
  return publicFeed("transport", request)
}
