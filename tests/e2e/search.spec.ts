import { globSync, readFileSync } from "node:fs";
import { parseFrontmatter } from "@astrojs/markdown-remark";
import { expect, test, type Page } from "@playwright/test";

// Choose queries before the first search moves matching entries out of the template.
async function articles(page: Page) {
  return page.locator("#writing-index").evaluate((template: HTMLTemplateElement) =>
    Array.from(template.content.querySelectorAll("li"), item => ({
      href: item.querySelector("a")!.getAttribute("href")!,
      title: item.querySelector("a")!.textContent,
      topics: item.querySelector("div")!.textContent.toLowerCase(),
      metadata: item.textContent.toLowerCase(),
      body: item.dataset.body!.toLowerCase(),
    }))
  );
}

async function bodyQuery(page: Page) {
  for (const article of await articles(page)) {
    const words = new Set<string>();
    for (const [word] of article.body.matchAll(/[a-z]{5,}/g)) {
      if (!article.metadata.includes(word)) words.add(word);
      if (words.size === 2) {
        const [first, second] = words;
        return { ...article, first, second };
      }
    }
  }
  throw new Error("Expected published writing with two body-only words");
}

test("keyboard search is ready to type after navigating from the homepage", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("searchbox")).toBeFocused();
  const { href, first } = await bodyQuery(page);
  await page.keyboard.type(first);
  await expect(page.locator(`main a[href="${href}"]`)).toBeVisible();
});

test("search matches all words across the article and restores the query on return", async ({ page }) => {
  await page.goto("/search");
  const input = page.getByRole("searchbox");
  const results = page.getByRole("list", { name: "Search results" });
  await expect(page.getByRole("status")).toContainText("Start typing");
  const { first, second, href, title } = await bodyQuery(page);
  const query = `${second.toUpperCase()}   ${first}`;
  await input.fill(`  ${query}  `);
  const result = results.getByRole("listitem").filter({ has: page.locator(`a[href="${href}"]`) });
  const article = result.getByRole("link");
  await expect(article).toHaveText(title);
  await expect(result.locator("p")).toContainText(second, { ignoreCase: true });
  await article.press("Enter");
  await expect(page).toHaveURL(href);
  await page.goBack();
  await expect(input).toHaveValue(new RegExp(`^\\s*${query}\\s*$`));
  await expect(article).toBeVisible();
  await input.fill(`${first} nonexistentword`);
  await expect(page.getByRole("status")).toContainText("No results");
  await expect(results.getByRole("link")).toHaveCount(0);
  await input.fill("   ");
  await expect(page.getByRole("status")).toContainText("Start typing");
});

async function rankingQuery(page: Page) {
  const entries = await articles(page);
  // A newer body hit would come first if results weren't ranked.
  for (const [index, entry] of entries.entries()) {
    const tag = entry.topics.match(/#\S+/)?.[0];
    if (!tag) continue;
    for (const [word] of entry.title.toLowerCase().matchAll(/[a-z]{4,}/g)) {
      const other = entries.find((candidate, i) =>
        i < index && candidate.body.includes(word) && !candidate.metadata.includes(word)
        && !candidate.metadata.includes(tag) && !candidate.body.includes(tag)
      );
      if (other) return { word, tag, titleHit: entry.href, bodyHit: other.href };
    }
  }
  throw new Error("Expected a tagged title with a word also present in a newer article's body");
}

test("title hits rank ahead of body hits and tags can narrow results", async ({ page }) => {
  await page.goto("/search");
  const { word, tag, titleHit, bodyHit } = await rankingQuery(page);
  await page.goto(`/search?q=${word}`);
  const results = page.getByRole("list", { name: "Search results" });
  const title = results.locator(`a[href="${titleHit}"]`);
  const body = results.locator(`a[href="${bodyHit}"]`);
  await expect(body).toBeVisible();
  await expect(title.or(body).first()).toHaveAttribute("href", titleHit);
  await page.getByRole("searchbox").fill(`${tag.toUpperCase()} ${word}`);
  await expect(title).toBeVisible();
  await expect(body).toHaveCount(0);
});

test("search indexes published blog posts but not drafts", async ({ page }) => {
  const published = globSync("src/content/blog/**/*.{md,mdx}").flatMap(file => {
    const { frontmatter } = parseFrontmatter(readFileSync(file, "utf8"));
    return frontmatter.isDraft ? [] : [file.replace(/^src\/content|(?:\/index)?\.mdx?$/g, "")];
  });
  await page.goto("/search");
  const indexed = (await articles(page)).filter(entry => entry.href.startsWith("/blog/"));
  expect(indexed.map(entry => entry.href).sort()).toEqual(published.sort());
});

test("search excludes link destinations", async ({ page }) => {
  await page.goto("/search");
  for (const { href, metadata } of await articles(page)) {
    await page.goto(href);
    const destination = await page.getByRole("article").evaluate((article, metadata) => {
      const visible = article.textContent.toLowerCase();
      for (const link of article.querySelectorAll('.writing-prose a[href^="https://"]')) {
        const url = link.getAttribute("href")!.toLowerCase();
        if (!visible.includes(url) && !metadata.includes(url)) return url;
      }
    }, metadata);
    if (!destination) continue;
    await page.goto(`/search?q=${encodeURIComponent(destination)}`);
    await expect(page.getByRole("searchbox")).toHaveValue(destination);
    await expect(page.locator(`main a[href="${href}"]`)).toHaveCount(0);
    return;
  }
  throw new Error("Expected published writing with an external link behind descriptive text");
});

test("search treats input as text", async ({ page }) => {
  await page.goto("/search");
  await page.getByRole("searchbox").fill('<img src="/search-injection">');
  await expect(page.getByRole("status")).toContainText("No results");
  await expect(page.locator('img[src="/search-injection"]')).toHaveCount(0);
});
