# EmDash Plugin Block Attr Patch (retired)

From EmDash 0.x to 1.3.1 this repository carried a local `pnpm` patch against
`emdash`. It was dropped on the upgrade to `emdash@1.7.0`, because upstream now
does both things the patch did.

## What the patch did

1. **Kept plugin block keys through inline-editor saves.** The inline editor
   regenerated a plugin block's `_key` (for example a `propertyEmbed`) on every
   save. The patch stored the key in a `blockKey` attr and wrote it back. Earlier
   versions of the patch also kept custom attrs (`slug`, `variant`, `ctaLabel`)
   and the identity field (`id` or `url`); upstream took those over in 1.1.
2. **Made the RecentPosts widget locale-aware.** It queried the page's locale and
   put the locale prefix before `/posts`, so Spanish links resolved as
   `/es/posts/slug`.

## Where upstream does this now (1.7.0)

- The inline editor (`src/components/InlinePortableTextEditor.tsx`) converts with
  `portableTextToProsemirror` / `prosemirrorToPortableText` from
  `@emdash-cms/admin/internal/portable-text`, the same converter as the admin
  editor. Every node carries its Portable Text key in the
  `emdashPortableTextKey` attr. A plugin block also keeps its original block, so
  an unchanged block is written back exactly as loaded, under its original
  identity field.
- `src/components/widgets/RecentPosts.astro` passes `locale: Astro.currentLocale`
  and builds links as `${base}${localePrefix}/posts/${slug}`, using
  `localePathPrefix` from `src/i18n/resolve.ts`.

## Guard tests

`src/lib/pwb-property-embed-roundtrip.test.ts` runs the installed converter
through the editor's ProseMirror schema, as a save does with `editor.getJSON()`.
It checks that property embeds, legacy `id` blocks and `url` blocks come back
with the same `_key` and fields. It also checks that `package.json` has no
`pnpm.patchedDependencies` and that the installed RecentPosts widget is still
locale-aware.

```bash
pnpm exec vitest run src/lib/pwb-property-embed-roundtrip.test.ts
```

If an EmDash upgrade breaks these tests, compare the target files between the
old and new tarballs (`npm pack emdash@<version>`). Then re-create a patch with
`pnpm patch emdash@<version> --edit-dir <dir>` and
`pnpm patch-commit <dir> --patches-dir patches`. The patch file from 1.3.1 is
in git history (`patches/emdash@1.3.1.patch`, removed with the 1.7.0 upgrade).

The public renderer still supports legacy `id`-based property embeds, but new
embeds should use `slug`.

## Related Docs

- [docs/pwb-properties-content-embedding.md](pwb-properties-content-embedding.md)
