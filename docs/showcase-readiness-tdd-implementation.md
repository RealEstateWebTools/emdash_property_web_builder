# EmDash Showcase Readiness — Red-Green TDD Implementation Guide

Date: 2026-12-06  
Companion plan: [showcase-readiness-plan.md](showcase-readiness-plan.md)

This document defines the exact **Red -> Green -> Refactor -> Safety Gate -> Atomic Commit** execution steps for milestones **M1–M7**. Follow them strictly in order; never edit production code before seeing the new/updated test fail for the expected reason.

---

## Standard Verification Commands

```bash
pnpm run test:run <target-test-file>
pnpm run test:run
pnpm run test:run src/docs-validation.test.ts
pnpm run typecheck
pnpm run build
```

---

## Milestone M1 — Fix Open Graph, Twitter, Canonical, and Homepage `hreflang` Metadata

### Goal
Ensure every page emits accurate EmDash-origin `og:url`, `og:site_name`, `og:image`, `twitter:title`, `twitter:description`, `twitter:image`, and `<link rel="canonical">`, never leaking upstream PWB URLs or site names, and emit `en`/`es`/`fr` `hreflang` links on the homepage.

### Scope
- `src/lib/pwb/site-config.test.ts`
- `src/lib/pwb/site-config.ts`
- `src/layouts/BaseLayout.astro`
- `src/components/pages/IndexPage.astro`
- `src/localized-route-conventions.test.ts`

### Red (Failing Tests First)
1. In `src/lib/pwb/site-config.test.ts`, add tests proving `buildPageMeta()`:
   - overrides any upstream `site.og['og:url']` and `site.og['og:site_name']` with the resolved `canonical` URL and localized `siteName`;
   - sets `og:image` and `twitter:image` from an explicit `image` override (or fallback image) and sets `twitter:title` and `twitter:description` to match the page `title` and `description` (never stale `"Home"` from upstream `site.twitter`);
   - defaults `twitter:card` to `summary_large_image` when an image is present.
2. In `src/localized-route-conventions.test.ts`, assert that:
   - `BaseLayout.astro` resolves a default canonical URL from `Astro.url` and passes a default social image (`new URL('/hero-bg.png', Astro.url.origin).href`) into `buildPageMeta()`;
   - `IndexPage.astro` passes `alternateLinks` for all locales (`en`, `es`, `fr`) into `BaseLayout`.
3. Run:
   ```bash
   pnpm run test:run src/lib/pwb/site-config.test.ts src/localized-route-conventions.test.ts
   ```
   Confirm failures on the new assertions.

### Green (Minimal Implementation)
1. Extend `buildPageMeta()` options in `src/lib/pwb/site-config.ts` with optional `image?: string`, override `og:site_name`, `og:url` (when `canonical` is set), `og:image` (when `image` is set), `twitter:title`, `twitter:description`, `twitter:image`, and `twitter:card`.
2. In `src/layouts/BaseLayout.astro`, accept optional `image?: string`, default `resolvedCanonical` to `canonical ?? new URL(Astro.url.pathname, Astro.url.origin).href`, default `resolvedImage` to `image ?? new URL('/hero-bg.png', Astro.url.origin).href`, and pass both to `buildPageMeta()`.
3. In `src/components/pages/IndexPage.astro`, build `alternateLinks` across `ALL_LOCALES` and pass them to `<BaseLayout>`.

### Refactor & Safety Gate
- Run `pnpm run test:run`, `pnpm run typecheck`.
- Commit cleanly as its own atomic commit.

---

## Milestone M2 — Remove Leftover `"My Blog"` Branding from Post Pages & RSS

### Goal
Use the site's actual brand name on blog post page `<title>` tags and in localized `/rss.xml` feeds, and replace starter `"software, design, and the occasional stray thought"` feed copy with real-estate editorial copy.

