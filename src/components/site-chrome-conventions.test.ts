import { existsSync, readFileSync, statSync } from "fs";
import { expect, test, describe } from "vitest";

const header = readFileSync("src/components/SiteHeader.astro", "utf-8");
const footer = readFileSync("src/components/SiteFooter.astro", "utf-8");
const indexPage = readFileSync("src/components/pages/IndexPage.astro", "utf-8");

describe("SiteHeader.astro conventions", () => {
  test("nav link color references a CSS variable (no hardcoded hex in color rule)", () => {
    // Extract style block content
    const styleMatch = header.match(/<style>([\s\S]*?)<\/style>/);
    const styles = styleMatch ? styleMatch[1] : "";
    // Nav link color declarations must use var(--...) not bare hex/rgb
    const navLinkColorLines = styles
      .split("\n")
      .filter((l) => l.includes(".site-header__nav a") || l.includes("color:"))
      .join("\n");
    // There should be no `color: #` or `color: rgb(` outside of a var()
    expect(navLinkColorLines).not.toMatch(/color:\s*#[0-9a-fA-F]/);
    expect(navLinkColorLines).not.toMatch(/color:\s*rgb\(/);
  });

  test("nav gap uses CSS variable tokens (no bare rem/px gap values in nav)", () => {
    const styleMatch = header.match(/<style>([\s\S]*?)<\/style>/);
    const styles = styleMatch ? styleMatch[1] : "";
    // Find the .site-header__nav rule block
    const navBlock = styles.match(/\.site-header__nav\s*\{([^}]*)\}/);
    const navBlockStr = navBlock ? navBlock[1] : "";
    // gap must use a var(), not a literal value
    if (navBlockStr.includes("gap")) {
      expect(navBlockStr).toMatch(/gap:\s*var\(--/);
    }
  });

  test("actions gap uses CSS variable tokens (no bare rem/px gap values in actions)", () => {
    const styleMatch = header.match(/<style>([\s\S]*?)<\/style>/);
    const styles = styleMatch ? styleMatch[1] : "";
    const actionsBlock = styles.match(/\.site-header__actions\s*\{([^}]*)\}/);
    const actionsBlockStr = actionsBlock ? actionsBlock[1] : "";
    if (actionsBlockStr.includes("gap")) {
      expect(actionsBlockStr).toMatch(/gap:\s*var\(--/);
    }
  });

  test("mobile menu button has aria-expanded attribute", () => {
    expect(header).toMatch(/aria-expanded=/);
  });

  test("mobile menu button has aria-controls attribute", () => {
    expect(header).toMatch(/aria-controls=/);
  });

  test("brand title, nav links, and header CTA prevent wrapping onto multiple lines", () => {
    const styleMatch = header.match(/<style>([\s\S]*?)<\/style>/);
    const styles = styleMatch ? styleMatch[1] : "";
    for (const selector of [".site-header__title", ".site-header__nav a", ".site-header__cta"]) {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const block = styles.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
      expect(block?.[1] ?? "", `${selector} should declare white-space: nowrap`).toMatch(/white-space:\s*nowrap/);
    }
  });
});

describe("SiteFooter.astro conventions", () => {
  test("footer link colors use CSS variables (no hardcoded hex)", () => {
    const styleMatch = footer.match(/<style>([\s\S]*?)<\/style>/);
    const styles = styleMatch ? styleMatch[1] : "";
    const colorLines = styles
      .split("\n")
      .filter((l) => l.includes("color:"))
      .join("\n");
    expect(colorLines).not.toMatch(/color:\s*#[0-9a-fA-F]/);
    expect(colorLines).not.toMatch(/color:\s*rgb\(/);
  });

  test("footer margin-top uses --space-section-* token (not bare rem)", () => {
    const styleMatch = footer.match(/<style>([\s\S]*?)<\/style>/);
    const styles = styleMatch ? styleMatch[1] : "";
    const footerBlock = styles.match(/\.site-footer\s*\{([^}]*)\}/);
    const footerStyles = footerBlock ? footerBlock[1] : "";
    if (footerStyles.includes("margin-top")) {
      expect(footerStyles).toMatch(/margin-top:\s*var\(--space-section-/);
    }
  });
});

describe("IndexPage.astro section spacing conventions (U5 scope)", () => {
  test("featured-section padding uses --space-section-* token", () => {
    const styleMatch = indexPage.match(/<style>([\s\S]*?)<\/style>/);
    const styles = styleMatch ? styleMatch[1] : "";
    const block = styles.match(/\.featured-section\s*\{([^}]*)\}/);
    const blockStyles = block ? block[1] : "";
    if (blockStyles.includes("padding")) {
      expect(blockStyles).toMatch(/padding.*var\(--space-section-/);
    }
  });

  test("cta-banner padding uses --space-section-* token", () => {
    const styleMatch = indexPage.match(/<style>([\s\S]*?)<\/style>/);
    const styles = styleMatch ? styleMatch[1] : "";
    const block = styles.match(/\.cta-banner\s*\{([^}]*)\}/);
    const blockStyles = block ? block[1] : "";
    if (blockStyles.includes("padding")) {
      expect(blockStyles).toMatch(/padding.*var\(--space-section-/);
    }
  });
});

describe("contact links", () => {
  // A bare /contact resolves as a PWB page slug, which PWB sites need not
  // have (the demo uses contact-us) — it 404'd from the header, hero and
  // footer. The contact page every seed profile ships is the EmDash
  // `pages/contact` entry, which also renders the contact form.
  const sources = {
    "SiteHeader.astro": header,
    "SiteFooter.astro": footer,
    "IndexPage.astro": indexPage,
    "PwbCtaBlock.astro": readFileSync("packages/plugins/pwb-page-parts/src/astro/PwbCtaBlock.astro", "utf-8"),
    "PwbLocalExpertiseBlock.astro": readFileSync(
      "packages/plugins/pwb-page-parts/src/astro/PwbLocalExpertiseBlock.astro",
      "utf-8",
    ),
  };

  test.each(Object.entries(sources))("%s links to /pages/contact, not a bare /contact", (_name, source) => {
    expect(source).not.toMatch(/['"`]\/contact['"`]/);
    expect(source).toContain("/pages/contact");
  });
});

describe("favicon assets and layout links", () => {
  const baseLayout = readFileSync("src/layouts/BaseLayout.astro", "utf-8");

  test("public/favicon.svg and public/favicon.ico exist and are non-empty", () => {
    expect(existsSync("public/favicon.svg")).toBe(true);
    expect(statSync("public/favicon.svg").size).toBeGreaterThan(0);
    expect(existsSync("public/favicon.ico")).toBe(true);
    expect(statSync("public/favicon.ico").size).toBeGreaterThan(0);
  });

  test("BaseLayout.astro declares SVG and ICO favicon links", () => {
    expect(baseLayout).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />');
    expect(baseLayout).toContain('<link rel="icon" href="/favicon.ico" sizes="any" />');
  });
});

describe("primary navigation showcase routes", () => {
  test("seed primary menu links to /areas and /valuation", () => {
    const seed = JSON.parse(readFileSync("seed/seed.json", "utf-8"));
    const primary = seed.menus?.find((m: { name: string }) => m.name === "primary");
    const urls = (primary?.items ?? []).map((item: { url: string }) => item.url);
    expect(urls).toContain("/areas");
    expect(urls).toContain("/valuation");
  });
});
