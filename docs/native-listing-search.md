# Native listing search

Implemented locally on 2026-10-27. This describes the native EmDash backend;
PWB mode still delegates to the existing API client.

## Query behaviour

[The native query adapter](../src/lib/listings/native-query.ts) uses EmDash's
`getDb()` from `emdash/runtime`. This preserves the configured SQLite or D1
connection, including request-scoped database overrides. Queries target the
`ec_properties` collection table inspected in EmDash 1.3.1.

Filters, stable sorting, counts and numbered pagination run in SQL over all
published, non-trashed entries in the selected locale. The previous 1,000-entry
collection load has been removed. Sale/rental defaults, featured selection,
price bounds, bedroom/bathroom minima, free-text property-type normalisation,
and trimmed case-insensitive `city` (town/city) and `region` filters are
supported. Missing prices sort last in either direction; ties use slug and
database ID for deterministic pagination. `SearchBar.astro` exposes `region`
and `city` dropdowns (populated from mode-scoped `zones` and `localities`
facets) in native mode only; PWB mode omits those controls and strips
`city`/`region` before calling the PWB API because PWB's public list endpoint
does not support location filtering. The `listingCollection` block in
`pwb-property-embeds` also accepts optional `region` and `city` filters for
native collections and preserves them in its "view all" search link.

Only the current result page is hydrated through `getEmDashEntry()`, retaining
EmDash's image and Portable Text conversion. Detail pages query their slug
independently of search results. Missing, draft, archived, deleted, wrong-locale
and wrong-slug results are rejected. Translated entry IDs such as `es/villa`
are normalised to the public property slug `villa`.

Locale fallback remains inventory-wide: English is used only when the requested
locale has no published, non-trashed listings. A missing individual translation
or an empty filtered search does not trigger English fallback when translated
inventory exists.

Facets describe the full sale or rental inventory, independently of the current
search filters. Map markers cover every matching listing with valid coordinates,
including listings outside the current page. Marker queries select summary data
rather than full descriptions. Large map payloads remain a separate scaling
consideration.

## Caching and schema coupling

`getListingSource(locale, onCacheHint)` accepts an optional cache-hint callback.
Native queries report the `properties` collection dependency, including empty
results and locale selection; hydrated entries also forward EmDash's hints.
Property routes, homepage sections, listing blocks and the property sitemap pass
these hints to Astro's cache API when available. Data and lookup memoisation are
scoped to a source instance, not shared across requests.

This adapter relies on EmDash's collection-table layout and integer boolean
storage. Recheck it when upgrading EmDash. It uses the existing EmDash indexes,
including locale and deleted/status indexes; it creates no indexes or schema
objects during requests. Price sorting and grouped facets can still scan and sort
eligible rows. Further index tuning should use production query plans and workload
measurements.

The property sitemap now walks all pages up to the sitemaps.org 50,000-URL
protocol ceiling per `<urlset>` file instead of stopping at ten pages per mode.

## Verification

```bash
pnpm run test:run src/lib/listings/native-query.test.ts src/lib/listings/native-source.test.ts src/lib/listings/source.test.ts
pnpm run test:native --workers=1
pnpm run typecheck
pnpm run build
```

The query tests use real in-memory SQLite and compare results through the
Cloudflare D1 driver against Wrangler's local workerd/D1 runtime. They cover
inventory beyond 1,000, filters, totals, facets, map completeness, tied sorts,
locale fallback, publication visibility, independent detail lookup, error
propagation, cache hints and changes between requests. Entry hydration is mocked
in these adapter tests; the native browser suite exercises actual EmDash entry
hydration, public pages, filters, enquiries and admin-created listings.

Local verification passed the full unit suite, typechecking and the Worker build.
All 12 native browser checks passed with one worker. An initial parallel run
passed 11 checks and hit a duplicate-user constraint during dev-bypass sign-in;
serial execution avoided that test setup race. Typechecking reports two existing
hints for embed-renderer declarations and a layout `onload` expression. The build
reports its existing large-client-chunk warning.

The default local Node 22.16.0 is below this project's declared minimum. Astro
checks, the build and browser verification used the already installed Node
24.21.0, without changing the global Node selection. TypeScript is now an explicit
dev dependency so Astro's checker can resolve it without an installation prompt.
Kysely is an explicit application dependency for the SQL adapter.

## Local scale measurement

Measured on 2026-10-27 with Node 24.21.0, Astro 7.4.2, EmDash 1.3.1 and
better-sqlite3 13.0.3 on the local macOS development machine. An isolated copy of
the native browser-test database held synthetic published English sale listings
with prices, type and room counts, one town/region, no photos and no coordinates.
The developer's main database was not changed. Only EmDash's existing indexes
were present.

| Published listings | Price-sorted page SQL median | Search-page HTTP median |
| --- | --- | --- |
| 1,000 | 0.18 ms | 27 ms |
| 5,000 | 0.83 ms | 46 ms |
| 20,000 | 3.48 ms | 105 ms |

SQL timing covers the price-sorted twelve-slug page query over 30 runs, excluding
counts, facets and hydration. HTTP timing covers the complete response body for
`/properties?sort=price_asc`, including rendering, counts, facets and hydration,
over five requests after a warm-up at each size. It is development-server timing,
not browser paint timing. Direct detail URLs for the last inserted listing and
the final numbered search page returned HTTP 200 at each size; detail responses
were checked for the expected listing title.

These are local observations, not latency targets or production D1 benchmarks.
The synthetic inventory excludes the cost of large galleries and all-match map
payloads. D1 result equivalence is tested separately; remote D1 latency and
production route-cache invalidation were not measured in that local run. Remote
preview measurements follow below.

