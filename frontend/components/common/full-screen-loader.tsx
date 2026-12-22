import { Loader2 } from "lucide-react"

export default function FullScreenLoader({ title = "Loading" }: { title?: string; description?: string }) {
  return (
    <main role="status" aria-live="polite" aria-busy="true" className="flex min-h-svh flex-col items-center justify-center gap-4 bg-gray-50 px-6 text-gray-700">
      <Loader2 aria-hidden="true" className="size-7 animate-spin text-brand" />
      <p>{title}</p>
    </main>
  )
}
