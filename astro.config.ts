import cloudflare from "@astrojs/cloudflare";
import { cacheCloudflare } from "@astrojs/cloudflare/cache";
import react from "@astrojs/react";
import { fileURLToPath } from "node:url";
import { d1, r2 } from "@emdash-cms/cloudflare";
import { formsPlugin } from "@emdash-cms/plugin-forms";
import webhookNotifierPlugin from "@emdash-cms/plugin-webhook-notifier";
import { defineConfig, memoryCache, sessionDrivers } from "astro/config";
import emdash, { local } from "emdash/astro";
import { sqlite } from "emdash/db";
import { pwbPropertyEmbedsPlugin } from "pwb-property-embeds";
import { pwbPagePartsPlugin } from "pwb-page-parts";
import { pwbPropertiesPlugin } from "pwb-properties";
import { pwbValuationPlugin } from "pwb-valuation";
import { pwbValuationIntegration } from "pwb-valuation/integration";
import { CONTENT_ROUTE_RULES } from "./src/lib/route-cache.ts";
import { pwbThemePlugin } from "./src/plugins/pwb-theme.js";
import { leadReportsPlugin } from "./src/plugins/lead-reports.js";
import { propertyListingsPlugin } from "./src/plugins/property-listings.js";
import { resendEmailPlugin } from "./src/plugins/resend-email.js";
import { siteProfilePlugin } from "./src/plugins/site-profile.js";

const isDev = process.env.NODE_ENV !== "production";
// Local SQLite + uploads locations. Overridable so the visual regression suite
// (scripts/visual-test-server.mjs) can run against its own freshly seeded copy.
const localDbFile = process.env.LOCAL_DB_FILE ?? "./data.db";
const localUploadsDir = process.env.LOCAL_UPLOADS_DIR ?? "./uploads";
const nativeSsrExcludes = ["better-sqlite3", "bindings", "file-uri-to-path"];
const emdashLocalExcludes = [
	"emdash/db/sqlite",
	"emdash/storage/local",
	"emdash/internal/media/local-runtime",
];
// webhook-notifier >= 0.2.0 ships a PluginDescriptor as its default export
// instead of a factory function — pass it directly, do not call it.
const trustedPlugins = [webhookNotifierPlugin, pwbPropertiesPlugin(), pwbThemePlugin(), siteProfilePlugin(), resendEmailPlugin(), leadReportsPlugin(), propertyListingsPlugin()];
const bundledPlugins = [formsPlugin(), pwbPropertyEmbedsPlugin(), pwbPagePartsPlugin(), pwbValuationPlugin()];

