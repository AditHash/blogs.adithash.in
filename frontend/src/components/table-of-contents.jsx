"use client";

import { useEffect, useRef, useState } from "react";

export default function TableOfContents({ headings }) {
  const [current, setCurrent] = useState(null);
  const sidebar = useRef(null);

  useEffect(() => {
    // The current section is the last heading above the top third of the screen.
    const update = () => {
      const limit = window.innerHeight / 3;
      const passed = headings.filter(({ id }) => document.getElementById(id)?.getBoundingClientRect().top < limit);
      setCurrent(passed.at(-1)?.id ?? null);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [headings]);

  useEffect(() => {
    // The sidebar has no scrollbar, so a long list follows the reader instead.
    const box = sidebar.current;
    const link = box.querySelector("[aria-current]");
    if (!link) {
      box.scrollTop = 0;
      return;
    }
    const offset = link.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollTop += offset - box.clientHeight / 2;
  }, [current]);

  const list = (
    <ol className="text-sm leading-snug">
      {headings.map(({ id, text, level }) => (
        <li key={id}>
          <a
            href={`#${id}`}
            aria-current={id === current ? "location" : undefined}
            className={`block border-l py-1.5 transition-colors hover:text-foreground ${level === 3 ? "pl-7" : "pl-4"} ${
              id === current ? "border-foreground text-foreground" : "border-border text-secondary"
            }`}
          >
            {text}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <details className="mx-auto mb-10 max-w-[45rem] border-y border-border xl:hidden">
        <summary className="py-3.5 text-sm font-medium">On this page</summary>
        <nav aria-label="On this page" className="pb-4">{list}</nav>
      </details>
      {/* Wider than its grid column: it uses the empty page margin beside the text. */}
      <nav
        ref={sidebar}
        aria-label="On this page"
        className="hidden [scrollbar-width:none] xl:sticky xl:top-28 xl:col-start-3 xl:row-start-1 xl:block xl:max-h-[calc(100dvh-9rem)] xl:w-[min(16rem,calc(50vw-27rem))] xl:self-start xl:overflow-y-auto"
      >
        <p className="mb-3 text-sm font-medium">On this page</p>
        {list}
      </nav>
    </>
  );
}
