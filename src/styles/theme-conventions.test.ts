import { readFileSync } from "fs";
import { expect, test, describe } from "vitest";

// The stylesheet BaseLayout actually loads (/styles/theme.css).
const css = readFileSync("public/styles/theme.css", "utf-8");

describe("theme.css token conventions", () => {
  describe("font tokens", () => {
    test("defines --font-body token", () => {
      expect(css).toMatch(/--font-body\s*:/);
    });

    test("defines --font-heading token", () => {
      expect(css).toMatch(/--font-heading\s*:/);
    });
  });

  describe("radius tokens", () => {
    test("defines --radius-sm token", () => {
      expect(css).toMatch(/--radius-sm\s*:/);
    });

    test("defines --radius-md token", () => {
      expect(css).toMatch(/--radius-md\s*:/);
    });

    test("defines --radius-lg token", () => {
      expect(css).toMatch(/--radius-lg\s*:/);
    });
  });

  describe("shadow tokens", () => {
    test("defines --shadow-sm token", () => {
      expect(css).toMatch(/--shadow-sm\s*:/);
    });

    test("defines --shadow-md token", () => {
      expect(css).toMatch(/--shadow-md\s*:/);
    });

    test("defines --shadow-lg token", () => {
      expect(css).toMatch(/--shadow-lg\s*:/);
    });
  });

  describe("section spacing tokens", () => {
    test("defines --space-section-sm token", () => {
      expect(css).toMatch(/--space-section-sm\s*:/);
    });

    test("defines --space-section-md token", () => {
      expect(css).toMatch(/--space-section-md\s*:/);
    });

    test("defines --space-section-lg token", () => {
      expect(css).toMatch(/--space-section-lg\s*:/);
    });
  });

  describe("dark mode contrast conventions", () => {
    const nordicCss = readFileSync("public/styles/palettes/nordic.css", "utf-8");
    const indexPage = readFileSync("src/components/pages/IndexPage.astro", "utf-8");
    const siteHeader = readFileSync("src/components/SiteHeader.astro", "utf-8");

    test("dark mode in theme.css and nordic.css overrides --header-bg", () => {
      const darkBlock = css.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{([\s\S]*?)\n\}/);
      expect(darkBlock?.[1] ?? "").toMatch(/--header-bg\s*:/);

      const nordicDark = nordicCss.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{([\s\S]*?)\n\}/);
      expect(nordicDark?.[1] ?? "").toMatch(/--header-bg\s*:/);
    });

    test("hero search form uses surface token instead of hardcoded light rgba background", () => {
      const formBlock = indexPage.match(/\.hero-search-form\s*\{([^}]*)\}/);
      expect(formBlock?.[1] ?? "").toMatch(/background:\s*var\(--color-surface-strong\)/);
    });

    test("hero primary CTA and active locale pill use high-contrast on-dark tokens", () => {
      const ctaBlock = indexPage.match(/\.hero__cta-btn--primary\s*\{([^}]*)\}/);
      expect(ctaBlock?.[1] ?? "").toMatch(/background:\s*var\(--color-on-dark\)/);
      expect(ctaBlock?.[1] ?? "").toMatch(/color:\s*var\(--color-primary-dark\)/);

      const localeBlock = siteHeader.match(/\.site-header__locale--active\s*\{([^}]*)\}/);
      expect(localeBlock?.[1] ?? "").toMatch(/background:\s*var\(--color-on-primary\)/);
      expect(localeBlock?.[1] ?? "").toMatch(/color:\s*var\(--color-primary-dark\)/);
    });
  });
});
