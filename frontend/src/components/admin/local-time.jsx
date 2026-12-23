"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/** Shown in the author's own time zone, which the server does not know. */
export default function LocalTime({ iso }) {
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  const text = new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: inBrowser ? undefined : "UTC",
  });
  return <time dateTime={iso}>{text}</time>;
}
