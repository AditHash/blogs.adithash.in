import { expect, test } from "@playwright/test";
import { asOwner, drawImage, expectAccessible, expectSaved, markdown, writeArticle } from "./helpers.js";

test.use(asOwner);
const status = (page) => page.locator("header").getByRole("status");

test("opening a new article and leaving creates nothing", async ({ page }) => {
  const before = await (await page.request.get("/api/v1/admin/posts")).json();
  await page.goto("/admin/posts/new");
  await page.getByRole("link", { name: "Back to the dashboard" }).click();
  await expect(page).toHaveURL("/admin");
  const after = await (await page.request.get("/api/v1/admin/posts")).json();
  expect(after.items.length).toBe(before.items.length);
});

test("two tabs cannot overwrite each other silently", async ({ page, context }) => {
  await writeArticle(page, { title: "Two tabs", body: "Start" });
  const other = await context.newPage();
  await other.goto(page.url());
  await markdown(other).fill("From the other tab");
  await expectSaved(other);

  await markdown(page).fill("From this tab");
  await expect(status(page)).toHaveText("Conflict", { timeout: 10_000 });
  await expect(markdown(page)).toHaveValue("From this tab");
  await page.getByRole("button", { name: "Use the other version" }).click();
  await expect(markdown(page)).toHaveValue("From the other tab");

  await markdown(other).fill("Again elsewhere");
  await expectSaved(other);
  await markdown(page).fill("This one wins");
  await expect(status(page)).toHaveText("Conflict", { timeout: 10_000 });
  await page.getByRole("button", { name: "Keep what is here" }).click();
  await expectSaved(page);
  await other.reload();
  await expect(markdown(other)).toHaveValue("This one wins");
});

test("a failed save keeps the text, warns, and recovers", async ({ page, context }) => {
  await writeArticle(page, { title: "Offline", body: "Before" });
  await context.setOffline(true);
  await markdown(page).fill("Written on a train");
  await expect(status(page)).toHaveText("Not saved", { timeout: 10_000 });
  await expect(page.getByText("Your text is still here.")).toBeVisible();
  await expect(markdown(page)).toHaveValue("Written on a train");
  await context.setOffline(false);
  await expectSaved(page);
});

test("an expired session keeps the text", async ({ page, context }) => {
  await writeArticle(page, { title: "Session", body: "Before" });
  const cookies = await context.cookies();
  await context.clearCookies();
  await markdown(page).fill("Written after the session ended");
  await expect(page.getByText("Your session ended.")).toBeVisible({ timeout: 10_000 });
  await context.addCookies(cookies);
  await page.keyboard.press("Control+s");
  await expectSaved(page);
});

test("a failed upload blocks publishing until it is retried", async ({ page }) => {
  await writeArticle(page, { title: "Uploads", body: "Text" });
  const file = await drawImage(page, "diagram", { width: 400, height: 300 });
  await page.route("**/admin/media/*/content", (route) => route.abort());
  await page.locator('input[aria-label="Choose images"]').setInputFiles(file);
  await expect(page.getByText("diagram.png: Could not reach the server")).toBeVisible();

  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByRole("dialog")).toContainText("An image has not finished uploading");
  await expect(page.getByRole("dialog").getByRole("button", { name: "Publish" })).toBeDisabled();
  await page.keyboard.press("Escape");

  await page.unroute("**/admin/media/*/content");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(markdown(page)).toHaveValue(/!\[Describe this image\]\(\/media\/[0-9a-f-]{36}\/wide\)/, { timeout: 15_000 });
});

test("a disguised file is refused by the server", async ({ page }) => {
  await writeArticle(page, { title: "Fake image", body: "Text" });
  await page.locator('input[aria-label="Choose images"]').setInputFiles({
    name: "fake.png",
    mimeType: "image/png",
    buffer: Buffer.from("<script>alert(1)</script>"),
  });
  await expect(page.getByText("fake.png: This file is not a readable PNG, JPEG or WebP image")).toBeVisible();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(markdown(page)).toHaveValue(/^Text\s*$/);
});

test("toolbar, shortcuts, undo and live preview", async ({ page }) => {
  await writeArticle(page, { title: "Tools", body: "hello" });
  await markdown(page).press("Control+a");
  await page.keyboard.press("Control+b");
  await expect(markdown(page)).toHaveValue("**hello**");
  await expect(page.getByRole("region", { name: "Preview" }).locator("strong")).toHaveText("hello");
  await page.keyboard.press("Control+z");
  await expect(markdown(page)).toHaveValue("hello");
  await page.getByRole("button", { name: "Table" }).click();
  await expect(page.getByRole("region", { name: "Preview" }).locator("table")).toBeVisible();

  await page.getByRole("button", { name: "Full screen" }).click();
  await expect(page.getByRole("button", { name: "Leave full screen" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Full screen", exact: true })).toBeVisible();
});

test("a taken URL is explained, and the text is still saved", async ({ page }) => {
  await writeArticle(page, { title: "Same address", body: "One" });
  await page.goto("/admin/posts/new");
  await markdown(page).fill("Two");
  await page.getByLabel("Title", { exact: true }).fill("Same address");
  await expect(page.getByText("Another post already uses this URL")).toBeVisible({ timeout: 10_000 });
  await page.waitForURL(/\/edit$/);
  await page.reload().catch(() => {});
  await expect(markdown(page)).toHaveValue("Two");
});

test("editor and dashboard are accessible in both themes", async ({ page }) => {
  await writeArticle(page, { title: "Accessible", body: "# One\n\n```js\nconst a = 1; // note\n```" });
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await page.reload();
    await expect(page.getByRole("region", { name: "Preview" }).locator("pre")).toBeVisible();
    await expectAccessible(page);
    await page.getByRole("button", { name: "Publish" }).click();
    await expectAccessible(page);
    await page.keyboard.press("Escape");
  }
  await page.goto("/admin");
  await expectAccessible(page);
});
