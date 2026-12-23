import { afterEach, expect, it, vi } from "vitest"
import { listProjects } from "./content"

vi.mock("server-only", () => ({}))
afterEach(() => vi.unstubAllGlobals())

function page(n: number, id: string) {
  return Response.json({data:{results:[{id}],pagination:{count:2,page:n,pages:2}}})
}

it("loads all project pages for village reporting", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(page(1, "a")).mockResolvedValueOnce(page(2,"b"))
  vi.stubGlobal("fetch",fetcher)
  expect(await listProjects("en")).toEqual({items:[{id:"a"},{id:"b"}],ok:true})
  expect(new URL(fetcher.mock.calls[1][0]).searchParams.get("page")).toBe("2")
})

it("does not display a partial or duplicated total", async () => {
  for (const second of [page(2,"a"), new Response(null,{status:503})]) {
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(page(1,"a")).mockResolvedValueOnce(second))
    expect(await listProjects("ne")).toEqual({items:[],ok:false})
  }
})