export default defineConfig({
	output: "server",
	i18n: {
		defaultLocale: 'en',
		locales: ['en', 'es', 'fr'],
		// No `fallback`: Astro would turn every /es/ or /fr/ 404 into a 302 to
		// the English URL. Content fallback is handled by the pages themselves
		// (EmDash entry fallbackLocale, listing inventory locale).
		routing: { prefixDefaultLocale: false },
	},
	// Cloudflare adapter is production-only. In dev, Astro runs as plain Node.
	// The adapter provides session storage in production; for dev we supply our own.
	adapter: isDev ? undefined : cloudflare(),
	// Route caching: Cloudflare Workers cache provider in production emits
	// Cloudflare-CDN-Cache-Control + Cache-Tag headers and purges tags on EmDash
	// content edits via `cloudflare:workers` cache.purge(). In dev, Astro runs a
	// no-op cache wrapper around memoryCache().
	cache: {
		provider: isDev ? memoryCache() : cacheCloudflare(),
	},
	routeRules: CONTENT_ROUTE_RULES,
	// fs-lite keeps sessions on disk between restarts. The Cloudflare adapter
	// provides its own session storage in production so this block is dev-only.
	// In-memory sessions for dev (lost on server restart, but no external deps needed).
	// The Cloudflare adapter provides persistent session storage in production.
	...(isDev ? { session: { driver: sessionDrivers.memory() } } : {}),
	image: {
		layout: "constrained",
		responsiveStyles: true,
	},
	integrations: [
		react(),
		pwbValuationIntegration({
			layout: "./src/layouts/BaseLayout.astro",
			pwbClientModule: "./src/lib/pwb/client.js",
			// PWB site details when configured, EmDash settings otherwise.
			siteDetailsModule: "./src/lib/site-details.ts",
			// Must match emdash({ trustedProxyHeaders }) below.
			clientIpHeader: "x-pwb-client-ip",
		}),
		emdash({
			// Local dev: SQLite (seeded with `npx emdash seed`)
			// Production: Cloudflare D1 + R2
			database: isDev
				? sqlite({ url: `file:${localDbFile}` })
				: d1({ binding: "DB", session: "auto" }),
			storage: isDev
				? local({ directory: localUploadsDir, baseUrl: "/_emdash/api/media/file" })
				: r2({ binding: "MEDIA" }),
			mcp: true,
			// The visitor address /api/enquiries and /valuation pass to plugin
			// routes they call in-process (CLIENT_IP_HEADER, src/lib/rate-limit.ts).
			// EmDash reads it only when Cloudflare's own client-IP headers are
			// absent, so on Workers visitors can't spoof it. Off Cloudflare (local
			// dev) any client can set it.
			trustedProxyHeaders: ["x-pwb-client-ip"],
			plugins: [...bundledPlugins, ...trustedPlugins],
			sandboxed: [],
			sandboxRunner: undefined,
			marketplace: undefined,
		}),
	],
	devToolbar: { enabled: false },
	vite: {
		resolve: {
			// Ensure a single React instance across the page and the admin UI.
			dedupe: ["react", "react-dom"],
			alias: {
				// use-sync-external-store ships a CJS shim that Vite can't serve as ESM
				// when its importer (emdash) is excluded from optimizeDeps. React 19
				// exports useSyncExternalStore natively, so we redirect to that instead.
				"use-sync-external-store/shim/index.js": fileURLToPath(new URL("./src/shims/use-sync-external-store-shim.js", import.meta.url)),
				"use-sync-external-store/shim/with-selector.js": fileURLToPath(
					new URL("./src/shims/use-sync-external-store-with-selector-shim.js", import.meta.url),
				),
				// The host site's listing source (PWB or native EmDash listings) for
				// workspace plugins such as pwb-property-embeds.
				"pwb-host-listing-source": fileURLToPath(new URL("./src/lib/listings/source.ts", import.meta.url)),
			},
		},
		ssr: {
			// Prevent Vite from trying to bundle native Node modules or local-only
			// emdash modules during SSR — they must stay as require() calls.
			optimizeDeps: {
				exclude: [...nativeSsrExcludes, ...emdashLocalExcludes],
			},
		},
		optimizeDeps: {
			include: [
				"@astrojs/react/client.js",
				"react",
				"react-dom",
				"react-dom/client",
				"react/jsx-runtime",
				"react/jsx-dev-runtime",
			],
			exclude: [
				// Must not be pre-bundled: pnpm has no direct symlink for it, and
				// bundling it would inline a second copy of React → invalid hook errors.
				"@emdash-cms/admin",
				"emdash",
				"emdash/astro",
				...emdashLocalExcludes,
				...nativeSsrExcludes,
				"emdash/middleware",
				"emdash/internal/middleware/redirect",
				"emdash/internal/middleware/setup",
				"emdash/internal/middleware/auth",
				"emdash/internal/middleware/request-context",
				"emdash/internal/media/local-runtime",
				"@emdash-cms/cloudflare",
				"@emdash-cms/cloudflare/db/d1",
				"@emdash-cms/cloudflare/storage/r2",
				"@emdash-cms/plugin-forms",
				"@emdash-cms/plugin-webhook-notifier",
				"pwb-property-embeds",
				"pwb-properties",
				"pwb-valuation",
				"pwb-valuation/integration",
				"./src/plugins/pwb-theme.js",
				"./src/plugins/pwb-theme.sandbox.js",
				"./src/plugins/site-profile.js",
				"./src/plugins/site-profile.sandbox.js",
				"./src/plugins/resend-email.js",
				"./src/plugins/resend-email.sandbox.js",
				"./src/plugins/lead-reports.js",
				"./src/plugins/lead-reports.sandbox.js",
				"./src/plugins/property-listings.js",
				"./src/plugins/property-listings.sandbox.js",
			],
		},
	},
});