### Scope
- `src/lib/rss.test.ts`
- `src/lib/rss.ts`
- `src/pages/rss.xml.ts`
- `src/pages/[lang]/rss.xml.ts`
- `src/components/pages/PostPage.astro`
- `src/localized-route-conventions.test.ts`
- `src/lib/locale.ts`
- `src/lib/locale.test.ts`
- `e2e/blog.spec.ts`

### Red (Failing Tests First)
1. Update `src/lib/rss.test.ts`:
   - `getRssFeedMeta(locale, siteTitle)` uses the provided site title (falling back to the default brand, not `"My Blog"`) and real-estate editorial descriptions in `en`, `es`, and `fr`.
   - `buildRssXml()` accepts optional `siteTitle` and emits it in `<channel><title>`.
2. Update `src/localized-route-conventions.test.ts`:
   - Assert `PostPage.astro` does **not** hardcode `"My Blog"` as `siteTitle` (inherits the site brand from `BaseLayout`).
3. Run:
   ```bash
   pnpm run test:run src/lib/rss.test.ts src/localized-route-conventions.test.ts
   ```
   Confirm failures.

### Green (Minimal Implementation)
1. Remove `siteTitle: translateBrand(locale, "My Blog")` from `src/components/pages/PostPage.astro`.
2. Update `src/lib/rss.ts` to accept `siteTitle?: string`, default to `DEFAULT_SITE_PROFILE_SETTINGS.brandName`, and replace starter blog descriptions with real-estate market & advice descriptions in `en`, `es`, and `fr` (with proper diacritics).
3. In `src/pages/rss.xml.ts` and `src/pages/[lang]/rss.xml.ts`, load the site profile/site title from `readSiteProfileSettingsFromDb(locals.emdash?.db)` (or `loadSiteDetails`) and pass `siteTitle` to `buildRssXml()`.
4. Update `e2e/blog.spec.ts` expectation to match the site brand instead of `My Blog`.

### Refactor & Safety Gate
- Run `pnpm run test:run`, `pnpm run typecheck`.
- Commit cleanly as its own atomic commit.

---

## Milestone M3 — Add Favicon Assets and Head Links

### Goal
Serve crisp favicon assets at `/favicon.svg` and `/favicon.ico` (eliminating 404s) and declare `<link rel="icon">` tags in `BaseLayout.astro`.

### Scope
- `src/components/site-chrome-conventions.test.ts`
- `src/layouts/BaseLayout.astro`
- `public/favicon.svg`
- `public/favicon.ico`

### Red (Failing Tests First)
1. Add assertions in `src/components/site-chrome-conventions.test.ts` verifying:
   - `public/favicon.svg` and `public/favicon.ico` exist and are non-empty;
   - `src/layouts/BaseLayout.astro` declares `<link rel="icon" type="image/svg+xml" href="/favicon.svg" />` and `<link rel="icon" href="/favicon.ico" sizes="any" />`.
2. Run:
   ```bash
   pnpm run test:run src/components/site-chrome-conventions.test.ts
   ```
   Confirm failures.

### Green (Minimal Implementation)
1. Create a clean architectural/monogram `public/favicon.svg` matching the site palette (`#16354c` deep navy + `#b98a4e` warm brass accent).
2. Generate a valid 32×32 `public/favicon.ico` matching the monogram.
3. Add the `<link rel="icon">` tags to `<head>` in `src/layouts/BaseLayout.astro`.

### Refactor & Safety Gate
- Run `pnpm run test:run`, `pnpm run typecheck`.
- Commit cleanly as its own atomic commit.

---

## Milestone M4 — Rebrand Defaults, Seed, and Fixtures to Harbour & Oak Realty

### Goal
Replace placeholder `"Demo Realty"` / `demorealty.com` brand defaults and seed content with **Harbour & Oak Realty** (`harbouroakrealty.com`).

