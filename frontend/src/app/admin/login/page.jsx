import Link from "next/link";
import { redirect } from "next/navigation";
import { GitHubIcon } from "@/components/icons";
import { fetchAsVisitor } from "@/lib/session";
import { SITE } from "@/lib/site";

export const metadata = { title: "Sign in" };

const PROBLEMS = {
  denied: "That GitHub account does not have access to this dashboard.",
  cancelled: "Sign-in was cancelled on GitHub.",
  expired: "That sign-in attempt expired. Please try again.",
  failed: "GitHub could not confirm the sign-in. Please try again in a moment.",
};

export default async function LoginPage({ searchParams }) {
  const { error } = await searchParams;
  const session = await fetchAsVisitor("/auth/me").catch(() => null);
  if (session?.ok) redirect("/admin");
  const problem =
    (Object.hasOwn(PROBLEMS, error ?? "") && PROBLEMS[error]) ||
    (session?.status === 401 ? null : "The server is not available right now, so signing in may fail.");

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-12">
      <h1 className="text-3xl">Sign in to write</h1>
      <p className="mt-3 text-secondary">Only {SITE.author} can use this dashboard.</p>
      {problem && (
        <p role="alert" className="mt-6 border-l-2 border-danger py-1 pl-4 text-danger">{problem}</p>
      )}
      {/* A plain link: this address belongs to the API and leads to GitHub. */}
      <a href="/api/v1/auth/github" className="button button-primary mt-8 min-h-12"><GitHubIcon size={18} /> Continue with GitHub</a>
      <Link href="/" className="link mt-8 w-fit text-sm text-secondary">Back to the blog</Link>
    </main>
  );
}
