export const site = {
  name: process.env.NEXT_PUBLIC_APP_NAME ?? 'Ghormu',
  url: process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3010',
  description: 'The digital home of Ghormu village, Nepal.',
} as const

/** Where the village can be written to and followed. */
export const contactEmail = 'info@ghormu.com'

export const socialLinks = [
  { key: 'youtube', name: 'YouTube', href: 'https://www.youtube.com/@hamroghormu' },
  { key: 'tiktok', name: 'TikTok', href: 'https://www.tiktok.com/@hamroghormu' },
] as const
