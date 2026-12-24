import { notFound } from "next/navigation";
import PostList, { Pagination } from "@/components/post-list";
import SearchForm from "@/components/search-form";
import { searchPosts } from "@/lib/api";

export const metadata = { title: "Search", robots: { index: false } };

export default async function SearchPage({ searchParams }) {
  const { q, cursor } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 200) : "";
  const page = query ? await searchPosts(query, cursor) : null;
  if (query && !page) notFound();
  return (
    <>
      <h1 className="mb-8 text-4xl sm:text-5xl">Search</h1>
      <SearchForm query={query} autoFocus={!query} />
      {page && (
        <div className="mt-12">
          {page.items.length > 0 ? (
            <PostList posts={page.items} />
          ) : (
            <p role="status" className="border-y border-border py-8 text-secondary">No articles match “{query}”.</p>
          )}
          <Pagination path="/search" params={{ q: query }} cursor={cursor} next={page.next_cursor} />
        </div>
      )}
    </>
  );
}
