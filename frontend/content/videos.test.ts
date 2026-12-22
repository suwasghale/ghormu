import { existsSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

import culture from "./culture"
import home from "./home"
import type { ArchiveItem } from "@/lib/api/content"

import { embedUrl, videoCategories, videoCategory, videos, videoText, withArchiveVideos, youtubeUrl } from "./videos"

describe("songs and dances", () => {
  it("never names the district, in any language", () => {
    const text = JSON.stringify([videos.map((video) => video.name), videoText, home.ne.songs, home.en.songs, culture.ne.songsLead, culture.en.songsLead])
    expect(text).not.toMatch(/rasuwa|रसुवा/i)
  })

  it("lists each video once, with its thumbnail and channel", () => {
    expect(new Set(videos.map((video) => video.id)).size).toBe(videos.length)
    for (const video of videos) {
      expect(existsSync(join(__dirname, "..", "assets", "videos", `${video.id}.jpg`))).toBe(true)
      expect(video.channel.url).toMatch(/^https:\/\/www\.youtube\.com\/@/)
    }
  })

  it("puts every video in a group, groups kept together in the list", () => {
    const order = videos.map(videoCategory)
    expect(order).toEqual([...order].sort((a, b) => videoCategories.indexOf(a) - videoCategories.indexOf(b)))
    // "Other" is only for films added in the admin without a theme.
    for (const category of videoCategories.filter((key) => key !== "others")) expect(order).toContain(category)
  })

  it("adds films from the admin once, under their theme", () => {
    const film = (video_id: string, theme: ArchiveItem["theme"]) =>
      ({ video_id, theme, title: "नयाँ गीत", credit: "Somebody", image_url: "" }) as ArchiveItem
    const all = withArchiveVideos([film(videos[0].id, "syabru"), film("abcdefghijk", "song"), film("lmnopqrstuv", ""), film("", "song")])

    expect(all.slice(0, videos.length)).toEqual(videos)
    expect(all.slice(videos.length).map((video) => [video.id, videoCategory(video)])).toEqual([
      ["abcdefghijk", "songs"],
      ["lmnopqrstuv", "others"],
    ])
  })

  it("plays from the privacy-enhanced player, starting where the song starts", () => {
    const later = videos.find((video) => video.id === "U6JZB13frx0")!
    expect(embedUrl(later)).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/U6JZB13frx0\?.*start=451/)
    expect(youtubeUrl(later)).toBe("https://www.youtube.com/watch?v=U6JZB13frx0&t=451s")
  })
})
