import type { MiddlewareHandler } from 'astro'

/**
 * Keep error responses (4xx / 5xx) out of the shared route cache.
 *
 * `routeRules` in astro.config.ts match by pathname before the page runs, so
 * a 404 or transient 502 on a cached pattern (e.g. /properties/[slug]) would
 * otherwise inherit the route's maxAge and Cache-Tag headers.
 */
export const onRequest: MiddlewareHandler = async (context, next) => {
  const response = await next()
  if (context.cache?.enabled && response.status >= 400) {
    context.cache.set(false)
  }
  return response
}