### Scope
- `src/lib/site-profile.ts`
- `src/lib/pwb/fallback-site.ts`
- `src/plugins/site-profile.sandbox.ts`
- `seed/seed.json`
- `src/test/fixtures/site-details.json`
- `src/lib/pwb/site-config.test.ts`
- `src/lib/pwb/client.test.ts`
- `src/lib/page-loaders.test.ts`
- `src/lib/site-launch-checklist.test.ts`
- `src/lib/d1-sync-utils.test.ts`
- `e2e/native-listings.spec.ts`

### Red (Failing Tests First)
1. Add/update unit tests asserting:
   - `DEFAULT_SITE_PROFILE_SETTINGS.brandName === 'Harbour & Oak Realty'` and `officeEmail === 'hello@harbouroakrealty.com'`;
   - `fallbackSite.title === 'Harbour & Oak Realty'`;
   - `seed/seed.json` `settings.title === 'Harbour & Oak Realty'` and contains zero occurrences of `Demo Realty` or `demorealty.com`.
2. Run targeted tests and confirm failures.

### Green (Minimal Implementation)
1. Update `DEFAULT_SITE_PROFILE_SETTINGS` in `src/lib/site-profile.ts`, `fallbackSite` in `src/lib/pwb/fallback-site.ts`, and placeholders in `src/plugins/site-profile.sandbox.ts`.
2. Update `seed/seed.json` settings, team emails, about page, and homepage blocks from `Demo Realty` / `demorealty.com` to `Harbour & Oak Realty` / `harbouroakrealty.com`.
3. Update unit/E2E fixtures and assertions that previously expected `Demo Realty`.
4. Validate `seed/seed.json`:
   ```bash
   npx emdash seed seed/seed.json --validate
   ```

### Refactor & Safety Gate
- Run `pnpm run test:run`, `pnpm run typecheck`.
- Commit cleanly as its own atomic commit.

---

## Milestone M5 — Fix Spanish & French Diacritics Across UI Translations and Seed Content

### Goal
Restore proper Spanish (`á, é, í, ó, ú, ñ, ¿, ¡`) and French (`à, â, é, è, ê, î, ô, ç, ’`) diacritics across `src/lib/locale.ts` and `seed/seed.json` so multilingual routes read naturally.

### Scope
- `src/lib/locale.test.ts`
- `src/lib/locale.ts`
- `seed/seed.json`
- `src/localized-route-conventions.test.ts`

### Red (Failing Tests First)
1. Add tests in `src/lib/locale.test.ts` checking key Spanish and French labels use proper diacritics (`Artículos`, `Contáctanos`, `Búsqueda`, `Baños`, `Dirección`, `Teléfono`, `Propiedades en alquiler`, `À propos`, `Biens à vendre`, `Biens à louer`, `Téléphone`, `Recherche Immobilière`, etc.) and checking `seed/seed.json` Spanish/French page & post titles use proper diacritics (`Encuentra la propiedad de tus sueños`, `Trouvez la propriété idéale`, `Guía para comprar tu primera vivienda`, `À propos`, `Contáctanos`).
2. Run:
   ```bash
   pnpm run test:run src/lib/locale.test.ts src/localized-route-conventions.test.ts
   ```
   Confirm failures.

### Green (Minimal Implementation)
1. Fix all unaccented Spanish and French strings in `UI_TRANSLATIONS` and `BRAND_TRANSLATIONS` in `src/lib/locale.ts` (and align `src/localized-route-conventions.test.ts` expectation for `'Recherche Immobilière'`).
2. Fix all unaccented Spanish and French titles, headings, and body copy in `seed/seed.json`.
3. Validate `seed/seed.json`:
   ```bash
   npx emdash seed seed/seed.json --validate
   ```

### Refactor & Safety Gate
- Run `pnpm run test:run`, `pnpm run typecheck`.
- Commit cleanly as its own atomic commit.

---

## Milestone M6 — Expose Areas & Valuation in Primary Navigation

### Goal
Make custom EmDash collections (`/areas`) and the valuation plugin (`/valuation`) immediately discoverable from the header and footer navigation across all locales.

