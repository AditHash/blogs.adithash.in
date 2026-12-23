// Reads private data for the signed-in owner. Server only.
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { backendUrl } from "./api";

const SESSION_COOKIE = "__Host-session";

/** FastAPI decides who is allowed. This only passes the visitor's session along. */
export async function fetchAsVisitor(path) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return fetch(backendUrl(path), {
    cache: "no-store",
    headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {},
  });
}

export async function readPrivate(path) {
  const response = await fetchAsVisitor(path);
  if (response.status === 401) redirect("/admin/login");
  if (response.status === 404 || response.status === 422) notFound();
  if (!response.ok) throw new Error(`The API answered ${response.status} for ${path}`);
  return response.json();
}
