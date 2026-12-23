"use client";

import { useEffect, useState } from "react";
import Prose from "@/components/prose";

const DELAY = 400;

/** The server renders the text, so this matches the published page exactly. */
export default function LivePreview({ markdown, media }) {
  const [html, setHtml] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/admin/render", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ markdown, media }),
          signal: request.signal,
        });
        if (!response.ok) throw new Error(`Preview answered ${response.status}`);
        setHtml((await response.json()).html);
        setFailed(false);
      } catch {
        if (!request.signal.aborted) setFailed(true);
      }
    }, DELAY);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [markdown, media]);

  return (
    <>
      {failed && <p role="status" className="mb-4 text-sm text-warning">The preview is not available right now. Your text is not affected.</p>}
      {!markdown.trim() && <p className="text-secondary">The preview appears here.</p>}
      <Prose html={html} />
    </>
  );
}
