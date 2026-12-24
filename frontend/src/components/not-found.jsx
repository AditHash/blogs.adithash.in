import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <>
      <h1 className="text-4xl sm:text-5xl">Page not found</h1>
      <p className="mt-5 text-secondary">This article may have moved or been withdrawn, or the link has a typo.</p>
      <Link href="/posts" className="button button-primary mt-8">See all articles</Link>
    </>
  );
}
