// Prepares a GitHub profile README for the About page.

const HTML_BLOCK = /<(div|p|sub|table|details|picture)\b[^>]*>[\s\S]*?<\/\1>/gi;
const HEADING = /^(#{1,6})\s+\S/;
const DIVIDER = /^(-{3,}|\*{3,}|_{3,})$/;

/**
 * Raw HTML (banners, badges, live counters) cannot be shown here, so it is removed along with
 * any heading left without text. The remaining headings are shifted to start at level two.
 */
export function profileMarkdown(readme) {
  const lines = readme.replace(/\r\n/g, "\n").replace(HTML_BLOCK, "").split("\n");
  const kept = lines.filter((line, index) => {
    if (!HEADING.test(line)) return true;
    const next = lines.slice(index + 1).find((later) => later.trim());
    return next && !HEADING.test(next) && !DIVIDER.test(next.trim());
  });
  const levels = kept.flatMap((line) => HEADING.exec(line)?.[1].length ?? []);
  const shift = 2 - Math.min(...levels);
  return kept
    .map((line) => (HEADING.test(line) ? line.replace(/^#+/, (marks) => "#".repeat(Math.min(6, marks.length + shift))) : line))
    .join("\n")
    .trim();
}

/** The first ordinary paragraph, as plain text. */
export function introduction(markdown) {
  const paragraph = markdown.split(/\n\s*\n/).find((block) => /^[A-Za-z*_"“]/.test(block.trim()));
  if (!paragraph) return null;
  return paragraph
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const firstSentence = (text) => /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
