// Astro component constructor type without coupling package consumers to internal Astro paths.
// biome-ignore lint/suspicious/noExplicitAny: Astro component constructor
type AstroComponent = (...args: any[]) => any;

export declare const blockComponents: {
	propertyEmbed: AstroComponent;
	listingCollection: AstroComponent;
};
