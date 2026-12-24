import { expect, test } from "@playwright/test";
import { asOwner, asVisitor, expectAccessible, signIn } from "./helpers.js";

const API = "http://127.0.0.1:8100/api/v1";
const DRAFT = "/admin/posts/0f8fad5b-d9cb-469f-a165-70867728950e";

test.describe("visitors", () => {
  test.use(asVisitor);

  test("cannot open private pages", async ({ page }) => {
    for (const path of ["/admin", "/admin/posts/new", `${DRAFT}/edit`, `${DRAFT}/preview`]) {
      await page.goto(path);
      await expect(page, path).toHaveURL("/admin/login");
    }
    await expectAccessible(page);
  });

  test("get nothing from the API, through the site or directly", async ({ request }) => {
    for (const base of ["/api/v1", API]) {
      for (const path of ["/admin/posts", "/admin/activity", "/auth/me", DRAFT]) {
        expect((await request.get(base + path)).status(), base + path).toBe(401);
      }
      expect((await request.post(`${base}/admin/posts`, { data: {} })).status()).toBe(401);
    }
    expect((await request.post("/admin/render", { data: { markdown: "x", media: [] } })).status()).toBe(401);
  });

  test("with another GitHub account are refused", async ({ page }) => {
    await signIn(page, "stranger");
    await expect(page).toHaveURL("/admin/login?error=denied");
    await expect(page.getByText("does not have access")).toBeVisible();
    expect((await page.request.get("/api/v1/auth/me")).status()).toBe(401);
  });

  test("cannot refresh pages without the secret", async ({ request }) => {
    const send = (authorization, tags = ["content"]) =>
      request.post("/api/revalidate", { data: { tags }, headers: { authorization } });
    expect((await send("Bearer wrong")).status()).toBe(401);
    const secret = "Bearer only-for-local-browser-tests-0123456789";
    expect((await send(secret, ["_N_T_/"])).status()).toBe(400);
    expect((await send(secret)).status()).toBe(200);
  });
});

test.describe("the owner", () => {
  test("can sign out, which ends the session on the server", async ({ browser }) => {
    const context = await browser.newContext(asVisitor);
    const page = await context.newPage();
    await signIn(page);
    await expect(page).toHaveURL("/admin");
    const cookies = await context.cookies();
    const session = cookies.find((cookie) => cookie.name === "__Host-session");
    expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax", path: "/" });
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL("/admin/login");
    await context.addCookies(cookies);
    expect((await page.request.get("/api/v1/auth/me")).status()).toBe(401);
  });

  test("changes need proof that they come from the dashboard", async ({ browser }) => {
    const context = await browser.newContext(asOwner);
    const attempt = await context.request.post("/api/v1/admin/posts", { data: {}, headers: { Origin: "https://evil.test" } });
    expect(attempt.status()).toBe(403);
  });
});

test("a refresh is repeated, to catch pages that were being rendered", async ({ request }) => {
  const cache = async () => (await request.get("/")).headers()["x-nextjs-cache"];
  const response = await request.post("/api/revalidate", {
    headers: { authorization: "Bearer only-for-local-browser-tests-0123456789" },
    data: { tags: ["content"] },
  });
  expect(response.status()).toBe(200);
  expect(await cache()).toBe("MISS");
  expect(await cache()).toBe("HIT");
  await new Promise((resolve) => setTimeout(resolve, 6000));
  expect(await cache()).toBe("MISS");
});

test("security headers and caching", async ({ request }) => {
  const home = (await request.get("/")).headers();
  expect(home["content-security-policy"]).toContain("connect-src 'self';");
  expect(home["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(home["x-content-type-options"]).toBe("nosniff");
  const login = (await request.get("/admin/login")).headers();
  expect(login["content-security-policy"]).toContain("connect-src 'self' https://vercel.com;");
  expect(login["cache-control"]).toContain("no-store");
  expect(login["x-robots-tag"]).toBe("noindex");
});

test("unknown addresses are 404 on every kind of page", async ({ request }) => {
  const missing = ["/nothing", "/posts/nothing", "/tags/nothing", "/posts?cursor=bad", "/og/nothing", "/media/x/wide", "/media/0f8fad5b-d9cb-469f-a165-70867728950e/wide", "/media/0f8fad5b-d9cb-469f-a165-70867728950e/original"];
  for (const path of missing) {
    const status = (await request.get(path)).status();
    expect([400, 404], `${path} gave ${status}`).toContain(status);
  }
});