## Remote preview verification — 2026-11-02

Commit `2a51a60` passed all 519 unit tests, typechecking (zero errors, two existing
hints), the Worker build and all 12 native browser tests with one worker, using
Node 24.21.0. The build retains its existing large-client-chunk warning.

A native-mode Worker version was uploaded for preview, without routing production
traffic to it. Its alias is `native-search` on the existing Worker. Dedicated
preview resources are named `emdash-native-search-preview` (D1),
`emdash-native-search-preview-media` (R2) and
`emdash-native-search-preview-session` (KV). The database contains the default
seed, the three native listing fixtures and synthetic scale listings. Property
fixtures have no gallery images; seeded blog media files were not copied to R2.
Preview configuration and raw results are local, gitignored files under
`.tmp/native-search-preview/`; they are not deployment defaults.

Remote checks against the three listing fixtures confirmed sale/rental selection,
type and minimum-price filters, property title and description hydration,
independent missing-slug HTTP 404, and sale/rental sitemap inclusion.

Two localized requests, `/es/properties` and
`/fr/properties/harbour-view-villa`, rendered the expected English inventory but
returned **HTTP 302 with no Location header**. This is an unresolved release
issue: rendered fallback content alone is not a successful locale HTTP check.

### Remote scale observations

The isolated remote D1 database was grown incrementally to 1,000, 5,000 and
20,000 synthetic published English sale listings, retaining the three original
fixtures. Synthetic rows have prices, types, room counts and town/region fields,
but no photos or coordinates. Only existing EmDash indexes were used.

| Synthetic listings | Total published listings | Price-page SQL median | Full search HTTP median |
| --- | --- | --- | --- |
| 1,000 | 1,003 | 0.65 ms | 601 ms |
| 5,000 | 5,003 | 1.89 ms | 643 ms |
| 20,000 | 20,003 | 8.35 ms | 883 ms |

SQL medians use D1's reported execution duration for five twelve-slug,
price-ascending page queries. HTTP medians use five complete response-body reads
after a warm-up, from the development machine to the preview Worker at
`/properties?sort=price_asc`. They include network time, counts, facets, entry
hydration and server rendering. The final numbered sale page and the detail URL
for the last synthetic listing returned HTTP 200 with expected content at every
size. These measurements are observations, not latency targets; large galleries
and large all-match marker payloads remain unmeasured.

### Release prerequisites and setup findings

- Production (`emdash.propertywebbuilder.com`) now runs in native EmDash mode
  (`PWB_API_URL=""`) with `ec_properties` populated in D1 and media in R2.
- Route caching is configured in `astro.config.ts` using `cacheCloudflare()`
  from `@astrojs/cloudflare/cache` in production (and `memoryCache()` in dev)
  with explicit `routeRules` in `src/lib/route-cache.ts`, `src/middleware.ts`
  opting 4xx/5xx responses out of the shared cache, and
  `"cache": { "enabled": true }` in `wrangler.jsonc` and
  `wrangler.prod.jsonc.example`. EmDash 1.7.0's content write/publish/delete
  endpoints call `cache.invalidate({ tags })`, which dispatches to
  `cloudflare:workers` `cache.purge({ tags })`. Live checks on
  `https://emdash.propertywebbuilder.com` (2026-12-07, commit `8bb2da0`)
  confirmed edge `cf-cache-status: MISS` → `HIT` on `/properties`,
  `/properties/apartment-old-bridge-township-re-s3-13`, and
  `/sitemap-properties.xml`, and `cf-cache-status: BYPASS` on `/valuation`,
  `/es/valuation`, `/_emdash/api/setup/status`, and missing-slug 404 responses.
  An authenticated edit→purge check against a live listing remains a manual
  admin-session verification.
- Localized HTTP 302 responses are resolved: live checks on 2026-12-07 confirmed
  HTTP 200 on `/es/`, `/fr/`, `/es/properties`, `/fr/properties`,
  `/es/properties/apartment-old-bridge-township-re-s3-13`, and
  `/fr/properties/apartment-old-bridge-township-re-s3-13`, and HTTP 404 on
  missing slugs. Live queries also verified `region`, `city`, and hero
  `mode`+`location` filtering (`/properties?city=East+Brunswick`,
  `/properties?region=New+Jersey`,
  `/properties?mode=rental&location=East+Brunswick`).
- A shell `PWB_API_URL` override alone did not produce a native Worker build:
  the Cloudflare adapter reloads Wrangler/local environment values during setup.
  The successful preview used a separate Astro configuration pointing the
  adapter at a dedicated Wrangler build config, with an empty `PWB_API_URL` and
  no adjacent local environment file. The compiled backend selector was checked
  before upload.
- The existing full SQLite export previously failed on empty D1 with
  `no such table: main.media_folders`: inserts preceded referenced table creation.
  For that fixture import, all schema statements were placed before data, with
  foreign-key checks deferred until transaction completion as described in
  [Cloudflare's foreign-key documentation](https://developers.cloudflare.com/d1/sql-api/foreign-keys/).
  `scripts/export-sqlite-for-d1.mjs` and `scripts/lib/d1-sync-utils.mjs` now apply
  this ordering automatically in `full` mode (emitting `PRAGMA defer_foreign_keys = true;`,
  all `CREATE TABLE` statements, `INSERT`s, then non-FTS indexes and triggers),
  verified against both FK-enforced SQLite and local `wrangler d1 execute --local --file`.
- The property sitemap now walks past page 10 up to the sitemaps.org 50,000-URL
  protocol ceiling.
