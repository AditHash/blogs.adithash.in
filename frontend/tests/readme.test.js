import assert from "node:assert/strict";
import { test } from "node:test";
import { firstSentence, introduction, profileMarkdown } from "../src/lib/readme.js";

const readme = `<div align="center">
  <img src="./banner.svg" />
  <p>Badges</p>
</div>

### About me

I build **Python APIs** and [agents](https://example.com). I like tools.

### Activity

<div align="center"><img src="https://stats.example/api" /></div>

<sub>Rendered elsewhere.</sub>

---

#### Contact

Say hello.`;

test("banners, counters and the headings they leave empty are removed", () => {
  const markdown = profileMarkdown(readme);
  assert.equal(
    markdown.replace(/\n{2,}/g, "\n\n"),
    "## About me\n\nI build **Python APIs** and [agents](https://example.com). I like tools.\n\n---\n\n### Contact\n\nSay hello.",
  );
});

test("the introduction is plain text", () => {
  const text = introduction(profileMarkdown(readme));
  assert.equal(text, "I build Python APIs and agents. I like tools.");
  assert.equal(firstSentence(text), "I build Python APIs and agents.");
});

test("a README without headings or text still works", () => {
  assert.equal(profileMarkdown("Hello"), "Hello");
  assert.equal(introduction(profileMarkdown("<div>Only a banner</div>")), null);
});
