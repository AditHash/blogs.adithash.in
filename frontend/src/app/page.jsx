import Link from "next/link";
import PostList from "@/components/post-list";
import { getPosts, getTags } from "@/lib/posts";

export const metadata = {
  alternates: { canonical: "/", types: { "application/rss+xml": "/feed.xml" } },
};

export default function Home() {
  const posts = getPosts();
  const tags = getTags();

  return (
    <>
      <h1 className="max-w-xl text-4xl leading-[1.1] sm:text-5xl">Backend engineering and applied AI</h1>
      <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
        I'm Aditya, a backend developer in Kolkata. This is where I write about what I build and learn.
      </p>
      <div className="mt-14">
        {posts.length > 0 ? (
          <PostList posts={posts} />
        ) : (
          <p className="border-y border-border py-7 text-muted-foreground">The first post is on its way.</p>
        )}
      </div>
      {tags.length > 0 && (
        <nav aria-label="Topics" className="mt-10 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {tags.map((tag) => (
            <Link key={tag.slug} href={`/tags/${tag.slug}`} className="text-muted-foreground hover:text-primary">
              {tag.name} <span className="font-mono text-xs">{tag.count}</span>
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
