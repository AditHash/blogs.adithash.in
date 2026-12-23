const day = { day: "numeric", month: "short", year: "numeric" };

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString("en-GB", { ...day, timeZone: "UTC" });

export const readingMinutes = (words) => Math.max(1, Math.round(words / 220));

export const countWords = (text) => text.split(/\s+/).filter(Boolean).length;
