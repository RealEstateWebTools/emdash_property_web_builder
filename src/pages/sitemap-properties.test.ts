/**
 * The property sitemap must list every listing. It once walked only the
 * default search mode (sale), silently leaving rentals out.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/listings/source', () => ({ getListingSource: vi.fn() }))

import { getListingSource } from '../lib/listings/source'
import type { SearchOptions } from '../lib/listings/source'
import type { SearchParams } from '../lib/pwb/types'
import { GET } from './sitemap-properties.xml'

afterEach(() => vi.unstubAllEnvs())

describe('GET /sitemap-properties.xml', () => {
  it('lists sale and rental listings once each', async () => {
    vi.stubEnv('PWB_API_URL', '') // native listings
    const searchProperties = vi.fn(async ({ sale_or_rental }: SearchParams, _options?: SearchOptions) => ({
      data: (sale_or_rental === 'rental' ? ['to-let', 'both'] : ['for-sale', 'both']).map((slug) => ({ slug })),
      meta: { total_pages: 1 },
    }))
    vi.mocked(getListingSource).mockReturnValue({ searchProperties } as never)

    const res = await GET({ url: new URL('https://agency.test/sitemap-properties.xml') } as never)
    const xml = await res.text()
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])

    expect(res.headers.get('Content-Type')).toContain('application/xml')
    // The sitemap draws no map; it must not ask for every listing's marker.
    expect(searchProperties).toHaveBeenCalledTimes(2)
    for (const call of searchProperties.mock.calls) expect(call[1]).toEqual({ markers: false })
    expect(locs.sort()).toEqual([
      'https://agency.test/properties/both',
      'https://agency.test/properties/for-sale',
      'https://agency.test/properties/to-let',
    ])
  })

  it('returns an empty sitemap rather than an error when listings are unavailable', async () => {
    vi.stubEnv('PWB_API_URL', '')
    vi.mocked(getListingSource).mockReturnValue({ searchProperties: async () => { throw new Error('db down') } } as never)

    const res = await GET({ url: new URL('https://agency.test/sitemap-properties.xml') } as never)
    expect(res.status).toBe(200)
    expect(await res.text()).not.toContain('<loc>')
    // A transient outage must not be cached as the sitemap for an hour.
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('keeps every listing when one has an unparseable updated_at', async () => {
    // new Date('garbage').toISOString() throws; that used to empty the whole sitemap.
    vi.stubEnv('PWB_API_URL', '')
    vi.mocked(getListingSource).mockReturnValue({
      searchProperties: async ({ sale_or_rental }: SearchParams) => ({
        data: sale_or_rental === 'rental' ? [] : [
          { slug: 'bad-date', updated_at: 'not a date' },
          { slug: 'good-date', updated_at: '2026-10-05T12:00:00Z' },
        ],
        meta: { total_pages: 1 },
      }),
    } as never)

    const res = await GET({ url: new URL('https://agency.test/sitemap-properties.xml') } as never)
    const xml = await res.text()

    expect(xml).toContain('<loc>https://agency.test/properties/bad-date</loc><changefreq>')
    expect(xml).toContain('<loc>https://agency.test/properties/good-date</loc><lastmod>2026-10-05</lastmod>')
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=3600')
  })

  it('walks past page 10 so inventories over 1,000 listings are included', async () => {
    vi.stubEnv('PWB_API_URL', '')
    const searchProperties = vi.fn(async ({ sale_or_rental, page = 1 }: SearchParams) => {
      if (sale_or_rental === 'rental') return { data: [], meta: { total_pages: 1 } }
      return {
        data: [{ slug: `sale-page-${page}` }],
        meta: { total_pages: 12 },
      }
    })
    vi.mocked(getListingSource).mockReturnValue({ searchProperties } as never)

    const res = await GET({ url: new URL('https://agency.test/sitemap-properties.xml') } as never)
    const xml = await res.text()
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])

    expect(locs).toContain('https://agency.test/properties/sale-page-11')
    expect(locs).toContain('https://agency.test/properties/sale-page-12')
    expect(locs).toHaveLength(12)
  })
})
