# EmDash Showcase Readiness Plan

Date: 2026-12-06  
Target submission form: `https://emdashcms.com/showcase/submit`  
Target production URL: `https://emdash.propertywebbuilder.com`  
Target brand: **Harbour & Oak Realty**  
Target runtime mode: **Native EmDash mode** (`PWB_API_URL=""`) on Cloudflare Workers, D1, R2, and KV

---

## 1. Showcase Submission Requirements

From `https://emdashcms.com/showcase/submit`:

- Maintainers manually review every submission to confirm the site is **live**, **runs on EmDash**, and is **safe for work**, and may remove listings that go offline or stop running EmDash.
- **Required fields:**
  - Site name (max 60 characters)
  - Site URL
  - Category (`Business` or `Product`)
  - Short description (1 sentence, max 160 characters)
  - Screenshot (`1440×900` or larger, 16:10, PNG/JPG/WebP, up to 5 MB)
  - Submitter name, email, and consent checkbox
- **Optional fields worth completing:**
  - Dark mode screenshot (`1440×900`, 16:10 — supported via `prefers-color-scheme: dark`)
  - *"What did you build, and why EmDash?"* (up to 1,000 characters — used to select featured showcase sites)

---

## 2. Live Audit Baseline (2026-12-06)

Auditing the live deployments surfaced the following distinct issues:

| Rank | Issue | Evidence Observed | Impact |
| --- | --- | --- | --- |
| 1 | `emdash.propertywebbuilder.com` shows 0 properties | Cloudflare same-zone 521 subrequest error when `PWB_API_URL` targets `coral-sun-91.propertywebbuilder.com` | Blocker for submitting `emdash.propertywebbuilder.com` |
| 2 | Broken/test live English About page & stale D1 content | Live `/pages/about` renders `About Pwb possssttt` with starter text (`This is emdash`), 7 of 14 posts on `/posts` are leftover blog-template posts, and `/areas` is empty | Immediate showcase rejection risk |
| 3 | Leaked/broken Open Graph, Twitter, and canonical metadata | Every page emits `og:url="https://coral-sun-91.propertywebbuilder.com/en/"`, `og:site_name="Coral Sun 91"`, `twitter:title="Home"`, no `og:image`, and no homepage `<link rel="canonical">` or `en`/`es`/`fr` `hreflang` alternates | Broken link previews and inconsistent identity |
| 4 | Leftover `"My Blog"` branding | Post pages emit `<title>... \| My Blog</title>` and `/rss.xml` emits `<title>My Blog</title>` with `"A blog about software, design, and the occasional stray thought."` | Looks like an unedited starter template |
| 5 | Missing favicon | `/favicon.ico`, `/favicon.svg`, and `/favicon.png` return 404; `BaseLayout.astro` emits no `<link rel="icon">` | Browser tab shows broken/default icon |
| 6 | Placeholder brand (`Demo Realty`) | `Demo Realty`, `hello@demorealty.com`, and live homepage title `"Find Your Dream Property here"` read like raw demo seed data | Weak presentation on the showcase grid |
| 7 | Missing Spanish & French diacritics | `src/lib/locale.ts`, `src/lib/rss.ts`, and `seed/seed.json` contain unaccented copy (`suenos`, `seleccion`, `Contactanos`, `propriete ideale`, `A propos`, `raices`, etc.) | Unpolished multilingual experience |
| 8 | Showcase features hidden from primary navigation | `/areas` and `/valuation` are not linked in the primary menu | Reviewers may miss custom collections and plugins |

---

## 3. Architectural & Product Decisions

1. **Brand identity — Harbour & Oak Realty**
   - Brand name: `Harbour & Oak Realty`
   - Office email: `hello@harbouroakrealty.com` (team emails: `sarah@harbouroakrealty.com`, `marcus@harbouroakrealty.com`)
   - Applied consistently across default site profile settings (`src/lib/site-profile.ts`), fallback site details (`src/lib/pwb/fallback-site.ts`), `seed/seed.json`, and tests/fixtures.
2. **Native EmDash production mode on `https://emdash.propertywebbuilder.com`**
   - Set `PWB_API_URL` to `""` in gitignored `wrangler.prod.jsonc` (matching `wrangler.jsonc`).
   - Eliminates the Cloudflare same-zone 521 error on `emdash.propertywebbuilder.com` and demonstrates EmDash handling listings (`properties`), search, enquiries (`enquiries`), editorial pages, area guides, blog posts, and custom plugins natively.
   - Re-seed local `data.db` cleanly from `seed/seed.json` + imported native property listings (`seed/imports/pwb-listings.json`), upload referenced media files to the production R2 bucket (`emdash-property-web-builder-media`), push to remote D1 via `pnpm run sync:prod-db --backup --force-reset`, and deploy via `pnpm run deploy:prod`.
   - Note: `wrangler.prod.jsonc` is gitignored and never committed; `wrangler.jsonc` already defaults to `PWB_API_URL: ""`.

