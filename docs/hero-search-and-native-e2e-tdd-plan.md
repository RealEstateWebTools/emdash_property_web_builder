# Hero Search Wiring & Native E2E — Red-Green TDD Plan

Date: 2026-12-07  
Scope:
1. **H1 — Wire homepage hero search (`mode` + `location`) end-to-end** across URL params, native SQLite/D1 search, PWB capability gating, `SearchBar.astro`, and `IndexPage.astro`.
2. **H2 — Expand native Playwright E2E verification** (`pnpm run test:native`) for hero search, native `region`/`city` dropdown filters, and hardened `pwb-valuation` validation & admin lifecycle routes.

This plan follows strict **Red -> Green -> Refactor -> Safety Gate -> Atomic Commit** discipline: write and observe failing tests before editing production code, keep each milestone isolated, and verify before committing.

---

## Standard Verification Commands

```bash
pnpm run test:run <target-test-file>
pnpm run test:run src/docs-validation.test.ts
pnpm run check
pnpm run test:native --workers=1
pnpm run build
```

---

## Milestone H1 — Wire Homepage Hero Search (`mode` + `location`) End-to-End

### Problem Statement
`src/components/pages/IndexPage.astro` renders a homepage hero search form posting `GET /properties` with:
- `<select id="hero-mode" name="sale_or_rental">` (instead of `name="mode"`), including an empty `"All Types"` option even though `/properties` always searches either `sale` or `rental`.
- `<input id="hero-location" name="location" placeholder="Enter city or neighborhood..." />`, which `buildSearchParams()` and native search ignore completely.

As a result, choosing **Rent** or entering a city/region in the homepage hero silently drops both inputs on `/properties`.

### Design Decisions
- **URL parameters**:
  - `IndexPage.astro` submits `name="mode"` (`sale` / `rental`) and `name="location"` (trimmed free-text town/city or region).
  - `buildSearchParams()` reads `mode` with fallback to legacy `sale_or_rental` (normalising anything other than `'rental'` to `'sale'`), and maps trimmed non-empty `location` into `SearchParams.location`.
  - `PropertyIndexPage.astro` derives `mode` from `searchParams.sale_or_rental ?? 'sale'` so there is a single source of truth.
- **Native search semantics**:
  - `location` matches listings whose trimmed, Unicode case-insensitive `city` **or** `region` equals the query (using the same bound `IN (...)` variant lookup as `city` and `region`, so SQLite, D1, and in-memory `searchListings()` stay identical and SQL-injection safe).
  - `location` composes cleanly with `mode`, `city`, `region`, `property_type`, bedrooms, bathrooms, and price bounds.
- **PWB capability gating**:
  - PWB's public list API does not support location filtering, so `getListingSource()` strips `location` alongside `city` and `region` before calling `PwbClient.searchProperties()`.
- **SearchBar feedback**:
  - When `supportsLocationFilters` is true and `currentParams.location` is active, `SearchBar.astro` shows a `Location: <value>` summary chip (which also expands the filter panel and clears on `Reset filters`). Submitting explicit `region`/`city` filters from `SearchBar.astro` replaces `location` cleanly.

### Scope
- `src/lib/pwb/types.ts`
- `src/lib/pwb/search-params.ts`
- `src/lib/pwb/search-params.test.ts`
- `src/lib/listings/source.ts`
- `src/lib/listings/source.test.ts`
- `src/lib/listings/native-source.ts`
- `src/lib/listings/native-source.test.ts`
- `src/lib/listings/native-query.ts`
- `src/lib/listings/native-query.test.ts`
- `src/components/pages/IndexPage.astro`
- `src/components/pages/PropertyIndexPage.astro`
- `src/components/SearchBar.astro`
- `src/components/SearchBar.test.ts`
- `src/components/index-page-visual-conventions.test.ts`

### Red (Failing Tests First)
1. `src/lib/pwb/search-params.test.ts`:
   - `buildSearchParams()` parses & trims `location`, ignores whitespace-only values, and falls back to `sale_or_rental` when `mode` is omitted.
   - `buildSearchUrl()` serialises `location` and round-trips `mode=rental&location=Estepona` through `buildSearchParams()`.
2. `src/lib/listings/native-source.test.ts` & `src/lib/listings/native-query.test.ts`:
   - `location` matches either `city` (`marbella`, `  Marbella  `) or `region` (`málaga`, `andalucía`), returns 0 results for unknown locations or SQL-injection payloads, and maintains full parity across SQLite, Cloudflare D1, and `searchListings()`.
