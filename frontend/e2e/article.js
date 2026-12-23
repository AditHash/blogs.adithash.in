// A long article for tests: over 3,000 words with code, tables, repeated headings and images.
const paragraph =
  "An agent only knows what is in its context, so the work is deciding what goes in, what stays out and when. " +
  "Every token costs attention as well as money, and old tool results are usually the first thing to remove. ";

const code = {
  python: 'from fastapi import FastAPI\n\napp = FastAPI()\n\n\n@app.get("/health")\ndef health() -> dict[str, str]:\n    return {"status": "ok"}',
  javascript: "const response = await fetch('/api/v1/posts');\nconst { items } = await response.json();",
  rust: 'fn main() {\n    println!("Hello");\n}',
  cpp: "#include <iostream>\n\nint main() {\n    std::cout << 1;\n}",
  sql: "select title from revisions where search_vector @@ websearch_to_tsquery('agents');",
  json: '{ "model": "example", "max_tokens": 1024 }',
  yaml: "steps:\n  - run: npm test",
  bash: "uv run pytest -q",
};

const wideTable = [
  "| Strategy | Tokens used | Latency | Recall | Works with streaming | Notes |",
  "| --- | ---: | ---: | ---: | --- | --- |",
  "| Keep everything | 180,000 | 9.2 s | 0.71 | Yes | Simple, slow and expensive |",
  "| Sliding window | 24,000 | 2.1 s | 0.58 | Yes | Forgets early decisions |",
  "| Summaries | 31,000 | 3.4 s | 0.83 | Partly | Needs a second call |",
].join("\n");

const sections = Object.entries(code).map(
  ([language, sample], index) =>
    `## Part ${index + 1}: ${language}\n\n${paragraph.repeat(9)}\n\n### Example\n\n\`\`\`${language} title="example.${language}"\n${sample}\n\`\`\`\n\n${paragraph.repeat(2)}`,
);

export const longArticle = [
  `${paragraph.repeat(2)}Read the [FastAPI documentation](https://fastapi.tiangolo.com) first.`,
  "> Context is a budget, not a bucket.",
  "- Keep instructions short\n- Remove stale results\n  - Especially large ones\n- [x] Measure recall",
  ...sections,
  `## Comparison\n\n${wideTable}`,
  `## Comparison\n\nThe same heading twice, with \`inline code\` and a note.[^1]\n\n[^1]: Measured on made-up test data.`,
].join("\n\n");
