import Link from "next/link";

export default function PrivateNotFound() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-20">
      <h1 className="text-3xl">Post not found</h1>
      <Link href="/admin" className="button button-primary mt-8">Back to the dashboard</Link>
    </main>
  );
}