---

## 4. Milestone Roadmap (One Discrete Issue per Commit)

Each milestone follows the Red-Green-Refactor TDD workflow detailed in [showcase-readiness-tdd-implementation.md](showcase-readiness-tdd-implementation.md) and lands as its own verified atomic commit:

- **M1 — Metadata, Open Graph, Twitter, canonical, and homepage `hreflang`**
  - Fix `buildPageMeta()` in `src/lib/pwb/site-config.ts`, `src/layouts/BaseLayout.astro`, and `src/components/pages/IndexPage.astro`.
- **M2 — Remove leftover `"My Blog"` branding from post pages and RSS feeds**
  - Update `src/components/pages/PostPage.astro`, `src/lib/rss.ts`, `src/pages/rss.xml.ts`, `src/pages/[lang]/rss.xml.ts`, and `src/lib/locale.ts`.
- **M3 — Add favicon assets and head icon links**
  - Add `public/favicon.svg` and `public/favicon.ico`, and wire `<link rel="icon">` in `src/layouts/BaseLayout.astro`.
- **M4 — Rebrand defaults, seed, and fixtures to Harbour & Oak Realty**
  - Update `src/lib/site-profile.ts`, `src/lib/pwb/fallback-site.ts`, `src/plugins/site-profile.sandbox.ts`, `seed/seed.json`, and tests.
- **M5 — Fix Spanish and French diacritics across UI translations, RSS, and seed content**
  - Correct Spanish/French copy in `src/lib/locale.ts`, `src/lib/rss.ts`, and `seed/seed.json`, and validate the seed schema.
- **M6 — Expose Areas and Valuation in primary navigation**
  - Add `Areas` (`/areas`) and `Valuation` (`/valuation`) to `seed/seed.json` primary menu and `src/lib/locale.ts` translations.
- **M7 — Native-mode production sync, deploy, live verification, and screenshots**
  - Re-seed local DB with `seed/seed.json` + native properties, sync media to R2, sync D1 (`pnpm run sync:prod-db --backup --force-reset`), set `PWB_API_URL: ""` in local gitignored `wrangler.prod.jsonc`, deploy (`pnpm run deploy:prod`), verify live routes on `https://emdash.propertywebbuilder.com`, and capture `1440×900` light and dark screenshots.

---

## 5. Risks & Rollback

- **Remote D1 reset risk:** Always pass `--backup --force-reset` to `pnpm run sync:prod-db` so a local backup file and a D1 Time Travel bookmark are recorded before any remote write. Auth/passkeys, enquiries, plugin storage, comments, logs, and environment settings are preserved automatically by the sync script.
- **R2 media gap:** Native listings store photos in EmDash's `media` table referencing `/_emdash/api/media/file/<storageKey>`. Every `storage_key` in local `data.db` must be uploaded to the production R2 bucket before verifying property images live.
- **Plugin settings override in D1:** Because `sync:prod-db` preserves `plugin:*` options in remote D1, verify whether `plugin:site-profile:settings:brand_name` (or `site:title`) on remote D1 still holds `"Demo Realty"` after sync and update it if needed so the live brand renders as **Harbour & Oak Realty**.

---

## 6. Final Submission Checklist

Verified live on `https://emdash.propertywebbuilder.com` (2026-12-07, Worker deploy from `8bb2da0`):

- [x] `https://emdash.propertywebbuilder.com/` returns HTTP 200 with Harbour & Oak Realty branding, featured sale & rental listings, working photos (0 broken images in light and dark mode), and no placeholder copy.
- [x] `/properties`, `/properties?mode=rental`, `/properties/<slug>`, `/areas`, `/valuation`, `/es/valuation`, `/posts`, `/pages/about`, `/pages/contact`, `/search`, `/es/`, `/fr/`, `/es/properties`, `/fr/properties`, `/rss.xml`, `/sitemap.xml`, `/sitemap-properties.xml`, `/favicon.svg`, and `/favicon.ico` all return HTTP 200 with clean content and metadata; unknown slugs return HTTP 404 (`cf-cache-status: BYPASS`).
- [x] `og:url`, `og:site_name`, `og:image`, `twitter:title`, `hreflang` (`en`/`es`/`fr`/`x-default`), and `<link rel="canonical">` all reference `https://emdash.propertywebbuilder.com` and **Harbour & Oak Realty**.
- [x] `/_emdash/api/setup/status` returns `{"success":true,"data":{"needsSetup":false}}`.
- [x] `1440×900` light-mode and dark-mode screenshots captured and visually verified.
- [x] All unit tests (618/618), native Playwright E2E tests (23/23), doc validation, typecheck, and production build pass cleanly.
