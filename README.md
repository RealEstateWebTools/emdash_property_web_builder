# EmDash Property Web Builder

An estate agency website built with [EmDash](https://github.com/emdash-cms/emdash) and
[Property Web Builder](https://github.com/etewiah/property_web_builder),
deployed on Cloudflare Workers.

Property listings, search, and enquiries can run natively on EmDash or connect to a
PWB Rails backend. Editorial pages, blog content, admin UI, and editor workflows always
come from EmDash.

## Demo

Live demo deployment:

- [emdash-property-web-builder.etewiah.workers.dev](https://emdash-property-web-builder.etewiah.workers.dev/)

## What This Repo Includes

- property search and detail pages powered by native EmDash listings or a PWB backend
- EmDash-managed CMS pages, blog content, and area/lifestyle landing pages
- multilingual routing (`en`, `es`, `fr`)
- EmDash admin UI for content editing
- workspace plugins: `pwb-properties` (PWB admin browser), `pwb-property-embeds` (live listings in rich text), `pwb-page-parts` (merchandising blocks), and `pwb-valuation` (`/valuation` lead flow)
- site plugins in `src/plugins/` for theming (`pwb-theme`), site profile, Resend email transport, lead reports, and native listing defaults
- MCP support via EmDash for AI-assisted workflows
- Cloudflare Workers deployment with D1, R2, and KV sessions

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/RealEstateWebTools/emdash_property_web_builder)

## Architecture

- **Frontend:** Astro
- **CMS/admin:** EmDash
- **Listings backend:** Optional Property Web Builder (Rails API), or native EmDash `properties` collection when `PWB_API_URL` is unset
- **Production runtime:** Cloudflare Workers
- **Production database:** Cloudflare D1
- **Production media storage:** Cloudflare R2
- **Production sessions:** Cloudflare KV (`SESSION`)
- **Local database:** SQLite (`./data.db`)
- **Local media storage:** filesystem (`./uploads`)

How data ownership works:

- When `PWB_API_URL` is set, PWB is the source of truth for listings, property search, and enquiries
- When `PWB_API_URL` is unset or blank, EmDash handles listings (`properties`), DB-backed search, and enquiries (`enquiries`) natively
- In both modes, EmDash is the source of truth for editorial content, media, and admin workflows

## Main Routes

| Route | Purpose |
|---|---|
| `/` | Homepage |
| `/properties` | Property search |
| `/properties/:slug` | Property detail |
| `/areas`, `/areas/:slug` | Area and lifestyle landing pages |
| `/valuation` | Property valuation request form (`pwb-valuation`) |
| `/posts`, `/posts/:slug` | Blog archive and post detail |
| `/category/:slug`, `/tag/:slug` | Blog taxonomy archives |
| `/pages/:slug` | CMS page |
| `/search` | Site-wide search |
| `/sitemap-properties.xml`, `/rss.xml` | Property sitemap and RSS feed |
| `/_emdash/admin` | EmDash admin |
| `/_emdash/api/mcp` | EmDash MCP endpoint |

Public routes are also available in Spanish and French under `/es/...` and `/fr/...` (`en` is the unprefixed default locale).

## Local Development

### Prerequisites

- Node.js 26.8.1+ (pinned in `.tool-versions`; asdf and CI both read it)
- pnpm 10.28.0 (the version pinned in `package.json`)
- optionally, a running PWB backend; native EmDash listings work without it

### Setup

```bash
pnpm install
cp .env.example .env
```

`.env.example` sets `PWB_API_URL=http://localhost:3000` by default to point at a local PWB backend:

```bash
PWB_API_URL=http://localhost:3000
```

To run entirely on EmDash without PWB, remove or blank out `PWB_API_URL` in `.env`: listings
then come from the EmDash `properties` collection (import them from PWB with
`pnpm import:pwb-listings`). See [docs/pwb-optional.md](docs/pwb-optional.md).

Seed the local database:

```bash
pnpm seed
```

(`pnpm seed` runs the default `full` profile; `pnpm seed:minimal`, `pnpm seed:pre-launch`,
`pnpm seed:schema`, and `npx emdash seed seed/seed.json` are also available.)

### Start the app

Preferred development command:

```bash
pnpm dev
```

This wrapper starts `astro dev` and opens the dev-bypass admin URL
automatically.

Important local URLs:

- site: [http://localhost:4321](http://localhost:4321)
- admin: [http://localhost:4321/_emdash/admin](http://localhost:4321/_emdash/admin)
- admin bypass: [http://localhost:4321/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin](http://localhost:4321/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin)

If you want the plain Astro dev server without the wrapper, you can also run:

```bash
npx astro dev
```

That runs on port `4321` by default.

## Common Commands

```bash
pnpm dev                  # wrapper around astro dev on port 4321
npx astro dev             # plain dev server (no browser auto-open)
pnpm seed                 # seed local DB with the default profile
pnpm seed:schema          # sync collection/field schema changes into existing DB
pnpm import:pwb-listings  # import listings from a PWB site into EmDash
pnpm export:d1-sql
pnpm sync:prod-db
pnpm reset:admin-access
pnpm check                # astro check + vitest run
pnpm lint                 # biome lint
pnpm test
pnpm test:run
pnpm test:e2e             # Playwright against a running dev server
pnpm test:visual          # mocked-PWB visual regression suite
pnpm test:native          # native-mode (no PWB) e2e suite
pnpm build
pnpm run deploy           # wrangler deploy (uses wrangler.jsonc)
pnpm run deploy:prod      # astro build + wrangler deploy --config wrangler.prod.jsonc
```

## Current Plugin Work

This repo now contains several PWB-related plugin efforts:

- [docs/plugin-release-readiness.md](docs/plugin-release-readiness.md)
  Directory eligibility, release blockers, verification evidence, and preparation plan.

- [docs/pwb-properties-plugin.md](docs/pwb-properties-plugin.md)
  Read-only PWB properties admin plugin.
- [docs/pwb-properties-plugin-write-capable.md](docs/pwb-properties-plugin-write-capable.md)
  Planned write-capable architecture for listing editing.
- [docs/pwb-properties-content-embedding.md](docs/pwb-properties-content-embedding.md)
  Property embedding inside Portable Text content.
- [docs/pwb-page-parts-implementation.md](docs/pwb-page-parts-implementation.md)
  Portable Text merchandising blocks (`pwb-page-parts`).
- [docs/pwb-valuation-plugin.md](docs/pwb-valuation-plugin.md)
  Valuation plugin work.

## EmDash Patch Workflow

This repository no longer patches `emdash`. Until 1.7.0 it carried a local `pnpm`
patch that kept Portable Text plugin block keys through inline-editor saves and
made recent-post links locale-aware; EmDash 1.7.0 does both upstream.

Tests in `src/lib/pwb-property-embed-roundtrip.test.ts` check the installed
EmDash still behaves that way. History and what to do if a fix regresses:

- [docs/emdash-plugin-block-attr-patch.md](docs/emdash-plugin-block-attr-patch.md)

## Deployment

### One-click deploy

Use the Cloudflare deploy button above.

To use a PWB backend, set `PWB_API_URL` in the `vars` of your Wrangler config
and rebuild. Leave it empty for native EmDash listings. The value is read at
build time and compiled into the Worker, so a runtime
`wrangler secret put PWB_API_URL` does not switch the backend.

[wrangler.jsonc](wrangler.jsonc) is a committed public template with placeholder resource IDs —
do not commit real account IDs or secrets there. For deployments from a local checkout, copy
[wrangler.prod.jsonc.example](wrangler.prod.jsonc.example) to `wrangler.prod.jsonc` (gitignored)
and fill in your real D1 and R2 resources.

### Manual deploy

With `wrangler.prod.jsonc` configured:

```bash
pnpm run deploy:prod
```

Or, if deploying directly with `wrangler.jsonc`:

```bash
pnpm build
pnpm run deploy
```

If you need to push the local SQLite CMS database into remote D1, use the repo script
(defaults to `--config wrangler.prod.jsonc`):

```bash
pnpm sync:prod-db
```

For a preview without making changes:

```bash
pnpm sync:prod-db --dry-run
```

Recommended "replace remote content with local content" flow:

```bash
pnpm sync:prod-db --backup --force-reset
```

That will:

- back up the current remote D1 database and record a D1 Time Travel restore bookmark first
- preserve production-owned data (auth/passkeys, enquiries, plugin storage, comments, logs, and environment settings)
- reset and import local content data into the existing remote schema in one D1 import

If production admin access is lost because passkey state no longer matches the deployed DB, use
(also defaults to `--config wrangler.prod.jsonc`):

```bash
pnpm reset:admin-access
```

That backs up the remote auth/setup tables, clears admin login state (deleting all rows in the
affected auth tables, including all rows in `users`), and reopens the setup flow at:

- [https://emdash-property-web-builder.etewiah.workers.dev/_emdash/admin/setup](https://emdash-property-web-builder.etewiah.workers.dev/_emdash/admin/setup)

For production deploys, also review:

- `DB` D1 binding
- `MEDIA` R2 binding
- `SESSION` KV binding
- optional `PWB_API_URL` build-time var in Wrangler `vars` (leave empty for native EmDash listings)
- optional `PUBLIC_PALETTE` theme var

## Key Docs

- [docs/development-guide.md](docs/development-guide.md)
- [docs/architecture.md](docs/architecture.md)
- [docs/pwb-optional.md](docs/pwb-optional.md)
- [docs/native-listing-search.md](docs/native-listing-search.md)
- [docs/troubleshooting.md](docs/troubleshooting.md)
- [docs/admin-access-recovery.md](docs/admin-access-recovery.md)
- [docs/remote-content-and-mcp.md](docs/remote-content-and-mcp.md)
- [docs/product-roadmap.md](docs/product-roadmap.md)

## Notes

- changes to plugin registration or `astro.config.ts` usually require a full dev server restart
- `emdash-env.d.ts` is generated
- with `PWB_API_URL` set, PWB must be reachable for live property pages and property embeds to resolve fully; without it, listings come from EmDash ([docs/pwb-optional.md](docs/pwb-optional.md))
