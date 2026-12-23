import { expect, test } from "@playwright/test";
import { SESSION, signIn } from "./helpers.js";

test("the owner signs in with GitHub", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL("/admin");
  await expect(page.getByText("Nothing here yet. Start your first article.")).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("The first article is on its way.")).toBeVisible();
  await page.context().storageState({ path: SESSION });
});
