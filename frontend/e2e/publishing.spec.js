import { expect, test } from "@playwright/test";
import { longArticle } from "./article.js";
import { asOwner, asVisitor, drawImage, expectSaved, manage, markdown, publish, writeArticle } from "./helpers.js";

test.use(asOwner);

test("an article from first draft to archive and back", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const visitor = await (await browser.newContext(asVisitor)).newPage();
  const read = async (path) => {
    const response = await visitor.request.get(path);
    return { status: response.status(), text: await response.text() };
  };
  const slug = "context-engineering-for-ai-agents";
  const url = `/posts/${slug}`;

  await test.step("write a long article with images", async () => {
    await writeArticle(page, {
      title: "Context engineering for AI agents",
      description: "What to keep, what to drop and how to measure the difference.",
      topics: "AI agents, Python",
      body: longArticle,
    });
    expect(longArticle.split(/\s+/).length).toBeGreaterThan(3000);
    await expect(page.getByLabel("URL")).toHaveValue(slug);

    // One image through the file picker, one pasted, one dropped.
    await markdown(page).press("Control+Home");
    await page.locator('input[aria-label="Choose images"]').setInputFiles(await drawImage(page, "Agent"));
    await expect(markdown(page)).toHaveValue(/\/media\/[0-9a-f-]{36}\/wide/, { timeout: 20_000 });
    for (const [type, holder] of [["paste", "clipboardData"], ["drop", "dataTransfer"]]) {
      const { buffer } = await drawImage(page, type, { width: 900, height: 500 });
      await markdown(page).evaluate(
        async (box, [type, holder, base64]) => {
          const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
          const files = new DataTransfer();
          files.items.add(new File([bytes], `${type}.png`, { type: "image/png" }));
          const event = type === "paste" ? new ClipboardEvent(type, { [holder]: files, bubbles: true, cancelable: true }) : new DragEvent(type, { [holder]: files, bubbles: true, cancelable: true });
          box.dispatchEvent(event);
        },
        [type, holder, buffer.toString("base64")],
      );
    }
    await expect.poll(async () => (await markdown(page).inputValue()).match(/\/media\//g)?.length, { timeout: 20_000 }).toBe(3);
    await markdown(page).fill((await markdown(page).inputValue()).replaceAll("Describe this image", "Request path"));

    await page.locator('input[aria-label="Choose a cover image"]').setInputFiles(await drawImage(page, "Cover", { width: 1800, height: 945 }));
    await page.getByLabel("Cover description").fill("Three boxes: cover, API and database");
    await expectSaved(page);
  });

  await test.step("reopen it and preview it privately", async () => {
    const written = await markdown(page).inputValue();
    await page.reload();
    await expect(markdown(page)).toHaveValue(written);
    await expect(page.getByLabel("Topics")).toHaveValue("AI agents, Python");

    const [preview] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Preview" }).first().click()]);
    await expect(preview.getByText("Readers cannot see this page.")).toBeVisible();
    await expect(preview.getByRole("heading", { level: 1 })).toHaveText("Context engineering for AI agents");
    await expect.poll(() => preview.locator("article img").first().evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);

    // Nothing private is reachable without the session.
    const privateImage = await preview.locator(".prose img").first().getAttribute("src");
    expect((await read(privateImage)).status).toBe(401);
    expect((await read(privateImage.replace("/api/v1/admin", ""))).status).toBe(404);
    expect((await read(url)).status).toBe(404);
    expect((await read(`/og/${slug}`)).status).toBe(404);
    await visitor.goto(preview.url());
    await expect(visitor).toHaveURL("/admin/login");
    await preview.close();
  });

  let image;
  await test.step("publish it, without a rebuild", async () => {
    await publish(page);
    const { status, text } = await read(url);
    expect(status).toBe(200);
    // The whole article is in the HTML, before any JavaScript runs.
    expect(text).toContain("Measured on made-up test data.");
    expect(text).toContain(`<link rel="canonical" href="https://blogs.adithash.in${url}"/>`);
    expect(text).not.toContain("/api/v1/admin/media");
    expect(text.match(/<h1/g)).toHaveLength(1);

    await visitor.goto(url);
    const data = JSON.parse(await visitor.locator('script[type="application/ld+json"]').textContent());
    expect(data).toMatchObject({ "@type": "BlogPosting", headline: "Context engineering for AI agents", author: { name: "Aditya Dey" } });
    const share = await visitor.locator('meta[property="og:image"]').getAttribute("content");
    expect(share).toMatch(/^https:\/\/blogs\.adithash\.in\/media\/[0-9a-f-]{36}\/social$/);
    const shareImage = await visitor.request.get(new URL(share).pathname);
    expect(shareImage.headers()["content-type"]).toBe("image/jpeg");

    image = await visitor.locator(".prose img").first().getAttribute("src");
    expect((await visitor.request.get(image)).headers()["content-type"]).toBe("image/webp");
    for (const picture of await visitor.locator("article img").all()) {
      await picture.scrollIntoViewIfNeeded();
      await expect.poll(() => picture.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0);
    }
  });

  await test.step("find it on every public page", async () => {
    const title = "Context engineering for AI agents";
    for (const path of ["/posts", "/tags/ai-agents", "/search?q=recall", "/feed.xml"]) {
      expect((await read(path)).text, path).toContain(title);
    }
    const sitemap = (await read("/sitemap.xml")).text;
    expect(sitemap).toContain(`https://blogs.adithash.in${url}`);
    expect(sitemap).toContain("https://blogs.adithash.in/tags/ai-agents");
    const feed = (await read("/feed.xml")).text;
    const feedImage = /https:\/\/blogs\.adithash\.in(\/media\/[0-9a-f-]{36}\/feed)/.exec(feed)[1];
    expect((await visitor.request.get(feedImage)).headers()["content-type"]).toMatch(/^image\/(png|jpeg)$/);
    expect(await visitor.evaluate((xml) => new DOMParser().parseFromString(xml, "text/xml").querySelector("parsererror")?.textContent, feed)).toBeUndefined();
  });

  await test.step("edit it privately while readers keep the old version", async () => {
    await page.getByLabel("Title", { exact: true }).fill("A new title");
    await page.getByLabel("Topics").fill("AI agents, Rust");
    await markdown(page).fill("Unfinished secret rewrite.");
    await expectSaved(page);
    for (const path of [url, "/", "/feed.xml", "/posts", "/search?q=secret"]) {
      const { text } = await read(path);
      expect(text, path).not.toContain("A new title");
      expect(text, path).not.toContain("Unfinished secret");
    }
    expect((await read("/tags/rust")).status).toBe(404);
    expect((await read(image)).status).toBe(200);
  });

  await test.step("publish the update everywhere at the same URL", async () => {
    await publish(page);
    for (const path of [url, "/posts", "/feed.xml", "/tags/rust"]) expect((await read(path)).text, path).toContain("A new title");
    expect((await read("/tags/python")).status).toBe(404);
    // The images are no longer used by the live version.
    expect((await read(image)).status).toBe(404);
  });

  await test.step("restore the first version", async () => {
    await page.getByRole("button", { name: "Published versions" }).click();
    await page.getByRole("button", { name: "Restore version 1" }).click();
    await page.getByRole("button", { name: "Replace draft" }).click();
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Context engineering for AI agents");
    expect((await read(url)).text).toContain("A new title");
    await publish(page);
    expect((await read(url)).text).toContain("Measured on made-up test data.");
    expect((await read(image)).status).toBe(200);
  });

  await test.step("feature it on the Articles page", async () => {
    await page.getByRole("button", { name: "Feature on Articles page" }).click();
    await expect(page.getByText("This article is featured on the Articles page.")).toBeVisible();
    await visitor.goto("/posts");
    await expect(visitor.getByRole("region", { name: "Featured article" })).toContainText("Context engineering");
  });

  // A page being rendered at the moment of the change is removed by the second refresh.
  const expectHidden = () =>
    expect(async () => {
      for (const path of [url, image, `/og/${slug}`, "/tags/ai-agents"]) expect((await read(path)).status, path).toBe(404);
      for (const path of ["/", "/feed.xml", "/sitemap.xml"]) expect((await read(path)).text, path).not.toContain(slug);
    }).toPass({ timeout: 10_000 });

  await test.step("withdraw, archive and recover it", async () => {
    await manage(page, "Unpublish");
    await expectHidden();
    await publish(page);
    expect((await read(url)).status).toBe(200);
    expect((await read(image)).status).toBe(200);

    await manage(page, "Archive");
    await expectHidden();
    await expect(markdown(page)).not.toBeEditable();
    await page.getByRole("button", { name: "Unarchive" }).click();
    await expect(markdown(page)).toBeEditable();
    await expect(markdown(page)).toHaveValue(/Measured on made-up test data/);
    await expectHidden();
  });
});