3. `src/lib/listings/source.test.ts`:
   - PWB mode strips `location` (alongside `city` and `region`) before calling the PWB API.
4. `src/components/index-page-visual-conventions.test.ts`:
   - `IndexPage.astro` hero form uses `name="mode"` (not `name="sale_or_rental"`) with `sale`/`rental` options and `name="location"`.
5. `src/components/SearchBar.test.ts`:
   - `SearchBar.astro` surfaces active `currentParams.location` in `summaryItems` when `supportsLocationFilters` is enabled.
6. Run targeted tests and verify **RED** (failures on every new assertion):
   ```bash
   pnpm run test:run src/lib/pwb/search-params.test.ts src/lib/listings/native-source.test.ts src/lib/listings/native-query.test.ts src/lib/listings/source.test.ts src/components/SearchBar.test.ts src/components/index-page-visual-conventions.test.ts
   ```

### Green (Minimal Implementation)
1. Add `location?: string` to `SearchParams` in `src/lib/pwb/types.ts`.
2. Update `buildSearchParams()` and `buildSearchUrl()` in `src/lib/pwb/search-params.ts` to support `location` and legacy `sale_or_rental` fallback for `mode`.
3. Strip `location` in `getListingSource()` PWB adapter (`src/lib/listings/source.ts`).
4. Implement `location` matching (`city` OR `region`, trimmed case-insensitive) in `src/lib/listings/native-source.ts` and `src/lib/listings/native-query.ts`.
5. Update `src/components/pages/IndexPage.astro` hero select from `name="sale_or_rental"` to `name="mode"` (`sale` / `rental`).
6. Update `src/components/pages/PropertyIndexPage.astro` to derive `mode` from `searchParams.sale_or_rental ?? 'sale'`.
7. Update `src/components/SearchBar.astro` `summaryItems` to display `Location: <value>` when `supportsLocationFilters && currentParams.location`.

### Refactor & Safety Gate
- Run `pnpm run check` (typecheck + full Vitest suite including `src/docs-validation.test.ts` and `src/lib/locale.test.ts`).
- Commit cleanly as an atomic commit.

---

## Milestone H2 — Native Playwright E2E Coverage

### Goal
Verify the complete native-mode user journeys in a real browser (`pnpm run test:native --workers=1`) against `seed/test/native-listings.json` (`Harbour View Villa` in Marbella/Malaga for sale, `Old Town Flat` in Malaga/Malaga for sale, `Garden Apartment to Let` in Estepona/Malaga for rent):
1. **Homepage hero search**:
   - Buy + `Marbella` → navigates to `/properties?mode=sale&location=Marbella`, shows only `Harbour View Villa` and active `Location: Marbella` filter chip.
   - Buy + `Malaga` → matches region `Malaga` and shows both sale listings (`Harbour View Villa` and `Old Town Flat`).
   - Rent + `Estepona` → navigates to `/properties?mode=rental&location=Estepona`, shows only `Garden Apartment to Let`.
2. **Native `region` & `city` SearchBar dropdowns**:
   - Visiting `/properties` renders `select[name="region"]` and `select[name="city"]`.
   - Selecting `Marbella` in `select[name="city"]` and submitting filters to `Harbour View Villa`, keeps `Marbella` selected, and shows the `Town / City: Marbella` summary chip.
   - Selecting `Malaga` in `select[name="region"]` shows both sale listings and keeps `Malaga` selected.
3. **Hardened `pwb-valuation` validation & admin lifecycle**:
   - Invalid email and invalid enum (`property_type: "castle"`) posted to `/_emdash/api/plugins/pwb-valuation/submit` return HTTP `422`.
   - Valid submission is listed via admin `GET /_emdash/api/plugins/pwb-valuation/list?limit=1` (returning `nextCursor`), transitioned via `POST /_emdash/api/plugins/pwb-valuation/status` to `reviewed`, and cleaned up via `POST /_emdash/api/plugins/pwb-valuation/delete` (followed by `404` on repeat delete).

### Scope
- `e2e/native-listings.spec.ts`
- `e2e/native-valuation.spec.ts`

### Red / Green Execution
1. Add the E2E tests in `e2e/native-listings.spec.ts` and `e2e/native-valuation.spec.ts`.
2. Run `pnpm run test:native --workers=1`.
3. If any real browser/runtime discrepancy surfaces (e.g., query-param handling, form encoding, admin auth/CSRF headers, or `<details>` toggle visibility), record the failing test first and apply the minimal fix until green.
4. Run `pnpm run check` and `pnpm run build`.
5. Commit cleanly as its own atomic commit.
