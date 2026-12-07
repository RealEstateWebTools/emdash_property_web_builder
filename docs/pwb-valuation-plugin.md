# pwb-valuation Plugin

Release status and known limits are recorded in
[plugin release readiness](./plugin-release-readiness.md). The JSON list and
admin UI both support cursor pagination, status filtering, status updates, and
request deletion. A registry backend release still requires separating the
sandboxed backend from the native Astro frontend companion.

A property valuation request feature delivered as an EmDash plugin + Astro integration pair.
It demonstrates the **route injection** pattern described in [emdash-lms-patterns.md](./emdash-lms-patterns.md).

## What it provides

| Piece | What it does |
|---|---|
| `/valuation` page | Server-rendered form injected by the Astro integration — no file in `src/pages/` needed |
| `/_emdash/api/plugins/pwb-valuation/submit` | Public API route that validates, rate-limits, and stores form submissions |
| `/_emdash/api/plugins/pwb-valuation/list` | Admin-only cursor-paginated JSON list (`limit`, `cursor`, `status`) |
| `/_emdash/api/plugins/pwb-valuation/status` | Admin-only status update route (`new`, `reviewed`, `contacted`, `completed`, `archived`) |
| `/_emdash/api/plugins/pwb-valuation/delete` | Admin-only deletion route |
| Admin UI | Block Kit page under EmDash admin with status filters, cursor pagination, detail view, status updates, and confirmed deletion |

## Registration

Both pieces must be registered in `astro.config.mjs`:

```js
import { pwbValuationPlugin }      from 'pwb-valuation'
import { pwbValuationIntegration } from 'pwb-valuation/integration'

export default defineConfig({
  integrations: [
    pwbValuationIntegration({
      layout:          './src/layouts/BaseLayout.astro',
      pwbClientModule: './src/lib/pwb/client.js',
    }),
    emdash({
      plugins: [..., pwbValuationPlugin()],
    }),
  ],
})
```

**`pwbValuationIntegration`** is an Astro integration — it injects the `/valuation` page route
and sets up the virtual modules that let the injected page import from the host site.

**`pwbValuationPlugin`** is an EmDash plugin — it registers the API routes and admin UI.

Both are needed. The integration alone gives you a page with no backend. The plugin alone
gives you an API with no frontend.

## Integration options

| Option | Default | Description |
|---|---|---|
| `layout` | `./src/layouts/BaseLayout.astro` | Path to the host's layout component (relative to project root) |
| `pwbClientModule` | `./src/lib/pwb/client.js` | Path to the PWB client module (relative to project root) |
| `basePath` | `''` | URL prefix — set to `'/en'` for locale-prefixed routes |

## How the injected page works

The page (`src/pages/valuation.astro` inside the plugin package) cannot use relative imports
to the host site. Virtual modules bridge the gap — the Vite plugin in `integration.js` resolves
these at build time:

| Import | Resolves to |
|---|---|
| `virtual:pwb-valuation/layout` | Host's `BaseLayout.astro` |
| `virtual:pwb-valuation/pwb-client` | Host's `client.js` (re-exports `createPwbClient`) |
| `virtual:pwb-valuation/config` | `{ basePath }` serialised from integration options |

The page handles both GET (render form) and POST (forward JSON to the plugin's `submit` API
route, then redirect to `?sent=1`).

## Submit API route

`POST /_emdash/api/plugins/pwb-valuation/submit`

Public — no authentication required. EmDash pre-parses the request body into `routeCtx.input`;
**do not call `routeCtx.request.json()`** as the stream is already consumed.

### Request body (JSON)

| Field | Required | Validation | Description |
|---|---|---|---|
| `name` | Yes | Single line, max 120 chars | Requester's full name |
| `email` | Yes | Valid email syntax, max 254 chars | Requester's email address |
| `address` | Yes | Single line, max 300 chars | Property address to value |
| `phone` | No | Single line, max 40 chars | Contact phone number |
| `property_type` | No | `house`, `apartment`, `villa`, `townhouse`, `commercial`, `land`, `other` | Property type |
| `bedrooms` | No | `studio`, `1`, `2`, `3`, `4`, `5`, `6+` | Bedroom count |
| `condition` | No | `excellent`, `good`, `needs_work`, `unknown` | Property condition |
| `notes` | No | Max 2000 chars | Free-text notes |

All fields are trimmed before validation. Whitespace-only strings are treated as empty.
Logs record only the generated request `id` (never visitor email or other PII).

### Responses

| Status | Body | Meaning |
|---|---|---|
| 200 | `{ success: true, id: "..." }` | Stored successfully |
| 422 | `{ error: "..." }` | Missing required field, invalid email/enum, or exceeded length limit |
| 429 | `{ error: "..." }` | Per-client rate limit exceeded |

## Storage

Submissions are stored in the plugin's `valuations` collection, indexed by `email`, `status`,
and `createdAt`. Stored records have the shape:

```json
{
  "name": "Jane Smith",
  "email": "jane@example.com",
  "phone": "+1 555 000 0000",
  "address": "123 Main St, Marbella",
  "notes": "Three bed preferred",
  "status": "new",
  "createdAt": "2024-06-01T12:00:00.000Z"
}
```

`status` is always `"new"` on creation and can be transitioned via
`POST`/`PATCH /_emdash/api/plugins/pwb-valuation/status` or the admin UI to
`new`, `reviewed`, `contacted`, `completed`, or `archived`. Requests can be
permanently deleted via `POST`/`DELETE /_emdash/api/plugins/pwb-valuation/delete`
or the detail view's confirmed Delete action.

## Tests

Route handlers and UI-block helpers are tested in
`packages/plugins/pwb-valuation/src/sandbox-entry.test.js`.

Run them with:

```bash
pnpm run test:run packages/plugins/pwb-valuation/src/sandbox-entry.test.js
```

Coverage includes:
- `buildValuationRows`, `buildListBlocks`, and `buildDetailBlocks` — field mapping, cursor pagination metadata, stats, detail fields, and confirmed delete button
- `submit` route — happy path, whitespace trimming, PII-free logging, required fields, email format, length limits, control characters, and enum validation
- `list` route — cursor pagination (`limit`, `cursor`, `status`), `nextCursor`, and 422 validation
- `status` & `delete` routes — updates, deletions, 404s, 422s, and PII-free logging
- `admin` route — list pagination, status filtering, detail view, status transitions, deletion, and missing-item handling

## Package layout

```
packages/plugins/pwb-valuation/
├── package.json              exports: . / /sandbox / /integration / /pages/valuation
├── src/
│   ├── index.js              EmDash plugin descriptor factory
│   ├── integration.js        Astro integration (injectRoute + virtual modules)
│   ├── sandbox-entry.js      EmDash plugin runtime (routes + Block Kit admin)
│   ├── sandbox-entry.test.js Tests
│   └── pages/
│       └── valuation.astro   Injected frontend page
```
