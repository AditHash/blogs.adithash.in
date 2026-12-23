import Editor from "@/components/admin/editor";
import { readPrivate } from "@/lib/session";

export const metadata = { title: "New article" };

// The draft is created by its first save, so opening this page leaves nothing behind.
export default async function NewPost() {
  await readPrivate("/auth/me");
  return <Editor />;
}
