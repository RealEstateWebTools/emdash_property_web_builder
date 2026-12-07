# pwb-valuation

EmDash plugin — property valuation request form with admin review UI.

## What it does

- Injects a `/valuation` page (Astro component) into the site with a multi-field valuation request form.
- Stores submitted requests in EmDash plugin storage (`ctx.storage.valuations`).
- Provides an **admin review table** (name, email, address, type, bedrooms, condition, status, submission time) under **Admin → Plugins → pwb-valuation**.
- Exposes a JSON list endpoint at `/_emdash/api/plugins/pwb-valuation/list` for external integrations.

## Form fields

| Field | Type | Required |
|-------|------|----------|
| Name | text | yes |
| Email | email | yes |
| Phone | tel | no |
| Address | text | yes |
| Property type | select (house / apartment / villa / townhouse / commercial / land / other) | no |
| Bedrooms | select (studio / 1 / 2 / 3 / 4 / 5 / 6+) | no |
| Condition | select (excellent / good / needs work / unknown) | no |
| Notes | textarea | no |

## API routes

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/_emdash/api/plugins/pwb-valuation/submit` | public | Validate, rate-limit, and store a valuation request |
| GET | `/_emdash/api/plugins/pwb-valuation/list` | admin | Cursor-paginated JSON list (`limit`, `cursor`, `status`) |
| POST / PATCH | `/_emdash/api/plugins/pwb-valuation/status` | admin | Update request status (`new`, `reviewed`, `contacted`, `completed`, `archived`) |
| POST / DELETE | `/_emdash/api/plugins/pwb-valuation/delete` | admin | Permanently delete a request by `id` |
| POST | `/_emdash/api/plugins/pwb-valuation/admin` | admin | Block Kit admin UI handler (list, pagination, filters, detail, status, delete) |

## PortableText block

The separate **`pwb-page-parts`** plugin registers the **`pwb-valuation-cta`** block type for use in page content. The block renders a styled valuation CTA with configurable heading, body copy, and button label, linking to the `/valuation` page.

## Registration

```js
// astro.config.ts
import { pwbValuationPlugin } from 'pwb-valuation'
import { pwbValuationIntegration } from 'pwb-valuation/integration'

// Astro integration — injects the /valuation page
pwbValuationIntegration({
  layout: './src/layouts/BaseLayout.astro',
  pwbClientModule: './src/lib/pwb/client.js',
  // Optional: exports loadSiteDetails(locale). Needed on sites without PWB.
  siteDetailsModule: './src/lib/site-details.ts',
  // Optional: header for the visitor's address when the page calls the
  // submit route in-process. Add the same name to emdash({ trustedProxyHeaders }).
  clientIpHeader: 'x-pwb-client-ip',
})

// EmDash plugin — registers routes and admin UI
emdash({
  plugins: [pwbValuationPlugin(), ...],
})
```

The backend descriptor uses `standard` format and runs in this site's trusted
`emdash({ plugins: [...] })` array. `bundledPlugins` is only a local variable.
Supports EmDash `^1.1.0`. A future registry release must separate the sandboxed
backend from the native Astro integration: registry installation cannot inject
the `/valuation` page. The integration requires a host layout accepting `site`
and `title`, and either a `siteDetailsModule` exporting `loadSiteDetails(locale)`
or a `pwbClientModule` exporting `createPwbClient()` whose client supplies
`getSiteDetails()` (PWB required). No standalone release has been verified.

Known release gaps: spam control is a per-client throttle only (5 submissions
per 10 minutes; no honeypot or challenge), and a registry release still requires
a manifest and separating the sandboxed backend from the native Astro
integration. See the [readiness report](../../../docs/plugin-release-readiness.md).

## Seed example

The `/valuation` page is automatically injected and requires no seed entry. To link to it from a page, use the valuation CTA block in `pwb-page-parts`:

```json
{
  "type": "pwb-valuation-cta",
  "eyebrow": "Free valuation",
  "heading": "What is your property worth?",
  "body": "Get an expert estimate in 24 hours.",
  "buttonLabel": "Request valuation"
}
```
