import Editor from "@/components/admin/editor";
import { readPrivate } from "@/lib/session";

export const metadata = { title: "Edit article" };

export default async function EditPost({ params }) {
  const post = await readPrivate(`/admin/posts/${encodeURIComponent((await params).id)}`);
  return <Editor key={post.id} post={post} />;
}
