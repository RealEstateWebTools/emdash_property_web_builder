# EmDash CLI Device Flow Patch

This repository previously carried a local patch against `emdash@0.1.0` that fixed
the OAuth Device Flow login when connecting the CLI to a remote EmDash instance.
The project now uses `emdash@0.10.0`, where the `login` command unwraps the
server's `data` envelope directly, so this fix is no longer part of the active
patch file.

Without this patch, `npx emdash login --url <remote>` prints `undefined` for both
the browser URL and the device code, then times out immediately — making it impossible
to authenticate against a deployed instance.

## Symptom

```
✔ Connected to EmDash
ℹ Open your browser to:
  undefined
ℹ Enter code: undefined
◐ Waiting for authorization...
ERROR  Device code expired (timeout). Please try again.
```

## Root Cause

The EmDash server's device authorization endpoint (`/_emdash/api/oauth/device/code`)
wraps its response in a `data` envelope:

```json
{
  "data": {
    "device_code": "TXXuNW-v_KKtdb5A3Jtpo37qPbofZfesirgBMJw_Pz0",
    "user_code": "CEFJ-2NV8",
    "verification_uri": "https://my-site.workers.dev/_emdash/admin/device",
    "expires_in": 900,
    "interval": 5
  }
}
```

The CLI (`dist/cli/index.mjs`) parsed the response and accessed fields directly:

```js
const deviceCode = await codeRes.json();
// deviceCode.verification_uri → undefined (it's at deviceCode.data.verification_uri)
// deviceCode.user_code        → undefined
// deviceCode.device_code      → undefined
```

Because `deviceCode.verification_uri` was `undefined`, the browser was never opened,
no code was displayed, and the polling loop timed out immediately.

## The Fix

Two changes in `dist/cli/index.mjs` at the `loginCommand` handler:

**1. Unwrap the `data` envelope** before accessing device flow fields, with a fallback
for any future server version that returns a flat response:

```js
const _deviceCodeRaw = await codeRes.json();
const deviceCode = _deviceCodeRaw.data || _deviceCodeRaw;
```

**2. Add `scope: "admin"`** to the device code request body. Without it the server
issues a token with no scopes, causing all subsequent CLI commands to fail with
permission errors:

```js
body: JSON.stringify({ client_id: "emdash-cli", scope: "admin" })
```

Both issues are tracked in upstream PR emdash-cms/emdash#72.

## What The Patch Changes

The patch currently affects two files inside the `emdash` package:

| File | Change |
|------|--------|
| `dist/cli/index.mjs` | Unwrap `data` envelope from device authorization response |
| `src/components/InlinePortableTextEditor.tsx` | Portable Text plugin block attr preservation (separate concern, see `emdash-plugin-block-attr-patch.md`) |

## How To Reproduce The Patch

The historical patch was tracked using pnpm's patched dependency workflow:

- patch file: `patches/emdash@0.1.0.patch`
- package wiring: `package.json` (`pnpm.patchedDependencies`)
- lockfile wiring: `pnpm-lock.yaml`

There is no active patch as of `emdash@1.7.0`: the inline-editor block key and
RecentPosts locale fixes went upstream (see `emdash-plugin-block-attr-patch.md`),
and so did the OAuth route fixes.

To regenerate the patch from scratch (e.g. after upgrading emdash):

```bash
pnpm patch emdash@<new-version>
# edit the extracted package's CLI login command if the regression returns
pnpm patch-commit '/path/shown/above'
```

## Verification

After applying the patch, confirm login works end-to-end:

```bash
npx emdash login --url https://emdash-property-web-builder.etewiah.workers.dev
```

Expected output:

```
✔ Connected to EmDash
ℹ Open your browser to:
  https://emdash-property-web-builder.etewiah.workers.dev/_emdash/admin/device
ℹ Enter code: XXXX-XXXX
◐ Waiting for authorization...
```

Then verify the session:

```bash
npx emdash whoami
```

## Prerequisites

Since EmDash 1.0, `EMDASH_AUTH_SECRET` is no longer required, and the
`emdash auth secret` command has been removed. EmDash now only reads the variable as a
legacy fallback for the commenter-IP hash salt, so if the production Worker already has
it set, keep the existing value to keep those hashes stable. New deployments don't need
it.

## Known Constraints

- This remains a local patch until the response envelope mismatch is resolved upstream.
- If `emdash` is upgraded, check whether the server response format changed — the patch
  may need to be rebased or may become unnecessary.
- The `data || raw` fallback means the fix is non-breaking if the server is later updated
  to return a flat response.

## Related Docs

- [docs/emdash-plugin-block-attr-patch.md](./emdash-plugin-block-attr-patch.md) — active patch notes for `emdash@1.3.1`
- [patches/emdash@1.3.1.patch](../patches/emdash@1.3.1.patch)
