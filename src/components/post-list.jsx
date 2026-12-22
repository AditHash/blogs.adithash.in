import Link from "next/link";
import { formatDate } from "@/lib/posts";

export default function PostList({ posts }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {posts.map((post) => (
        <li key={post.slug}>
          <Link href={`/posts/${post.slug}`} className="group grid gap-x-8 gap-y-2 py-7 sm:grid-cols-[7rem_1fr]">
            <time dateTime={post.date} className="pt-1 font-mono text-xs text-muted-foreground">
              {formatDate(post.date)}
            </time>
            <div>
              <h2 className="text-xl leading-snug group-hover:text-primary">
                {post.title}
                {post.draft && <DraftLabel />}
              </h2>
              <p className="mt-2 leading-relaxed text-muted-foreground">{post.description}</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function DraftLabel() {
  return (
    <span className="ml-3 rounded border border-border px-1.5 py-0.5 align-middle font-mono text-xs font-normal tracking-normal text-muted-foreground">
      Draft
    </span>
  );
}
