import test, { expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// https://playwright.dev/docs/accessibility-testing
test("homepage has no accessibility issues", async ({ page }) => {
  await page.goto("/");

  const accessibilityScanResults = await new AxeBuilder({ page }).analyze();

  expect(accessibilityScanResults.violations).toEqual([]);
});

test("about page has no accessibility issues", async ({ page }) => {
  await page.goto("/about");

  const accessibilityScanResults = await new AxeBuilder({ page }).analyze();

  expect(accessibilityScanResults.violations).toEqual([]);
});

test("blog page has no accessibility issues", async ({ page }) => {
  await page.goto("/blog");

  const accessibilityScanResults = await new AxeBuilder({ page }).analyze();

  expect(accessibilityScanResults.violations).toEqual([]);
});

for (const path of ["/notes", "/learning", "/learning/courses", "/projects"]) {
  test(`${path} has no accessibility issues`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.ok()).toBe(true);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}

test("latest blog posts have no accessibility issues", async ({ page }) => {
  await page.goto("/blog");
  const posts = await page.locator("main h3 a").evaluateAll(links =>
    links.slice(0, 4).map(link => link.getAttribute("href")!)
  );
  if (!posts.length) {
    await expect(page.getByRole("main")).toContainText("Nothing published here yet.");
  }
  for (const path of posts) {
    await test.step(path, async () => {
      const response = await page.goto(path);
      expect(response?.ok()).toBe(true);
      await expect(page.getByRole("article")).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations).toEqual([]);
    });
  }
});
