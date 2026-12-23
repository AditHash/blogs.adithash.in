"use client";

import { useEffect, useRef } from "react";

export default function ReadingProgress() {
  const bar = useRef(null);

  useEffect(() => {
    const update = () => {
      const { scrollHeight, clientHeight, scrollTop } = document.documentElement;
      const share = scrollHeight > clientHeight ? scrollTop / (scrollHeight - clientHeight) : 0;
      bar.current.style.transform = `scaleX(${share})`;
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div
      ref={bar}
      aria-hidden="true"
      className="no-print fixed inset-x-0 top-0 z-40 h-0.5 origin-left bg-foreground"
      style={{ transform: "scaleX(0)" }}
    />
  );
}
