"use client";

import { memo, useEffect, useRef, useState } from "react";

/** Article text. It is complete without JavaScript, which only adds copying and enlarging. */
export default memo(function Prose({ html, className = "" }) {
  const body = useRef(null);
  const dialog = useRef(null);
  const [enlarged, setEnlarged] = useState(null);

  useEffect(() => {
    for (const code of body.current.querySelectorAll("figure:has(> pre)")) {
      if (code.querySelector(".copy-code")) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "copy-code";
      button.textContent = "Copy";
      button.setAttribute("aria-label", "Copy code");
      code.append(button);
    }
  }, [html]);

  const onClick = async (event) => {
    const button = event.target.closest(".copy-code");
    if (button) {
      const lines = button.parentElement.querySelectorAll("[data-line]");
      const text = [...lines].map((line) => line.textContent.trimEnd()).join("\n");
      const copied = await navigator.clipboard.writeText(text).then(() => true, () => false);
      button.textContent = copied ? "Copied" : "Press Ctrl+C";
      setTimeout(() => (button.textContent = "Copy"), 2000);
      return;
    }
    const link = event.target.closest("a.zoom");
    if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      const image = link.querySelector("img");
      setEnlarged({ src: link.getAttribute("href"), alt: image.alt });
      dialog.current.showModal();
    }
  };

  return (
    <>
      <div ref={body} onClick={onClick} className={`prose min-w-0 ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
      <dialog ref={dialog} aria-label="Enlarged image" onClick={() => dialog.current.close()} className="lightbox">
        {enlarged && (
          <button type="button" autoFocus aria-label="Close enlarged image" className="block cursor-zoom-out">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={enlarged.src} alt={enlarged.alt} />
          </button>
        )}
      </dialog>
    </>
  );
});
