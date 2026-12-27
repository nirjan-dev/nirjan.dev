import { expect, test } from "@playwright/test";

test("keyboard search is ready to type after navigating from the homepage", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("searchbox")).toBeFocused();
  await page.keyboard.type("turborepo");
  await expect(page.getByRole("link", { name: /Migrating my site/ })).toBeVisible();
});

test("search matches all words across the article and restores the query on return", async ({ page }) => {
  await page.goto("/search");
  const input = page.getByRole("searchbox");
  const results = page.getByRole("list", { name: "Search results" });
  await expect(page.getByRole("status")).toContainText("Start typing");
  await input.fill("  TURBOREPO   storyblok  ");
  const article = results.getByRole("link", { name: /Migrating my site/ });
  await expect(article).toHaveAttribute("href", "/blog/migrating-my-site-from-next-to-astro");
  await expect(results).toContainText("turborepo");
  await article.press("Enter");
  await expect(page).toHaveURL(/\/blog\/migrating-my-site-from-next-to-astro$/);
  await page.goBack();
  await expect(article).toBeVisible();
  await input.fill("turborepo nonexistentword");
  await expect(page.getByRole("status")).toContainText("No results");
  await expect(results.getByRole("link")).toHaveCount(0);
  await input.fill("   ");
  await expect(page.getByRole("status")).toContainText("Start typing");
});

test("title hits rank ahead of body hits and tags can narrow results", async ({ page }) => {
  await page.goto("/search?q=performance");
  const results = page.getByRole("list", { name: "Search results" });
  await expect(results.getByRole("link").first()).toHaveText(/JavaScript Performance Testing/);
  await expect(results.getByRole("link", { name: /2025 review/ })).toBeVisible();
  await page.getByRole("searchbox").fill("#UX hidden");
  await expect(results.getByRole("link", { name: /accessible hidden navigation/ })).toBeVisible();
  await expect(results.getByRole("link", { name: /2025 review/ })).toHaveCount(0);
});

test("search excludes drafts and link destinations and treats input as text", async ({ page }) => {
  await page.goto("/search");
  const input = page.getByRole("searchbox");
  const status = page.getByRole("status");
  await input.fill("android SDK capacitor");
  await expect(status).toContainText("No results");
  await input.fill("patterns.dev/vanilla/islands-architecture");
  await expect(status).toContainText("No results");
  await input.fill('<img src="/search-injection">');
  await expect(status).toContainText("No results");
  await expect(page.locator('img[src="/search-injection"]')).toHaveCount(0);
});
