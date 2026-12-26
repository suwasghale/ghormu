// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { expect, it, vi } from "vitest"
import { apiClient } from "@/lib/api/client"
import { Backups } from "./backups"

vi.mock("./backup-file", () => ({ decryptBackup: async () => "signed-archive" }))

it("requires a preview and matching slug without sending the passphrase", async () => {
  vi.spyOn(apiClient,"get").mockResolvedValue([])
  const post = vi.spyOn(apiClient,"post").mockResolvedValueOnce({
    created:"2026-01-02T00:00:00Z",counts:{family:110},ticket:"ticket",state:"preview",
  }).mockResolvedValueOnce({state:"restore"})
  try {
    render(<QueryClientProvider client={new QueryClient()}><Backups slug="ghale" t={(_,en)=>en} /></QueryClientProvider>)
    fireEvent.click(screen.getByText("Backup and recovery"))
    const file = await screen.findByLabelText("Select .ghormu file")
    const input = new File(["binary"],"a.ghormu")
    const real = window.FormData
    const form = new real()
    form.set("file",input)
    form.set("pass","local test passphrase")
    vi.spyOn(window,"FormData").mockImplementation(function () { return form })
    fireEvent.change(file,{target:{files:[input]}})
    fireEvent.submit(file.closest("form")!)
    await screen.findByText(/Households 110/)
    expect(post).toHaveBeenCalledWith("communities/ghale/backups",{action:"preview",archive:"signed-archive"})
    form.set("confirm","another")
    fireEvent.submit(file.closest("form")!)
    await screen.findByText("Type the exact community slug.")
    expect(post).toHaveBeenCalledTimes(1)
    form.set("confirm","ghale")
    fireEvent.submit(file.closest("form")!)
    await waitFor(()=>expect(post).toHaveBeenLastCalledWith("communities/ghale/backups",{
      action:"restore",confirm:"ghale",ticket:"ticket",archive:"signed-archive",
    }))
    await screen.findByText(/Restored\. Review/)
    expect(JSON.stringify(post.mock.calls)).not.toContain("local test passphrase")
  } finally {
    vi.restoreAllMocks()
  }
})
