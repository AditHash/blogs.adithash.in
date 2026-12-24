import { expect, test } from "@playwright/test";
import { longArticle } from "./article.js";
import { asOwner, asVisitor, drawImage, expectAccessible, expectSaved, markdown, publish, writeArticle } from "./helpers.js";

const WIDTHS = [360, 390, 768, 1024, 1366, 1440, 1920];
const ARTICLE = "/posts/reading-experience";
const SHOTS = process.env.SCREENSHOTS;

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Fonts and the images on screen have loaded. Hidden images, and those further down, are not loaded yet.
const settled = (page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const visible = [...document.images].filter((image) => image.checkVisibility() && image.getBoundingClientRect().top < innerHeight);
    await Promise.all(visible.map((image) => image.decode()));
  });

test.describe.configure({ mode: "serial" });

test("prepare two published articles", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await (await browser.newContext(asOwner)).newPage();
  await writeArticle(page, { title: "A shorter article", description: "It shares a topic with the long one.", topics: "AI agents", body: "Short text." });
  await publish(page);
  await writeArticle(page, { title: "Reading experience", description: "How a long technical article looks and behaves on every screen.", topics: "AI agents, Python, Writing", body: longArticle });
  await markdown(page).press("Control+Home");
  await page.locator('input[aria-label="Choose images"]').setInputFiles(await drawImage(page, "Agent"));
  await expect(markdown(page)).toHaveValue(/\/media\//, { timeout: 20_000 });
  await markdown(page).fill((await markdown(page).inputValue()).replace(/!\[Describe this image\]\(([^)]+)\)/, '![The path of a request]($1 "The path of a request through the agent")'));
  await page.locator('input[aria-label="Choose a cover image"]').setInputFiles(await drawImage(page, "Reader", { width: 1800, height: 945 }));
  await page.getByLabel("Cover description").fill("Reader, API and database");
  await expectSaved(page);
  await publish(page);
  await page.getByRole("button", { name: "Feature on Articles page" }).click();
  await expect(page.getByText("featured on the Articles page")).toBeVisible();
  if (SHOTS) {
    const id = page.url().split("/").at(-2);
    for (const [colorScheme, width, height] of [["light", 1440, 900], ["dark", 1440, 900], ["light", 390, 844]]) {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height });
      for (const [name, path] of [["dashboard", "/admin"], ["editor", `/admin/posts/${id}/edit`]]) {
        await page.goto(path);
        await page.waitForTimeout(900);
        expect(await overflow(page), `${name} at ${width}`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `${SHOTS}/${name}-${colorScheme}-${width}.png` });
      }
      await page.getByLabel("Article text in Markdown").scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/editor-text-${colorScheme}-${width}.png` });
    }
  }
});

test.describe("a visitor", () => {
  test.use(asVisitor);

  for (const path of ["/", "/about", ARTICLE, "/posts", "/tags/ai-agents", "/search?q=agent"]) {
    test(`${path} fits every width and is accessible in both themes`, async ({ page }) => {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        expect(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
        if (SHOTS && [390, 768, 1440].includes(width)) {
          await settled(page);
          await page.screenshot({ path: `${SHOTS}/${path.replace(/\W+/g, "_")}-light-${width}.png` });
        }
      }
      for (const [colorScheme, width] of [["light", 1440], ["dark", 1440], ["dark", 390]]) {
        await page.emulateMedia({ colorScheme });
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        await expectAccessible(page);
        if (SHOTS && path === ARTICLE) {
          await page.locator("table").first().scrollIntoViewIfNeeded();
          await page.waitForTimeout(300);
          await page.screenshot({ path: `${SHOTS}/article-body-${colorScheme}-${width}.png` });
          await page.evaluate(() => scrollTo(0, 0));
        }
        if (SHOTS && colorScheme === "dark") await page.screenshot({ path: `${SHOTS}/${path.replace(/\W+/g, "_")}-dark-${width}.png` });
      }
    });
  }

  test("contents, code copying, enlarging images and back to top", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(ARTICLE);
    const contents = page.getByRole("navigation", { name: "On this page" });
    await contents.getByRole("link", { name: "Part 3: rust" }).click();
    await expect(page).toHaveURL(`${ARTICLE}#part-3-rust`);
    await expect(contents.getByRole("link", { name: "Part 3: rust" })).toHaveAttribute("aria-current", "location");
    await contents.getByRole("link", { name: "Comparison" }).last().click();
    await expect(page).toHaveURL(`${ARTICLE}#comparison-1`);

    const code = page.locator("figure:has(pre[data-language=python])").first();
    await code.scrollIntoViewIfNeeded();
    await code.getByRole("button", { name: "Copy code" }).click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.replaceAll("\r\n", "\n")).toBe('from fastapi import FastAPI\n\napp = FastAPI()\n\n\n@app.get("/health")\ndef health() -> dict[str, str]:\n    return {"status": "ok"}');

    await page.getByRole("link", { name: /^Enlarge image/ }).click();
    const enlarged = page.getByRole("dialog", { name: "Enlarged image" });
    await expect(enlarged).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/enlarged-image.png` });
    await page.keyboard.press("Escape");
    await expect(enlarged).toBeHidden();

    await page.getByRole("button", { name: "Copy link" }).click();
    await expect(page.getByText("Link copied")).toBeVisible();
    await expect(page.getByRole("region", { name: "Related articles" })).toContainText("A shorter article");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/article-end.png` });
    await page.getByRole("link", { name: "Back to top" }).click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("the homepage links to topics and leaves articles to their own page", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("main")).not.toContainText("Reading experience");
    await page.getByRole("navigation", { name: "Topics and links" }).getByRole("link", { name: "Python" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/tags/python");
    await page.goto("/");
    await page.getByRole("link", { name: "Read articles" }).click();
    await expect(page.getByRole("region", { name: "Featured article" })).toContainText("Reading experience");
  });

  test("only items with a checkbox lose their bullet", async ({ page }) => {
    await page.goto(ARTICLE);
    const bullet = (text) => page.locator(".prose li", { hasText: text }).last().evaluate((item) => getComputedStyle(item).listStyleType);
    expect(await bullet("Keep instructions short")).toBe("disc");
    expect(await bullet("Measure recall")).toBe("none");
  });

  test("the article is complete without JavaScript", async ({ browser }) => {
    const page = await (await browser.newContext({ ...asVisitor, javaScriptEnabled: false, viewport: { width: 390, height: 844 } })).newPage();
    await page.goto(ARTICLE);
    await expect(page.getByText("Measured on made-up test data.")).toBeVisible();
    await page.getByText("On this page").first().click();
    await expect(page.getByRole("link", { name: "Part 1: python" }).first()).toBeVisible();
    await page.goto("/posts");
    await page.getByLabel("Search articles").fill("shorter");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("link", { name: "A shorter article" })).toBeVisible();
  });

  test("the chosen theme is remembered", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await page.getByRole("button", { name: /theme/ }).click();
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("the keyboard reaches the content first", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#content")).toBeFocused();
  });

  test("no page reports errors or blocked content", async ({ page }) => {
    const problems = [];
    page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
    page.on("pageerror", (error) => problems.push(error.message));
    for (const path of ["/", "/about", ARTICLE, "/posts", "/tags/ai-agents", "/search?q=agent"]) {
      await page.goto(path);
      await settled(page);
    }
    // Vercel's analytics scripts exist only on Vercel.
    expect(problems.filter((text) => !/_vercel|Failed to load resource.*404/.test(text))).toEqual([]);
  });
});
