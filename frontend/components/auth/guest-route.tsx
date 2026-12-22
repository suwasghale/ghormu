"use client"

import { ReactNode, useEffect } from "react"
import { useRouter } from "next/navigation"

import { useAuthStore } from "@/store/auth-store"

import { getDefaultRedirect } from "@/lib/auth/redirect"

type GuestRouteProps = {
  children: ReactNode
}

export default function GuestRoute({
  children,
}: GuestRouteProps) {
  const router = useRouter()

  const user = useAuthStore((state) => state.user)

  const isAuthenticated = useAuthStore(
    (state) => state.isAuthenticated,
  )

  const isLoading = useAuthStore(
    (state) => state.isLoading,
  )

  useEffect(() => {
    if (isLoading || !isAuthenticated || !user) {
      return
    }
    router.replace(getDefaultRedirect(user))
  }, [
    isLoading,
    isAuthenticated,
    user,
    router,
  ])

  // The form shows at once, without waiting for the session check: almost
  // everyone here is signed out, and the few who are not are sent on.
  if (isAuthenticated) {
    return null
  }

  return <>{children}</>
}
