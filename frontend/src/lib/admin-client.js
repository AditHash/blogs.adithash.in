// Calls the API from the dashboard, in the browser.

const API = "/api/v1";

export class ApiError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

async function send(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new ApiError("offline", "Could not reach the server");
  }
  if (response.ok) return response;
  const error = (await response.json().catch(() => null))?.error;
  throw new ApiError(
    error?.code ?? "unknown",
    error?.message ?? `The server answered with an error (${response.status})`,
    error?.details,
  );
}

// Proves that a change comes from this page. It belongs to the current session.
let csrfToken = null;

async function withCsrf(url, options) {
  if (!csrfToken) csrfToken = (await (await send(`${API}/auth/me`)).json()).csrf_token;
  return send(url, { ...options, headers: { ...options.headers, "X-CSRF-Token": csrfToken } });
}

async function change(url, options) {
  try {
    return await withCsrf(url, options);
  } catch (error) {
    if (error.code !== "not_verified") throw error;
    // Signing in again, perhaps in another tab, replaced the token.
    csrfToken = null;
    return withCsrf(url, options);
  }
}

export async function call(method, path, body) {
  const options = { method };
  if (body !== undefined) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body);
  }
  const response = await (method === "GET" ? send : change)(API + path, options);
  return response.status === 204 ? null : response.json();
}

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Returns the finished image's id, width and height. */
export async function uploadImage(file) {
  if (!IMAGE_TYPES.includes(file.type)) {
    throw new ApiError("invalid_image", "Use a PNG, JPEG or WebP image");
  }
  const started = await call("POST", "/admin/media/init", {
    content_type: file.type,
    size_bytes: file.size,
  }).catch((error) => {
    if (error.code !== "too_large") throw error;
    const megabytes = Math.floor(error.details.max_bytes / 1024 / 1024);
    throw new ApiError("too_large", `Images can be up to ${megabytes} MB`);
  });
  const { method, url, headers } = started.upload;
  // The file goes straight to storage. Only local development uploads through the API.
  await (url.startsWith("/") ? change : send)(url, { method, headers, body: file });
  return call("POST", `/admin/media/${started.id}/complete`);
}
