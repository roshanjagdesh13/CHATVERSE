import { chromium, firefox, webkit } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import assert from "node:assert/strict";

const base = "http://127.0.0.1:3300";
for (const channel of process.argv.length > 2
  ? process.argv.slice(2)
  : ["chrome"]) {
  const engine = {
    chrome: chromium,
    msedge: chromium,
    webkit,
    firefox,
    chromium,
  }[channel];
  const browser = await engine.launch(
    channel === "chrome" || channel === "msedge" ? { channel } : {},
  );
  try {
    for (const width of [320, 1280]) {
      const context = await browser.newContext({
        viewport: { width, height: 800 },
        reducedMotion: "reduce",
      });
      // Fragments share a cache key. Force a full document response for each status assertion.
      await context.route("**/*", (route) => route.continue());
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      for (const path of [
        "/",
        "/login",
        "/account",
        "/register",
        "/account#verify",
      ]) {
        const result = await page.goto(base + path);
        assert.ok(result?.ok(), [channel, path, result?.status()].join(" "));
        await page.locator("h1").first().waitFor();
        if (path.endsWith("verify"))
          await page.getByRole("heading", { name: "Verify email" }).waitFor();
        if (path === "/login") {
          await page.getByRole("textbox").first().focus();
          await page.keyboard.press("Tab");
          assert.ok(
            await page
              .locator("input[type=password]")
              .evaluate((el) => el === document.activeElement),
          );
        }
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          channel + " horizontal overflow " + path + " " + width,
        );
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze();
        assert.deepEqual(
          violations.map((v) => [path, v.id, v.nodes[0].target]),
          [],
        );
      }
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        channel,
        width,
        "5 public views, keyboard, layout and axe checks passed",
      );
    }
  } finally {
    await browser.close();
  }
}
