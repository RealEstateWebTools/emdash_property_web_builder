import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fallbackSite } from './pwb/fallback-site'
import { DEFAULT_SITE_PROFILE_SETTINGS } from './site-profile'

describe('brand identity defaults and seed consistency', () => {
  it('uses Harbour & Oak Realty in default site profile settings', () => {
    expect(DEFAULT_SITE_PROFILE_SETTINGS.brandName).toBe('Harbour & Oak Realty')
    expect(DEFAULT_SITE_PROFILE_SETTINGS.officeEmail).toBe('hello@harbouroakrealty.com')
  })

  it('uses Harbour & Oak Realty in fallback site details', () => {
    expect(fallbackSite.title).toBe('Harbour & Oak Realty')
    expect(fallbackSite.company_display_name).toBe('Harbour & Oak Realty')
  })

  it('uses Harbour & Oak Realty across seed/seed.json with no Demo Realty leftovers', () => {
    const raw = readFileSync('seed/seed.json', 'utf-8')
    const seed = JSON.parse(raw)
    expect(seed.settings?.title).toBe('Harbour & Oak Realty')
    expect(raw).not.toContain('Demo Realty')
    expect(raw).not.toContain('demorealty.com')
  })
})
