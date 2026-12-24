import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypePrettyCode from "rehype-pretty-code";
import rehypeStringify from "rehype-stringify";
import { SKIP, visit } from "unist-util-visit";
import { imageProps, PUBLIC_MEDIA } from "./images.js";
import { SITE } from "./site.js";

const UPLOADED = /^\/media\/([0-9a-f-]{36})\/\w+$/i;

const textOf = (node) => node.value ?? (node.children ?? []).map(textOf).join("");
const element = (tagName, properties, children) => ({
  type: "element",
  tagName,
  properties,
  children,
});

/** The page title is the only H1, so "# Heading" in an article becomes an H2. */
function demoteTopHeadings() {
  return (tree) =>
    visit(tree, "element", (node) => {
      if (node.tagName === "h1") node.tagName = "h2";
    });
}

function collectHeadings() {
  return (tree, file) => {
    file.data.headings = tree.children
      .filter((node) => node.tagName === "h2" || node.tagName === "h3")
      .map((node) => ({ id: node.properties.id, text: textOf(node), level: +node.tagName[1] }));
  };
}

function linkHeadings() {
  return (tree) => {
    for (const node of tree.children) {
      if (!/^h[2-4]$/.test(node.tagName)) continue;
      const label = `Link to “${textOf(node)}”`;
      node.children.push(
        element("a", { href: `#${node.properties.id}`, className: ["anchor"], ariaLabel: label }, [
          { type: "text", value: "#" },
        ]),
      );
    }
  };
}

function layOutImages({ base, media }) {
  const dimensions = new Map(media.map((item) => [item.id, item]));

  return (tree) => {
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "img") return;
      const { src = "", alt = "" } = node.properties;
      const id = UPLOADED.exec(src)?.[1].toLowerCase();
      if (!id && (!src.startsWith("/") || src.startsWith("//"))) {
        // The security policy blocks images from other sites, so offer a link instead.
        parent.children[index] = src
          ? element("a", { href: src }, [{ type: "text", value: alt || src }])
          : { type: "text", value: alt };
        return SKIP;
      }
      node.properties = {
        ...node.properties,
        ...(id && imageProps(base, id, dimensions.get(id))),
        ...(id && { sizes: "(min-width: 768px) 720px, 100vw" }),
        loading: "lazy",
        decoding: "async",
      };
    });

    // An image alone in its paragraph becomes a figure, and its title becomes the caption.
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "p") return;
      const content = node.children.filter((child) => child.type !== "text" || child.value.trim());
      if (content.length !== 1 || content[0].tagName !== "img") return;
      const [image] = content;
      const { title, ...properties } = image.properties;
      image.properties = properties;
      parent.children[index] = element("figure", { className: ["image"] }, [
        // Without JavaScript this opens the image. With it, the image enlarges in place.
        element("a", { href: properties.src, className: ["zoom"], ariaLabel: `Enlarge image: ${properties.alt || "no description"}` }, [image]),
        ...(title ? [element("figcaption", {}, [{ type: "text", value: title }])] : []),
      ]);
      return SKIP;
    });
  };
}

function finishTablesAndTasks() {
  return (tree) => {
    let tables = 0;
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName === "input") {
        node.properties.ariaLabel = node.properties.checked ? "Done" : "To do";
      }
      if (node.tagName !== "table") return;
      tables += 1;
      parent.children[index] = element(
        "div",
        { className: ["table"], role: "region", ariaLabel: `Table ${tables}`, tabIndex: 0 },
        [node],
      );
      return SKIP;
    });
  };
}

/** Other sites need full addresses, and cannot all read WebP. */
function useAbsoluteUrls() {
  return (tree) =>
    visit(tree, "element", (node) => {
      const { src, href } = node.properties;
      if (src) {
        const id = UPLOADED.exec(src)?.[1];
        node.properties = {
          src: new URL(id ? `/media/${id}/feed` : src, SITE.url).href,
          alt: node.properties.alt ?? "",
          ...(node.properties.title && { title: node.properties.title }),
        };
      }
      if (href?.startsWith("/")) node.properties.href = new URL(href, SITE.url).href;
    });
}

// Raw HTML is dropped by remark-rehype. Sanitizing then removes unsafe links and attributes.
// It runs before our own markup is added, so that markup does not need to be allowed here.
const base = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype)
  .use(rehypeSanitize, { ...defaultSchema, clobber: [] })
  .use(demoteTopHeadings)
  .freeze();

/** `media` lists the dimensions of uploaded images. `mediaBase` is where to load them from. */
export async function renderMarkdown(source, { media = [], mediaBase = PUBLIC_MEDIA } = {}) {
  const file = await base()
    .use(layOutImages, { base: mediaBase, media })
    .use(rehypeSlug)
    .use(collectHeadings)
    .use(linkHeadings)
    .use(finishTablesAndTasks)
    .use(rehypePrettyCode, {
      theme: { light: "github-light-high-contrast", dark: "github-dark-high-contrast" },
      keepBackground: false,
      defaultLang: { block: "plaintext" },
    })
    .use(rehypeStringify)
    .process(source);
  return { html: String(file), headings: file.data.headings };
}

export async function renderForFeed(source) {
  return String(await base().use(useAbsoluteUrls).use(rehypeStringify).process(source));
}
