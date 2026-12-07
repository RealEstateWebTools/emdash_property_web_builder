import type { AstroUserConfig } from 'astro'

type RouteRules = NonNullable<AstroUserConfig['routeRules']>

/**
 * Public content routes that participate in Astro route caching.
 *
 * Non-default locales (/es, /fr) are enumerated explicitly rather than using
 * a `/[lang]` wildcard so interactive routes such as `/valuation` and
 * `/[lang]/valuation`, API routes (`/api/*`), and EmDash admin/API routes
 * (`/_emdash/*`) never inherit a cache rule.
 */
const LOCALE_PREFIXES = ['', '/es', '/fr'] as const

const CONTENT_TTL = { maxAge: 300, swr: 3600 } as const
const SEARCH_TTL = { maxAge: 60, swr: 300 } as const
const FEED_TTL = { maxAge: 3600, swr: 300 } as const

const CONTENT_PATHS = [
  '/',
  '/properties',
  '/properties/[slug]',
  '/posts',
  '/posts/[slug]',
  '/pages/[slug]',
  '/areas',
  '/areas/[slug]',
  '/category/[slug]',
  '/tag/[slug]',
] as const

export function buildContentRouteRules(): RouteRules {
  const rules: RouteRules = {
    '/sitemap-properties.xml': { ...FEED_TTL },
  }

  for (const prefix of LOCALE_PREFIXES) {
    for (const path of CONTENT_PATHS) {
      const fullPath = path === '/' ? (prefix || '/') : `${prefix}${path}`
      rules[fullPath] = { ...CONTENT_TTL }
    }
    rules[`${prefix}/search`] = { ...SEARCH_TTL }
    rules[`${prefix}/rss.xml`] = { ...FEED_TTL }
  }

  return rules
}

export const CONTENT_ROUTE_RULES: RouteRules = buildContentRouteRules()
