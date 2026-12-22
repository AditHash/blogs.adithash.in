import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSlug from "rehype-slug";
import rehypePrettyCode from "rehype-pretty-code";
import rehypeStringify from "rehype-stringify";

const textOf = (node) => node.value ?? (node.children ?? []).map(textOf).join("");

function collectHeadings() {
  return (tree, file) => {
    file.data.headings = tree.children
      .filter((node) => node.tagName === "h2")
      .map((node) => ({ id: node.properties.id, text: textOf(node) }));
  };
}

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype)
  .use(rehypeSlug)
  .use(collectHeadings)
  .use(rehypePrettyCode, {
    theme: { light: "github-light", dark: "github-dark-dimmed" },
    keepBackground: false,
    defaultLang: { block: "plaintext" },
  })
  .use(rehypeStringify);

export async function renderMarkdown(source) {
  const file = await processor.process(source);
  return { html: String(file), headings: file.data.headings };
}
