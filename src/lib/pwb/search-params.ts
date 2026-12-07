import type { SearchParams } from './types'

function cleanParam(value: string | null): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

/**
 * Map URL query string (from the browser/Astro.url.searchParams)
 * to the shape the listing source expects.
 */
export function buildSearchParams(qs: URLSearchParams): SearchParams {
  const rawMode = cleanParam(qs.get('mode')) ?? cleanParam(qs.get('sale_or_rental'))
  const mode: 'sale' | 'rental' = rawMode === 'rental' ? 'rental' : 'sale'
  const isRent = mode === 'rental'

  return {
    sale_or_rental: mode,
    bedrooms_from: cleanParam(qs.get('bedrooms')),
    bathrooms_from: cleanParam(qs.get('bathrooms')),
    property_type: cleanParam(qs.get('type')),
    city: cleanParam(qs.get('city')),
    region: cleanParam(qs.get('region')),
    location: cleanParam(qs.get('location')),
    for_sale_price_from: isRent ? undefined : cleanParam(qs.get('price_from')),
    for_sale_price_till: isRent ? undefined : cleanParam(qs.get('price_to')),
    for_rent_price_from: isRent ? cleanParam(qs.get('price_from')) : undefined,
    for_rent_price_till: isRent ? cleanParam(qs.get('price_to')) : undefined,
    sort_by: cleanParam(qs.get('sort')),
    page: qs.get('page') ? Number(qs.get('page')) : 1,
    per_page: 12,
  }
}

/**
 * Serialise search params back to a URL query string for links and pagination.
 */
export function buildSearchUrl(params: Partial<SearchParams>): string {
  const qs = new URLSearchParams()
  if (params.sale_or_rental && params.sale_or_rental !== 'sale') qs.set('mode', params.sale_or_rental)
  if (params.bedrooms_from) qs.set('bedrooms', params.bedrooms_from)
  if (params.bathrooms_from) qs.set('bathrooms', params.bathrooms_from)
  if (params.property_type) qs.set('type', params.property_type)
  if (params.region?.trim()) qs.set('region', params.region.trim())
  if (params.city?.trim()) qs.set('city', params.city.trim())
  if (params.location?.trim()) qs.set('location', params.location.trim())
  const priceFrom = params.for_sale_price_from ?? params.for_rent_price_from
  if (priceFrom) qs.set('price_from', priceFrom)
  const priceTo = params.for_sale_price_till ?? params.for_rent_price_till
  if (priceTo) qs.set('price_to', priceTo)
  if (params.sort_by) qs.set('sort', params.sort_by)
  if (params.page && params.page > 1) qs.set('page', String(params.page))
  const str = qs.toString()
  return str ? `/properties?${str}` : '/properties'
}
