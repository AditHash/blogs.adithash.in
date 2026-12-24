import { TIME_ZONE } from "@/lib/format";

/** A date and time on the author's clock. */
export default function LocalTime({ iso }) {
  const text = new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  });
  return <time dateTime={iso}>{text}</time>;
}
