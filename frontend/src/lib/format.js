// Dates follow the author's calendar, wherever the page is rendered or read.
export const TIME_ZONE = "Asia/Kolkata";

const day = { day: "numeric", month: "short", year: "numeric" };

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString("en-GB", { ...day, timeZone: TIME_ZONE });

export const readingMinutes = (words) => Math.max(1, Math.round(words / 220));

export const countWords = (text) => text.split(/\s+/).filter(Boolean).length;
