// Toolbar actions. Each takes the text and selection, and returns what to replace:
// { start, end, text, select: [from, to] }, with `select` relative to `start`.

const wrap = (before, after, placeholder) => (value, start, end) => {
  const selected = value.slice(start, end);
  const marked =
    value.slice(start - before.length, start) === before && value.slice(end, end + after.length) === after;
  if (selected && marked) {
    return { start: start - before.length, end: end + after.length, text: selected, select: [0, selected.length] };
  }
  const inner = selected || placeholder;
  return { start, end, text: before + inner + after, select: [before.length, before.length + inner.length] };
};

const eachLine = (change) => (value, start, end) => {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const next = value.indexOf("\n", end);
  const to = next === -1 ? value.length : next;
  const text = change(value.slice(from, to).split("\n")).join("\n");
  return { start: from, end: to, text, select: [0, text.length] };
};

const prefix = (mark, pattern) =>
  eachLine((lines) =>
    lines.every((line) => pattern.test(line))
      ? lines.map((line) => line.replace(pattern, ""))
      : lines.map((line, index) => (typeof mark === "function" ? mark(index) : mark) + line),
  );

const heading = (mark) =>
  eachLine((lines) =>
    lines.map((line) => (line.startsWith(`${mark} `) ? line.slice(mark.length + 1) : `${mark} ${line.replace(/^#+\s+/, "")}`)),
  );

/** Blocks need an empty line before and after them. */
export const block = (text, select = [0, 0]) => (value, start, end) => {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const trail = after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
  return { start, end, text: lead + text + trail, select: select.map((position) => position + lead.length) };
};

const codeBlock = (value, start, end) => {
  const code = value.slice(start, end) || "code";
  return block(`\`\`\`python\n${code}\n\`\`\``, [3, 9])(value, start, end);
};

const TABLE = "| Column | Column |\n| --- | --- |\n| Text | Text |";

export const edits = {
  bold: wrap("**", "**", "bold text"),
  italic: wrap("*", "*", "italic text"),
  code: wrap("`", "`", "code"),
  link: (value, start, end) => {
    const label = value.slice(start, end) || "link text";
    const text = `[${label}](https://)`;
    return { start, end, text, select: [label.length + 3, text.length - 1] };
  },
  heading2: heading("##"),
  heading3: heading("###"),
  quote: prefix("> ", /^> ?/),
  bullets: prefix("- ", /^[-*] /),
  numbers: prefix((index) => `${index + 1}. `, /^\d+\. /),
  codeBlock,
  table: block(TABLE, [2, 8]),
  indent: eachLine((lines) => lines.map((line) => `  ${line}`)),
  outdent: eachLine((lines) => lines.map((line) => line.replace(/^ {1,2}/, ""))),
};
