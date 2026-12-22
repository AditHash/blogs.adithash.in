import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <>
      <h1 className="text-4xl">Page not found</h1>
      <p className="mt-4 text-muted-foreground">This post may have moved, or the link has a typo.</p>
      <Link href="/" className="mt-8 inline-block text-primary hover:underline">See all posts</Link>
    </>
  );
}
