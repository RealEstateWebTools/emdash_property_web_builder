import type { SiteDetails } from './types'
import { translateBrand } from '../locale'

export interface PageMeta {
  title: string
  description: string
  canonical: string | null
  og: Record<string, string>
  twitter: Record<string, string>
  jsonLd: Record<string, unknown>
}

export function buildPageMeta(
  site: SiteDetails,
  overrides: {
    locale?: string
    title?: string
    description?: string
    canonical?: string
    image?: string
    /** Override the site name used in page titles. */
    siteTitle?: string
  } = {}
): PageMeta {
  const siteName = overrides.siteTitle ?? translateBrand(overrides.locale ?? 'en', site.company_display_name ?? site.title)
  const title = overrides.title ? `${overrides.title} | ${siteName}` : siteName
  const description = overrides.description ?? site.meta_description ?? ''
  const canonical = overrides.canonical ?? null
  const image = overrides.image ?? site.og['og:image'] ?? null

  const { 'og:url': _upstreamOgUrl, 'og:site_name': _upstreamOgSiteName, ...restOg } = site.og
  const {
    'twitter:title': _upstreamTwitterTitle,
    'twitter:description': _upstreamTwitterDescription,
    'twitter:image': _upstreamTwitterImage,
    ...restTwitter
  } = site.twitter

  return {
    title,
    description,
    canonical,
    og: {
      'og:type': 'website',
      ...restOg,
      'og:title': title,
      'og:site_name': siteName,
      ...(description ? { 'og:description': description } : {}),
      ...(canonical ? { 'og:url': canonical } : {}),
      ...(image ? { 'og:image': image } : {}),
    },
    twitter: {
      'twitter:card': image ? 'summary_large_image' : 'summary',
      ...restTwitter,
      'twitter:title': title,
      ...(description ? { 'twitter:description': description } : {}),
      ...(image ? { 'twitter:image': image } : {}),
    },
    jsonLd: site.json_ld,
  }
}
