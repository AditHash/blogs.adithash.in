"use client";

export default function SiteError({ reset }) {
  return (
    <div role="alert">
      <h1 className="text-4xl sm:text-5xl">This page could not load</h1>
      <p className="mt-5 text-secondary">The problem is on this site and is probably temporary.</p>
      <button type="button" onClick={() => reset()} className="button button-primary mt-8">Try again</button>
    </div>
  );
}
