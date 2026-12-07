import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { CONTENT_ROUTE_RULES, buildContentRouteRules } from './route-cache'

const ROOT = resolve(process.cwd())

function readSource(relativePath: string) {
  return readFileSync(resolve(ROOT, relativePath), 'utf8')
}

describe('CONTENT_ROUTE_RULES', () => {
  it('matches all public content, listing, search, and feed routes in en, es, and fr', async () => {
    const { compileCacheRoutes, matchCacheRoute } = await import(
      '../../node_modules/astro/dist/core/cache/runtime/route-matching.js'
    )
    const compiled = compileCacheRoutes(CONTENT_ROUTE_RULES, '/', 'ignore')

    const expectedCached = [
      '/',
      '/es',
      '/fr',
      '/properties',
      '/es/properties',
      '/fr/properties',
      '/properties/harbour-view-villa',
      '/es/properties/harbour-view-villa',
      '/fr/properties/harbour-view-villa',
      '/posts',
      '/es/posts',
      '/fr/posts',
      '/posts/market-update',
      '/pages/about',
      '/es/pages/about',
      '/areas',
      '/areas/harbourside',
      '/category/guides',
      '/tag/coastal',
      '/search',
      '/es/search',
      '/fr/search',
      '/sitemap-properties.xml',
      '/rss.xml',
      '/es/rss.xml',
      '/fr/rss.xml',
    ]

    for (const pathname of expectedCached) {
      const matched = matchCacheRoute(pathname, compiled)
      expect(matched, `${pathname} should match a route cache rule`).not.toBeNull()
      expect(matched?.maxAge).toBeGreaterThan(0)
    }
  })

  it('never matches interactive forms, API routes, or EmDash admin routes', async () => {
    const { compileCacheRoutes, matchCacheRoute } = await import(
      '../../node_modules/astro/dist/core/cache/runtime/route-matching.js'
    )
    const compiled = compileCacheRoutes(buildContentRouteRules(), '/', 'ignore')

    const expectedUncached = [
      '/valuation',
      '/es/valuation',
      '/fr/valuation',
      '/api/enquiries',
      '/api/auth/invite',
      '/_emdash/admin',
      '/_emdash/api/content/properties',
      '/_emdash/api/plugins/pwb-valuation/submit',
      '/robots.txt',
    ]

    for (const pathname of expectedUncached) {
      expect(matchCacheRoute(pathname, compiled), `${pathname} must not match a route cache rule`).toBeNull()
    }
  })
})

describe('Cloudflare cache provider integration', () => {
  it('emits Cloudflare-CDN-Cache-Control and Cache-Tag headers from route rule + EmDash hints', async () => {
    const { default: createProvider } = await import('@astrojs/cloudflare/cache/provider')
    const { AstroCache, applyCacheHeaders } = await import(
      '../../node_modules/astro/dist/core/cache/runtime/cache.js'
    )
    const { applyCloudflareResponseHeaders } = await import(
      '../../node_modules/@astrojs/cloudflare/dist/utils/response.js'
    )

    const provider = createProvider({})
    const cache = new AstroCache(provider)
    cache.set(CONTENT_ROUTE_RULES['/properties/[slug]'])
    cache.set({ tags: ['properties', '01JPROPERTYID'] })

    const request = new Request('https://agency.test/properties/harbour-view-villa')
    const response = new Response('<html>ok</html>', { status: 200 })
    applyCacheHeaders(cache, response, request)
    const finalRes = applyCloudflareResponseHeaders(response, [], true)

    expect(finalRes.headers.get('Cloudflare-CDN-Cache-Control')).toBe(
      'public, max-age=300, stale-while-revalidate=3600',
    )
    const tags = (finalRes.headers.get('Cache-Tag') ?? '').split(',')
    expect(tags).toEqual(expect.arrayContaining([
      'properties',
      '01JPROPERTYID',
      'astro-path:/properties/harbour-view-villa',
    ]))
  })

  it('emits Cloudflare-CDN-Cache-Control: no-store and no Cache-Tag when opted out', async () => {
    const { default: createProvider } = await import('@astrojs/cloudflare/cache/provider')
    const { AstroCache, applyCacheHeaders } = await import(
      '../../node_modules/astro/dist/core/cache/runtime/cache.js'
    )
    const { applyCloudflareResponseHeaders } = await import(
      '../../node_modules/@astrojs/cloudflare/dist/utils/response.js'
    )

    const provider = createProvider({})
    const cache = new AstroCache(provider)
    cache.set(CONTENT_ROUTE_RULES['/properties/[slug]'])
    cache.set({ tags: ['properties'] })
    cache.set(false)

    const request = new Request('https://agency.test/properties/missing-slug')
    const response = new Response('Not found', { status: 404 })
    applyCacheHeaders(cache, response, request)
    const finalRes = applyCloudflareResponseHeaders(response, [], true)

    expect(finalRes.headers.get('Cloudflare-CDN-Cache-Control')).toBe('no-store')
    expect(finalRes.headers.get('Cache-Tag')).toBeNull()
  })
})

describe('error cache opt-out middleware', () => {
  it('calls cache.set(false) for 4xx and 5xx responses', async () => {
    const { onRequest } = await import('../middleware')
    const set = vi.fn()
    const context = { cache: { enabled: true, set } } as never

    await onRequest(context, async () => new Response('Not found', { status: 404 }))
    expect(set).toHaveBeenCalledWith(false)

    set.mockClear()
    await onRequest(context, async () => new Response('Bad gateway', { status: 502 }))
    expect(set).toHaveBeenCalledWith(false)
  })

  it('leaves 200 responses untouched', async () => {
    const { onRequest } = await import('../middleware')
    const set = vi.fn()
    const context = { cache: { enabled: true, set } } as never

    await onRequest(context, async () => new Response('ok', { status: 200 }))
    expect(set).not.toHaveBeenCalled()
  })
})

describe('astro and wrangler route-cache wiring', () => {
  it('configures cacheCloudflare in astro.config.ts alongside CONTENT_ROUTE_RULES', () => {
    const astroConfig = readSource('astro.config.ts')
    expect(astroConfig).toContain('cacheCloudflare')
    expect(astroConfig).toContain('@astrojs/cloudflare/cache')
    expect(astroConfig).toContain('routeRules: CONTENT_ROUTE_RULES')
  })

  it('enables Worker cache in wrangler.jsonc and wrangler.prod.jsonc.example', () => {
    for (const file of ['wrangler.jsonc', 'wrangler.prod.jsonc.example']) {
      const content = readSource(file)
      expect(content, `${file} should enable Cloudflare Worker cache`).toMatch(/"cache":\s*\{\s*"enabled":\s*true/)
    }
  })
})
