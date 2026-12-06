import { DEFAULT_LOCALE, entrySlug, localePath, translateBrand, type Locale } from './locale'
import { DEFAULT_SITE_PROFILE_SETTINGS } from './site-profile'

interface RssPostEntry {
  id: string
  data: {
    publishedAt?: Date | null
    title?: string | null
    excerpt?: string | null
  }
}

interface RssFeedMeta {
  title: string
  description: string
  language: string
}

interface BuildRssXmlInput {
  locale: Locale
  siteUrl: string
  selfPath: string
  posts: RssPostEntry[]
  siteTitle?: string
}

const FEED_DESCRIPTIONS: Record<Locale, string> = {
  en: 'Local property market insights, buying and selling guides, and neighbourhood advice.',
  es: 'Análisis del mercado inmobiliario, guías de compra y venta y consejos locales.',
  fr: 'Analyses du marché immobilier, guides d’achat et de vente et conseils locaux.',
}

const FEED_LANGUAGES: Record<Locale, string> = {
  en: 'en-us',
  es: 'es-es',
  fr: 'fr-fr',
}

const XML_ESCAPE_PATTERNS = [
  [/&/g, '&amp;'],
  [/</g, '&lt;'],
  [/>/g, '&gt;'],
  [/"/g, '&quot;'],
  [/'/g, '&apos;'],
] as const

export function getRssFeedMeta(locale: Locale, siteTitle?: string): RssFeedMeta {
  const brand = siteTitle?.trim() || DEFAULT_SITE_PROFILE_SETTINGS.brandName
  return {
    title: translateBrand(locale, brand),
    description: FEED_DESCRIPTIONS[locale] ?? FEED_DESCRIPTIONS[DEFAULT_LOCALE],
    language: FEED_LANGUAGES[locale] ?? FEED_LANGUAGES[DEFAULT_LOCALE],
  }
}

export function buildRssXml({ locale, siteUrl, selfPath, posts, siteTitle }: BuildRssXmlInput): string {
  const meta = getRssFeedMeta(locale, siteTitle)
  const homepageUrl = new URL(localePath(locale, '/'), siteUrl).href
  const feedUrl = new URL(selfPath, siteUrl).href

  const items = posts
    .map((post) => {
      if (!post.data.publishedAt) return null

      const postUrl = new URL(localePath(locale, `/posts/${entrySlug(post.id)}`), siteUrl).href
      const title = escapeXml(post.data.title || 'Untitled')
      const description = escapeXml(post.data.excerpt || '')
      const pubDate = post.data.publishedAt.toUTCString()

      return `    <item>
      <title>${title}</title>
      <link>${postUrl}</link>
      <guid isPermaLink="true">${postUrl}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${description}</description>
    </item>`
    })
    .filter(Boolean)
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(meta.title)}</title>
    <description>${escapeXml(meta.description)}</description>
    <link>${homepageUrl}</link>
    <atom:link href="${feedUrl}" rel="self" type="application/rss+xml"/>
    <language>${meta.language}</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>`
}

function escapeXml(str: string): string {
  let result = str
  for (const [pattern, replacement] of XML_ESCAPE_PATTERNS) {
    result = result.replace(pattern, replacement)
  }
  return result
}