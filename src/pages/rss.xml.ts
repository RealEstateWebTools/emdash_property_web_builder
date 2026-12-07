import type { APIRoute } from "astro";
import { getEmDashCollection } from "emdash";
import { buildRssXml } from "../lib/rss";
import { DEFAULT_LOCALE } from "../lib/locale";
import { readSiteProfileSettingsFromDb } from "../lib/site-profile";

export const GET: APIRoute = async ({ locals, site, url, cache }) => {
	const siteUrl = site?.toString() || url.origin;
	const siteProfile = await readSiteProfileSettingsFromDb(locals.emdash?.db);

	const { entries: posts, cacheHint } = await getEmDashCollection("posts", {
		locale: DEFAULT_LOCALE,
		orderBy: { published_at: "desc" },
		limit: 20,
	});
	if (cacheHint) cache?.set(cacheHint);

	const rss = buildRssXml({
		locale: DEFAULT_LOCALE,
		siteUrl,
		selfPath: '/rss.xml',
		posts,
		siteTitle: siteProfile.brandName,
	})

	return new Response(rss, {
		headers: {
			"Content-Type": "application/rss+xml; charset=utf-8",
			"Cache-Control": "public, max-age=3600",
		},
	});
};
