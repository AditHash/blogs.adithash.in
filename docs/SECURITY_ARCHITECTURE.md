# Security architecture

## What is protected

Unpublished writing and images, the ability to publish as the owner, and the secrets that give access to them. There is one user. Everyone else is a reader.

FastAPI makes every access decision. Hiding a page or a button in the dashboard is only a convenience.

## Controls

| Risk | Control | Code |
| --- | --- | --- |
| Someone else signs in | GitHub OAuth with a single-use state, tied to the browser, and PKCE. Only one numeric GitHub ID is accepted | `auth.py`, `github.py` |
| GitHub access is misused | No permissions are requested, and GitHub's token is discarded after reading the ID | `github.py` |
| A session is stolen | The cookie is `__Host-`, `Secure`, `HttpOnly` and `SameSite=Lax`. Only its hash is stored. It ends after 7 idle days, 30 days in total, or on sign-out | `auth.py` |
| Another site acts as the owner | Every change needs a matching `Origin` and a CSRF token | `auth.py` |
| A new endpoint forgets the check | The check is on the whole admin router, not on each endpoint | `admin_posts.py`, `media.py` |
| A draft leaks | Public endpoints read only the live revision. Private responses are never cached | `posts.py`, `observability.py` |
| Withdrawn pages stay visible | Cached pages are dropped at once and again after five seconds. Failures are retried | `cache.py`, `api/revalidate` |
| Unsafe Markdown | Raw HTML is dropped, and the generated HTML is sanitized | `lib/markdown.js` |
| Unsafe uploads | One file, type and size per token. The bytes are decoded with limits, and only newly encoded copies are served | `images.py`, `storage.py` |
| Private images | The store is private. An image is public only while a live article uses it | `media.py` |
| Location data in photos | All metadata is removed | `images.py` |
| Abuse | Database counters limit sign-ins (20 in 10 minutes for each address), uploads (100 an hour) and publications (60 an hour) | `rate_limit.py` |
| SQL injection | Every query uses bound parameters | `models.py` and the endpoints |
| A flaw in the API | A limited database account | `sql/roles.sql` |
| Leaked details | Errors and logs leave out submitted text, cookies and secrets. The API reference is off outside development | `errors.py`, `observability.py` |
| Untrusted pull requests | CI has read-only access and no secrets. Actions are pinned to exact commits | `.github/workflows` |

## Accepted risks

- **Inline scripts are allowed by the content security policy.** Next.js needs them, and per-request nonces would prevent caching. Sanitizing Markdown is therefore the main defence against script injection.
- **Withdrawal is not instant for a page being rendered at that moment.** It can stay visible for about five seconds, or up to an hour if both refreshes fail. Copies held by browsers, search engines and RSS readers are outside our control.
- **The owner's GitHub account is the only key.** Protect it with two-factor authentication.
- **Pillow has an open advisory without a fix**, GHSA-rr9w-vmjp-9cg9. It affects `ImageMath` and TIFF files, and this API uses neither. CI ignores only this advisory. Remove the exception once a fixed version is released.
- **A malformed address such as `/posts/%E0%A4%A` returns 500** from Next.js, instead of 400. It reveals nothing.

## For a security review

Automated tests cover: no session, another GitHub account, an expired session, a reused or foreign state, a cross-site change, direct calls to the API, a draft requested publicly, unsafe Markdown, invalid uploads, withdrawal, and simultaneous edits.

These have only been tested with stand-ins, so check them on staging:

1. Signing in through the real GitHub.
2. Uploading to a real private Blob store, and opening a stored file's address without a token.
3. Whether the API sees each visitor's own address through the site, which the sign-in limit depends on.
4. Whether private API responses stay out of Vercel's cache.
5. Whether withdrawn pages and images disappear from Vercel's cache in every region.

If a secret leaks, replace it at its source first, then in Vercel, and redeploy. To end every session, run `UPDATE sessions SET revoked_at = now() WHERE revoked_at IS NULL;`.
