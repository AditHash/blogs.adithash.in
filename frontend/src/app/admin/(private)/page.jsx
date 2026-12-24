import Link from "next/link";
import { ExternalLink, Plus } from "lucide-react";
import LocalTime from "@/components/admin/local-time";
import RefreshNotice from "@/components/admin/refresh-notice";
import SignOut from "@/components/admin/sign-out";
import ThemeToggle from "@/components/theme-toggle";
import { readPrivate } from "@/lib/session";

const PAGE_SIZE = 20;

const STATUSES = {
  draft: { label: "Draft", heading: "Drafts" },
  published: { label: "Published", heading: "Published" },
  unpublished_changes: { label: "Unpublished changes", heading: "Unpublished changes" },
  archived: { label: "Archived", heading: "Archived" },
};

const EVENTS = {
  "post.created": "Created",
  "post.edited": "Edited",
  "post.published": "Published",
  "post.unpublished": "Unpublished",
  "post.archived": "Archived",
  "post.unarchived": "Unarchived",
  "post.restored": "Restored an older version of",
  "post.featured": "Featured",
  "post.unfeatured": "Stopped featuring",
  "media.uploaded": "Uploaded an image",
  "login.succeeded": "Signed in",
  "login.refused": "Refused a sign-in from another GitHub account",
  "session.revoked": "Signed out",
};

function address({ status, q, offset }) {
  const query = new URLSearchParams();
  if (status) query.set("status", status);
  if (q) query.set("q", q);
  if (offset) query.set("offset", offset);
  return query.size ? `/admin?${query}` : "/admin";
}

export default async function Dashboard({ searchParams }) {
  const given = await searchParams;
  const status = Object.hasOwn(STATUSES, given.status ?? "") ? given.status : undefined;
  const q = typeof given.q === "string" ? given.q.trim().slice(0, 200) : "";
  const offset = Math.min(Math.max(Number.parseInt(given.offset, 10) || 0, 0), 100_000);

  const query = new URLSearchParams({ limit: PAGE_SIZE, offset });
  if (status) query.set("status", status);
  if (q) query.set("q", q);
  const [posts, activity] = await Promise.all([
    readPrivate(`/admin/posts?${query}`),
    readPrivate("/admin/activity"),
  ]);
  const total = Object.values(posts.counts).reduce((sum, count) => sum + count, 0);

  return (
    <>
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5 sm:px-8">
          <span className="font-semibold tracking-tight">Dashboard</span>
          <div className="flex items-center gap-1 text-sm sm:gap-2">
            <Link href="/" className="px-2 py-2 text-secondary hover:text-foreground">View blog</Link>
            <SignOut />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl sm:text-4xl">Articles</h1>
          <Link href="/admin/posts/new" className="button button-primary">
            <Plus size={16} aria-hidden="true" /> New article
          </Link>
        </div>
        {posts.refresh_pending && <RefreshNotice />}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
          <nav aria-label="Filter by status" className="-mx-2 flex flex-wrap text-sm">
            <Filter href={address({ q })} active={!status} label="All" count={total} />
            {Object.entries(STATUSES).map(([name, { heading }]) => (
              <Filter key={name} href={address({ status: name, q })} active={status === name} label={heading} count={posts.counts[name]} />
            ))}
          </nav>
          <form action="/admin" role="search" className="flex gap-2">
            {status && <input type="hidden" name="status" value={status} />}
            <input type="search" name="q" defaultValue={q} maxLength={200} aria-label="Search titles and URLs" placeholder="Search titles and URLs" className="field min-h-10 sm:w-60" />
            <button className="button">Search</button>
          </form>
        </div>

        <div className="mt-6 grid gap-x-14 gap-y-14 lg:grid-cols-[1fr_17rem]">
          <section aria-label="Articles">
            {posts.items.length > 0 ? (
              <ul className="border-t border-border">
                {posts.items.map((post) => <Row key={post.id} post={post} />)}
              </ul>
            ) : (
              <p className="border-y border-border py-8 text-secondary">
                {total === 0 ? "Nothing here yet. Start your first article." : "No articles match."}
              </p>
            )}
            {(offset > 0 || posts.next_offset) && (
              <nav aria-label="Pages" className="mt-8 flex justify-between">
                {offset > 0 ? <Link href={address({ status, q, offset: Math.max(0, offset - PAGE_SIZE) })} className="button">Newer</Link> : <span />}
                {posts.next_offset && <Link href={address({ status, q, offset: posts.next_offset })} className="button">Older</Link>}
              </nav>
            )}
          </section>
          <section aria-labelledby="activity">
            <h2 id="activity" className="border-b border-border pb-3 text-base">Recent activity</h2>
            <ol className="text-sm">
              {activity.slice(0, 10).map((item, index) => (
                <li key={index} className="border-b border-border py-3">
                  {EVENTS[item.event] ?? item.event}
                  {item.post_title !== null && <> “{item.post_title || "Untitled"}”</>}
                  <span className="mt-0.5 block text-secondary"><LocalTime iso={item.created_at} /></span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </main>
    </>
  );
}

function Filter({ href, active, label, count }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`px-2 py-2 underline-offset-8 ${active ? "font-medium underline" : "text-secondary hover:text-foreground"}`}
    >
      {label} <span className="tabular-nums">({count})</span>
    </Link>
  );
}

function Row({ post }) {
  return (
    <li className="flex items-start justify-between gap-4 border-b border-border py-5">
      <div className="min-w-0">
        <Link href={`/admin/posts/${post.id}/edit`} className="font-medium underline-offset-4 hover:underline">
          {post.title || "Untitled"}
        </Link>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-secondary">
          <span className={post.status === "unpublished_changes" ? "text-warning" : post.status === "published" ? "text-success" : ""}>
            {STATUSES[post.status].label}
          </span>
          {post.featured && <span>Featured</span>}
          <span>Saved <LocalTime iso={post.saved_at} /></span>
        </p>
      </div>
      {post.live_url && (
        // The path only, so the link also works in local development.
        <a href={`/posts/${post.slug}`} target="_blank" className="icon-button" aria-label={`Open “${post.title}” on the blog`}>
          <ExternalLink size={17} aria-hidden="true" />
        </a>
      )}
    </li>
  );
}
