import { describe, expect, it, vi } from "vitest";
import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { createPlugin } from "../../packages/plugins/pwb-property-embeds/src/index.js";

// Until EmDash 1.7 this site patched the inline editor so plugin blocks kept
// their `_key` on save. Upstream now does this in the admin package's
// Portable Text converter, which the inline editor uses. These tests run that
// converter (resolved from the installed emdash, as the editor resolves it)
// through the editor's ProseMirror schema, as a save does via
// `editor.getJSON()`, so a regression upstream shows up here.
type PortableTextBlock = { _type: string; _key: string; [key: string]: unknown };
type PortableTextModule = {
	portableTextToProsemirror: (
		blocks: PortableTextBlock[],
		pluginTypes?: ReadonlySet<string>,
	) => { type: "doc"; content: unknown[] };
	prosemirrorToPortableText: (doc: { type: string; content?: unknown[] }) => PortableTextBlock[];
	portableTextSchema: () => {
		nodeFromJSON: (json: unknown) => { toJSON: () => { type: string; content?: unknown[] } };
	};
};

async function loadPortableText(): Promise<PortableTextModule> {
	const emdashRoot = realpathSync(resolve(process.cwd(), "node_modules/emdash"));
	const entry = createRequire(`${emdashRoot}/package.json`).resolve(
		"@emdash-cms/admin/internal/portable-text",
	);
	return (await import(pathToFileURL(entry).href)) as PortableTextModule;
}

// The inline editor passes these as plugin block types (inline-portable-text-schema.ts).
const INLINE_PLUGIN_BLOCK_TYPES: ReadonlySet<string> = new Set(["iframe", "video"]);

async function saveRoundtrip(blocks: PortableTextBlock[]): Promise<PortableTextBlock[]> {
	const pt = await loadPortableText();
	const doc = pt.portableTextToProsemirror(blocks, INLINE_PLUGIN_BLOCK_TYPES);
	const editorJson = pt.portableTextSchema().nodeFromJSON(doc).toJSON();
	return pt.prosemirrorToPortableText(editorJson);
}

describe("EmDash plugin block roundtrip (inline editor save path)", () => {
	it("keeps a property embed's _key and every attr", async () => {
		const block = {
			_type: "propertyEmbed",
			_key: "embed123",
			slug: "beautiful-villa-marbella",
			variant: "compact",
			ctaLabel: "View Property",
			showMeta: true,
		};

		expect(await saveRoundtrip([block])).toEqual([block]);
	});

	it("keeps legacy id-based blocks unchanged", async () => {
		const block = { _type: "propertyEmbed", _key: "legacy123", id: "beautiful-villa-marbella" };

		expect(await saveRoundtrip([block])).toEqual([block]);
	});

	it("writes a url identity back under `url`, not `id`", async () => {
		const block = {
			_type: "embed",
			_key: "url123",
			url: "https://example.com/video",
			caption: "Tour",
		};

		expect(await saveRoundtrip([block])).toEqual([block]);
	});

	it("keeps each block's _key when several embeds sit between text", async () => {
		const blocks = [
			{ _type: "propertyEmbed", _key: "first", slug: "villa-a", variant: "card" },
			{
				_type: "block",
				_key: "para1",
				style: "normal",
				markDefs: [],
				children: [{ _type: "span", _key: "span1", text: "Between", marks: [] }],
			},
			{ _type: "propertyEmbed", _key: "second", slug: "villa-b", variant: "inline" },
		];

		const keys = (await saveRoundtrip(blocks)).map((block) => block._key);
		expect(keys).toEqual(["first", "para1", "second"]);
	});
});

describe("PWB property embed plugin config", () => {
	it("registers rich block fields for slug, variant, and CTA label", () => {
		const plugin = createPlugin();
		const block = plugin.admin?.portableTextBlocks?.find((item) => item.type === "propertyEmbed");

		expect(block).toBeTruthy();
		expect(block?.fields).toEqual([
			{
				type: "text_input",
				action_id: "slug",
				label: "Property Slug or URL",
				placeholder: "beautiful-villa-marbella or /properties/beautiful-villa-marbella",
			},
			{
				type: "select",
				action_id: "suggestedSlug",
				label: "Quick Pick",
				options: [],
				optionsRoute: "properties/list",
			},
			{
				type: "select",
				action_id: "variant",
				label: "Display Variant",
				options: [
					{ label: "Card", value: "card" },
					{ label: "Compact", value: "compact" },
					{ label: "Inline", value: "inline" },
				],
				initial_value: "card",
			},
			{
				type: "text_input",
				action_id: "ctaLabel",
				label: "CTA Label",
				placeholder: "Optional override for the button text",
			},
		]);
	});

	it("registers a property shortlist route for admin quick-picks", async () => {
		process.env.PWB_API_URL = "https://example.com";
		vi.stubGlobal("fetch", async () =>
			({
				ok: true,
				json: async () => ({
					data: [{ slug: "villa-marbella", title: "Villa Marbella", formatted_price: null, reference: null }],
				}),
			}) as Response);

		try {
			const plugin = createPlugin();
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const result = await plugin.routes?.["properties/list"]?.handler({} as any);
			expect(result).toEqual({ items: [{ id: "villa-marbella", name: "Villa Marbella" }] });
		} finally {
			vi.unstubAllGlobals();
		}
	});
});

describe("EmDash patch workflow", () => {
	it("carries no local emdash patch (both fixes are upstream as of 1.7.0)", () => {
		const packageJson = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")) as {
			pnpm?: { patchedDependencies?: Record<string, string> };
		};

		expect(packageJson.pnpm?.patchedDependencies).toBeUndefined();
	});

	it("installed RecentPosts widget links posts under the page's locale", () => {
		const widget = readFileSync(
			resolve(process.cwd(), "node_modules/emdash/src/components/widgets/RecentPosts.astro"),
			"utf8",
		);

		expect(widget).toContain("locale: Astro.currentLocale");
		expect(widget).toContain("localePathPrefix(Astro.currentLocale)");
		expect(widget).toMatch(/\$\{base\}\$\{localePrefix\}\/posts\/\$\{slug\}/);
	});
});
