import type { APIRoute } from 'astro'
import { getEmDashCollection } from 'emdash'

import { buildRssXml } from '../../lib/rss'
import { localePath, validateLocale } from '../../lib/locale'
import { readSiteProfileSettingsFromDb } from '../../lib/site-profile'

export const GET: APIRoute = async ({ locals, params, site, url, cache }) => {
  const locale = validateLocale(params.lang)
  if (!locale) {
    return new Response('Not Found', { status: 404 })
  }

  const siteUrl = site?.toString() || url.origin
  const siteProfile = await readSiteProfileSettingsFromDb(locals.emdash?.db)
  const { entries: posts, cacheHint } = await getEmDashCollection('posts', {
    locale,
    orderBy: { published_at: 'desc' },
    limit: 20,
  })
  if (cacheHint) cache?.set(cacheHint)

  const rss = buildRssXml({
    locale,
    siteUrl,
    selfPath: localePath(locale, '/rss.xml'),
    posts,
    siteTitle: siteProfile.brandName,
  })

  return new Response(rss, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}