### Scope
- `src/components/site-chrome-conventions.test.ts`
- `src/lib/locale.test.ts`
- `src/lib/locale.ts`
- `seed/seed.json`

### Red (Failing Tests First)
1. Add tests asserting:
   - `seed/seed.json` `primary` menu includes `/areas` (`Areas`) and `/valuation` (`Valuation`);
   - `translateLabel('es', 'Areas')`, `translateLabel('fr', 'Areas')`, `translateLabel('es', 'Valuation')`, and `translateLabel('fr', 'Valuation')` return proper localized labels (`Zonas`, `Quartiers`, `Valoración`, `Estimation`).
2. Run:
   ```bash
   pnpm run test:run src/components/site-chrome-conventions.test.ts src/lib/locale.test.ts
   ```
   Confirm failures.

### Green (Minimal Implementation)
1. Add `Areas` (`/areas`) and `Valuation` (`/valuation`) items to the `primary` menu in `seed/seed.json`.
2. Add Spanish and French translations for `Areas` and `Valuation` in `src/lib/locale.ts`.
3. Validate `seed/seed.json`.

### Refactor & Safety Gate
- Run `pnpm run test:run`, `pnpm run typecheck`.
- Commit cleanly as its own atomic commit.

---

## Milestone M7 — Switch Production to Native EmDash Mode, Sync D1 + R2, Deploy, Verify & Capture Screenshots

### Goal
Run `https://emdash.propertywebbuilder.com` natively on EmDash with **Harbour & Oak Realty** branding, clean editorial/area/property content, synced R2 photos, zero 404s, verified live metadata, and ready-to-upload `1440×900` light & dark screenshots.

### Execution Steps
1. **Fresh local seed (editorial + native properties):**
   - Reset and seed local `data.db` from `seed/seed.json` (`pnpm run reset` or fresh `data.db` + `pnpm run seed`), then apply `seed/imports/pwb-listings.json` (`npx emdash seed seed/imports/pwb-listings.json`) so all 6 properties (3 sale + 3 rental) and their media rows exist cleanly in local `data.db` + `./uploads`.
2. **Switch gitignored `wrangler.prod.jsonc` to native mode:**
   - Set `"PWB_API_URL": ""` in local `wrangler.prod.jsonc` (gitignored).
3. **Sync local media to production R2:**
   - Query `storage_key` and `mime_type` from local `data.db`'s `media` table and upload each file from `./uploads/<storage_key>` to R2 bucket `emdash-property-web-builder-media` using `wrangler r2 object put --remote --config wrangler.prod.jsonc`.
4. **Sync local SQLite database to remote D1 (with backup + Time Travel bookmark):**
   ```bash
   pnpm run sync:prod-db --backup --force-reset
   ```
   - Verify remote `options` table does not hold stale `"Demo Realty"` / `hello@demorealty.com` values under `plugin:site-profile:*` (since `sync:prod-db` preserves plugin settings); update them to **Harbour & Oak Realty** if present.
5. **Build and deploy to Cloudflare Workers:**
   ```bash
   pnpm run deploy:prod
   ```
6. **Live verification on `https://emdash.propertywebbuilder.com`:**
   - Verify HTTP 200 and clean content/images/metadata on `/`, `/properties`, `/properties?mode=rental`, a property detail page, `/areas`, `/areas/east-brunswick`, `/valuation`, `/posts`, `/posts/making-an-offer`, `/pages/about`, `/pages/contact`, `/search`, `/es/`, `/fr/`, `/rss.xml`, `/sitemap.xml`, `/sitemap-properties.xml`, `/favicon.svg`, `/favicon.ico`, and `/_emdash/api/setup/status` (`needsSetup: false`).
7. **Capture `1440×900` light and dark screenshots:**
   - Use Playwright against `https://emdash.propertywebbuilder.com/` at `1440×900` viewport with `colorScheme: 'light'` and `colorScheme: 'dark'` to save crisp PNG screenshots for the showcase submission form.
