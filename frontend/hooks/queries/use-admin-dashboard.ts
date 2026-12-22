import { useQuery } from "@tanstack/react-query"

import { getDashboardStats } from "@/lib/api/admin/client"
import { queryKeys } from "@/lib/query/keys"

/** What is waiting and what changed last; the menu and the dashboard share one request. */
export function useAdminDashboard() {
  return useQuery({ queryKey: queryKeys.adminDashboard(), queryFn: getDashboardStats, staleTime: 15_000 })
}
