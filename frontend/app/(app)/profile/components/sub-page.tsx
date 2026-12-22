import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import ProtectedRoute from "@/components/auth/protected-route"

/** One account setting on its own page, with the way back to the rest. */
export function SubPage({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <main className="min-h-svh bg-gray-50">
        <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-8 sm:py-12">
          <Link href="/profile" className="inline-flex items-center gap-2 font-medium text-gray-700 hover:text-brand">
            <ArrowLeft aria-hidden="true" className="size-4" />
            Your account
          </Link>
          {children}
        </div>
      </main>
    </ProtectedRoute>
  )
}
