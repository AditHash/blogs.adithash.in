"use client";

import { useState } from "react";

export default function SharePost({ url }) {
  const [message, setMessage] = useState("");

  const copy = async () => {
    const copied = await navigator.clipboard.writeText(url).then(() => true, () => false);
    setMessage(copied ? "Link copied" : "Copying was blocked. Copy the address from the address bar.");
    setTimeout(() => setMessage(""), 3000);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-border pt-6">
      <button type="button" onClick={copy} className="button">Copy link</button>
      <a
        href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}
        target="_blank"
        rel="noopener"
        className="button"
      >
        Share on LinkedIn
      </a>
      <span role="status" className="text-sm text-secondary">{message}</span>
      <a href="#top" className="button ml-auto">Back to top</a>
    </div>
  );
}
