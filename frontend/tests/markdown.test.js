import assert from "node:assert/strict";
import { test } from "node:test";
import { renderForFeed, renderMarkdown } from "../src/lib/markdown.js";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const html = async (source, options) => (await renderMarkdown(source, options)).html;

test("scripts, raw HTML and unsafe links are removed", async () => {
  const attacks = [
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    '<a href="javascript:alert(1)">x</a>',
    "[x](javascript:alert(1))",
    "[x](JaVaScRiPt:alert(1))",
    "[x](data:text/html,<script>alert(1)</script>)",
    "![x](javascript:alert(1))",
    "<iframe src=https://evil.test></iframe>",
    '<div style="position:fixed">x</div>',
    '![x](/media/a"onerror="alert(1)/wide)',
  ];
  for (const attack of attacks) {
    for (const output of [await html(attack), await renderForFeed(attack)]) {
      const markup = output.replace(/>[^<]*</g, "><");
      assert.doesNotMatch(markup, /<script|<iframe|\son\w+=|javascript:|data:text|style="position/i, attack);
    }
  }
});

test("uploaded images get sizes, a caption and a link to enlarge", async () => {
  const source = `![A diagram](/media/${ID}/wide "How it works")`;
  const output = await html(source, { media: [{ id: ID, width: 900, height: 450 }] });
  assert.match(output, /<figure class="image"><a href="[^"]+\/wide" class="zoom" aria-label="Enlarge image: A diagram">/);
  assert.match(output, /width="900" height="450"/);
  // 900 pixels wide, so there is no use in listing a 1024 or 1920 version.
  assert.match(output, new RegExp(`srcset="/media/${ID}/small 640w, /media/${ID}/medium 900w"`));
  assert.match(output, /<figcaption>How it works<\/figcaption>/);
});

test("drafts load images from the private path", async () => {
  const output = await html(`![x](/media/${ID}/wide)`, { mediaBase: "/api/v1/admin/media" });
  assert.match(output, new RegExp(`src="/api/v1/admin/media/${ID}/wide"`));
  assert.doesNotMatch(output, /"\/media\//);
});

test("images from other sites become links", async () => {
  assert.match(await html("![Chart](https://example.com/a.png)"), /<a href="https:\/\/example.com\/a.png">Chart<\/a>/);
  assert.doesNotMatch(await html("![x](//example.com/a.png)"), /<img/);
});

test("the page keeps one H1, and headings can be linked", async () => {
  const { html: output, headings } = await renderMarkdown("# Top\n\n## Same\n\n## Same\n\n### Deep `code`");
  assert.doesNotMatch(output, /<h1/);
  assert.deepEqual(headings, [
    { id: "top", text: "Top", level: 2 },
    { id: "same", text: "Same", level: 2 },
    { id: "same-1", text: "Same", level: 2 },
    { id: "deep-code", text: "Deep code", level: 3 },
  ]);
  assert.match(output, /<h2 id="same-1">Same<a href="#same-1" class="anchor"/);
});

test("code is highlighted in every promised language", async () => {
  const samples = {
    python: "def f(): return 1", javascript: "const a = 1;", rust: "fn main() {}", cpp: "int main() { return 0; }",
    sql: "select 1 from a", json: '{"a": 1}', yaml: "a: 1", bash: "echo hi",
  };
  for (const [language, code] of Object.entries(samples)) {
    const output = await html(`\`\`\`${language} title="file" {1}\n${code}\n\`\`\``);
    assert.match(output, new RegExp(`data-language="${language}"`));
    assert.ok(new Set(output.match(/--shiki-light:#\w+/g)).size > 1, `${language} has one colour only`);
    assert.match(output, /data-rehype-pretty-code-title[^>]*>file</);
    assert.match(output, /data-highlighted-line/);
  }
});

test("unknown languages and stray HTML in code still show as text", async () => {
  assert.match(await html("```made-up\n<b>hi</b>\n```"), /&#x3C;b>hi/);
});

test("tables scroll by keyboard, and tasks and footnotes are labelled", async () => {
  assert.match(await html("| a |\n| --- |\n| b |"), /<div class="table" role="region" aria-label="Table 1" tabindex="0"><table>/);
  // Screen readers need a different name for each table on a page.
  assert.match(await html("| a |\n| --- |\n\ntext\n\n| b |\n| --- |"), /aria-label="Table 2"/);
  assert.match(await html("- [x] Ship"), /aria-label="Done"/);
  const footnote = await html("Text[^1]\n\n[^1]: Note");
  const target = /href="#([^"]+fn-1)"/.exec(footnote)[1];
  assert.match(footnote, new RegExp(`id="${target}"`));
});

test("the feed uses full addresses and formats importers can read", async () => {
  const output = await renderForFeed(`[Home](/)\n\n![A](/media/${ID}/wide)\n\n\`\`\`python\nx = 1\n\`\`\``);
  assert.match(output, /href="https:\/\/blogs.adithash.in\/"/);
  assert.match(output, new RegExp(`src="https://blogs.adithash.in/media/${ID}/feed"`));
  assert.match(output, /<pre><code class="language-python">x = 1/);
});
