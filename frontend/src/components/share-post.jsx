"use client";

import { useState } from "react";
import { ArrowUp, Link2 } from "lucide-react";
import { LinkedInIcon } from "@/components/icons";

export default function SharePost({ url }) {
  const [message, setMessage] = useState("");

  const copy = async () => {
    const copied = await navigator.clipboard.writeText(url).then(() => true, () => false);
    setMessage(copied ? "Link copied" : "Copying was blocked. Copy the address from the address bar.");
    setTimeout(() => setMessage(""), 3000);
  };

  return (
    <div className="grid grid-cols-2 gap-2 border-t border-border pt-6 sm:flex sm:items-center">
      <button type="button" onClick={copy} className="button"><Link2 size={17} aria-hidden="true" className="text-violet-600 dark:text-violet-400" /> Copy link</button>
      <a
        href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}
        target="_blank"
        rel="noopener"
        aria-label="Share on LinkedIn"
        className="button"
      >
        <LinkedInIcon size={16} /> LinkedIn
      </a>
      <span role="status" className="order-last col-span-2 text-center text-sm text-secondary empty:hidden sm:order-none sm:text-left">{message}</span>
      <a href="#top" className="button col-span-2 sm:ml-auto"><ArrowUp size={17} aria-hidden="true" className="text-emerald-600 dark:text-emerald-400" /> Back to top</a>
    </div>
  );
}
