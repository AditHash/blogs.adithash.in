// The editor's rules, kept free of React so they can be tested directly.

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const ALT_PLACEHOLDER = "Describe this image";

export const emptyDraft = {
  title: "",
  slug: "",
  description: "",
  body_markdown: "",
  tags: [],
  cover_media_id: null,
  cover_alt: "",
};

export const draftFrom = (post) =>
  Object.fromEntries(Object.keys(emptyDraft).map((name) => [name, post[name] ?? emptyDraft[name]]));

export const parseTags = (text) =>
  text.split(",").map((tag) => tag.trim()).filter(Boolean);

export const suggestSlug = (title) =>
  title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 100)
    .replace(/^-|-$/g, "");

/** Problems that would make the server refuse a field. Other fields can still be saved. */
export function fieldProblems(draft, takenSlug) {
  const problems = {};
  if (draft.slug && !SLUG.test(draft.slug)) {
    problems.slug = "Use lowercase letters and numbers, separated by single hyphens";
  } else if (draft.slug && draft.slug === takenSlug) {
    problems.slug = "Another post already uses this URL";
  }
  if (draft.tags.length > 10) problems.tags = "Use at most 10 topics";
  else if (draft.tags.some((tag) => tag.length > 50)) problems.tags = "Keep each topic under 50 characters";
  else if (draft.tags.some((tag) => !/[\p{L}\p{N}]/u.test(tag))) problems.tags = "Each topic needs a letter or number";
  return problems;
}

/** What to send: fields that differ from the last save, without those that have problems. */
export function changedFields(draft, saved, problems = {}) {
  return Object.fromEntries(
    Object.entries(draft)
      .filter(([name, value]) => !problems[name] && JSON.stringify(value) !== JSON.stringify(saved[name]))
      // An empty address means "not chosen yet".
      .map(([name, value]) => [name, name === "slug" ? value || null : value]),
  );
}

const PENDING_UPLOAD = /\]\(upload:[\w-]+\)/;

/** `blocking` items stop publication. `advice` items are worth a second look. */
export function publishChecks(draft, problems) {
  const blocking = Object.values(problems);
  if (!draft.title.trim()) blocking.push("Add a title");
  if (!draft.slug) blocking.push("Choose a URL");
  if (!draft.description.trim()) blocking.push("Add a description");
  if (!draft.body_markdown.trim()) blocking.push("Write some text");
  if (PENDING_UPLOAD.test(draft.body_markdown)) {
    blocking.push("An image has not finished uploading. Retry it or remove it from the text");
  }

  const advice = [];
  if (draft.body_markdown.includes(`![${ALT_PLACEHOLDER}]`) || /!\[\s*\]\(/.test(draft.body_markdown)) {
    advice.push("Some images have no description for people who cannot see them");
  }
  if (draft.cover_media_id && !draft.cover_alt.trim()) advice.push("The cover image has no description");
  if (!draft.tags.length) advice.push("There are no topics, so the article will not appear on a topic page");
  return { blocking, advice };
}
