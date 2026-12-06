import { describe, expect, it } from 'vitest'

import { buildRssXml, getRssFeedMeta } from './rss'
import { DEFAULT_SITE_PROFILE_SETTINGS } from './site-profile'

describe('rss helpers', () => {
  it('returns localized real-estate feed metadata using the configured site brand', () => {
    expect(getRssFeedMeta('en')).toEqual({
      title: DEFAULT_SITE_PROFILE_SETTINGS.brandName,
      description: 'Local property market insights, buying and selling guides, and neighbourhood advice.',
      language: 'en-us',
    })

    expect(getRssFeedMeta('es', 'Harbour & Oak Realty')).toEqual({
      title: 'Harbour & Oak Realty',
      description: 'Análisis del mercado inmobiliario, guías de compra y venta y consejos locales.',
      language: 'es-es',
    })

    expect(getRssFeedMeta('fr', 'Harbour & Oak Realty')).toEqual({
      title: 'Harbour & Oak Realty',
      description: 'Analyses du marché immobilier, guides d’achat et de vente et conseils locaux.',
      language: 'fr-fr',
    })
  })

  it('builds locale-aware feed and post urls', () => {
    const xml = buildRssXml({
      locale: 'fr',
      siteTitle: 'Harbour & Oak Realty',
      siteUrl: 'https://example.com',
      selfPath: '/fr/rss.xml',
      posts: [
        {
          id: 'fr/mon-article',
          data: {
            title: 'Bonjour',
            excerpt: 'Resume',
            publishedAt: new Date('2026-04-08T12:00:00.000Z'),
          },
        },
      ],
    })

    expect(xml).toContain('<title>Harbour &amp; Oak Realty</title>')
    expect(xml).not.toContain('My Blog')
    expect(xml).not.toContain('Mon Blog')
    expect(xml).toContain('<link>https://example.com/fr/</link>')
    expect(xml).toContain('href="https://example.com/fr/rss.xml"')
    expect(xml).toContain('<link>https://example.com/fr/posts/mon-article</link>')
    expect(xml).toContain('<language>fr-fr</language>')
  })

  it('omits unpublished entries from feed items', () => {
    const xml = buildRssXml({
      locale: 'en',
      siteUrl: 'https://example.com',
      selfPath: '/rss.xml',
      posts: [
        {
          id: 'draft-post',
          data: {
            title: 'Draft',
            excerpt: 'Should not render',
            publishedAt: null,
          },
        },
      ],
    })

    expect(xml).not.toContain('<item>')
  })
})