"use client";

export default function DashboardError({ reset }) {
  return (
    <main role="alert" className="mx-auto max-w-2xl px-5 py-20">
      <h1 className="text-3xl">The dashboard could not load</h1>
      <p className="mt-4 text-secondary">The server did not answer as expected. Saved writing is not affected.</p>
      <button type="button" onClick={() => reset()} className="button button-primary mt-8">Try again</button>
    </main>
  );
}
