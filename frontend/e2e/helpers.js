import { expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

export const SESSION = "test-results/owner-session.json";
export const asOwner = { storageState: SESSION };
export const asVisitor = { storageState: { cookies: [], origins: [] } };

/** Go through the real sign-in, with GitHub's own page replaced by an instant answer. */
export async function signIn(page, code = "owner") {
  await page.route("**/api/v1/auth/github", async (route) => {
    const answer = await route.fetch({ maxRedirects: 0 });
    const target = new URL(answer.headers().location);
    expect(target.origin + target.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(target.searchParams.get("code_challenge_method")).toBe("S256");
    expect(target.searchParams.has("scope")).toBe(false);
    const back = new URL(target.searchParams.get("redirect_uri"));
    back.search = new URLSearchParams({ code, state: target.searchParams.get("state") });
    await route.fulfill({
      status: 200,
      headers: { "content-type": "text/html", "set-cookie": answer.headers()["set-cookie"] },
      body: `<script>location.replace(${JSON.stringify(back.href)})</script>`,
    });
  });
  await page.goto("/admin/login");
  await page.getByRole("link", { name: "Continue with GitHub" }).click();
}

/** Draw a real image in the browser, so no binary fixtures are needed. */
export async function drawImage(page, name, { width = 1600, height = 900, text = name } = {}) {
  const base64 = await page.evaluate(
    ([width, height, text]) => {
      const canvas = Object.assign(document.createElement("canvas"), { width, height });
      const pen = canvas.getContext("2d");
      pen.fillStyle = "#f7f7f7";
      pen.fillRect(0, 0, width, height);
      pen.fillStyle = pen.strokeStyle = "#0a0a0a";
      pen.lineWidth = 4;
      pen.font = `${Math.round(height / 14)}px sans-serif`;
      for (const [index, label] of [text, "API", "Database"].entries()) {
        const x = width * (0.06 + index * 0.32);
        pen.strokeRect(x, height * 0.4, width * 0.24, height * 0.2);
        pen.fillText(label, x + 20, height * 0.52, width * 0.22);
      }
      return canvas.toDataURL("image/png").split(",")[1];
    },
    [width, height, text],
  );
  return { name: `${name}.png`, mimeType: "image/png", buffer: Buffer.from(base64, "base64") };
}

export const markdown = (page) => page.getByLabel("Article text in Markdown");

export async function expectSaved(page) {
  await expect(page.locator("header").getByRole("status")).toHaveText("Saved", { timeout: 10_000 });
}

export async function writeArticle(page, { title, description = "A short description.", topics = "", body }) {
  await page.goto("/admin/posts/new");
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Description", { exact: true }).fill(description);
  if (topics) await page.getByLabel("Topics").fill(topics);
  await markdown(page).fill(body);
  await expectSaved(page);
  await page.waitForURL(/\/admin\/posts\/[0-9a-f-]{36}\/edit$/);
}

export async function publish(page) {
  await page.getByRole("button", { name: /^Publish( update)?$/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Publish( update)?$/ }).click();
  await expect(dialog.getByText("Readers can see it now.")).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole("button", { name: "Keep writing" }).click();
}

export async function manage(page, action) {
  await page.getByRole("button", { name: action }).click();
  await page.getByRole("dialog").getByRole("button", { name: action }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

export async function expectAccessible(page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const summary = violations.map(({ id, nodes }) => `${id}: ${nodes.slice(0, 4).map((node) => `${node.target} ${node.any[0]?.message ?? ""}`).join(" | ")}`);
  expect(summary).toEqual([]);
}
