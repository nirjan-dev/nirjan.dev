import { test, expect } from "@playwright/test";

test("homepage loads correctly", async ({ page }) => {
  const response = await page.request.get("/");

  // Expect a title "to contain" a substring.
  await expect(response).toBeOK();
});

test("the homepage animation plays automatically, pauses from the keyboard and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const illustration = page.getByRole("figure").getByRole("img");
  const pause = page.getByRole("checkbox", { name: /pause.*animation/i });
  const playing = () => illustration.evaluate(svg =>
    svg.getAnimations({ subtree: true }).some(animation => animation.playState === "running")
  );
  await expect.poll(playing).toBe(true);
  await pause.press("Space");
  await expect.poll(playing).toBe(false);
  await pause.press("Space");
  await expect.poll(playing).toBe(true);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(playing).toBe(false);
  await expect(illustration).toBeVisible();
  await expect(pause).toBeHidden();
});
