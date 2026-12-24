# blogs.adithash.in · Publishing platform plan

**Version 2.2 · 24 December 2026 · Implementation plan**

This is the plan the platform was built from, kept as a record of the decisions. Section 1 describes the site before the upgrade. The [README](../README.md) and the other documents in this folder describe the system as it is.

**Status.** Stages 1 to 4 are built and tested locally. Stage 5 has not started: nothing has been deployed, and GitHub sign-in and Vercel Blob have only been tested with stand-ins. [Deployment](DEPLOYMENT.md) lists the remaining steps.

**Added to the plan:** search, a featured article, unarchiving, a list of recent activity, and a second page refresh that catches pages being rendered during a change. The dashboard uses Inter and JetBrains Mono, like the public site.

Keep [blogs.adithash.in](https://blogs.adithash.in/) and the existing [GitHub project](https://github.com/AditHash/blogs.adithash.in). The first release is complete when Aditya can write an illustrated technical article in a browser, save it privately, publish it at a stable URL and revise it later without exposing unfinished changes. Publishing should require no Git commit, build or deployment.

## 1. Starting point and decisions

The current site builds pages from Markdown in a public repository. Preserve all existing public links, the portfolio and RSS links, and the theme switch.

| Current behaviour | Decision for v1 |
| --- | --- |
| [Site configuration](https://github.com/AditHash/blogs.adithash.in/blob/ed6a43b/src/lib/site.js) already names the correct host. | Keep the host, branding, typography, dark mode and public paths. Keep the frontend in `frontend/`, and set that as the Vercel project's root directory when this change is released. |
| [Post loader](https://github.com/AditHash/blogs.adithash.in/blob/ed6a43b/src/lib/posts.js) reads Markdown files and can expose drafts in previews. Anyone can read files committed to this public repo. | Use the database as the only source of real posts after cutover. Keep the formatting guide as a fixture. Never commit private drafts or original uploads. |
| [Article](https://github.com/AditHash/blogs.adithash.in/blob/ed6a43b/src/app/posts/%5Bslug%5D/page.jsx) and [tag pages](https://github.com/AditHash/blogs.adithash.in/blob/ed6a43b/src/app/tags/%5Btag%5D/page.jsx) restrict routes to parameters generated at build time. | Resolve new slugs at request time. Replace file lookups in metadata, listings, article bodies and share cards together. |
| [Markdown rendering](https://github.com/AditHash/blogs.adithash.in/blob/ed6a43b/src/lib/markdown.js) supports GitHub-style tables, highlighted code and linked headings. | Reuse the same rendering path for private preview and public HTML. Add responsive images, captions and safe URL handling. |
| [RSS](https://github.com/AditHash/blogs.adithash.in/blob/ed6a43b/src/app/feed.xml/route.js) is explicitly static. The [sitemap](https://github.com/AditHash/blogs.adithash.in/blob/ed6a43b/src/app/sitemap.js) reads files. | Generate both from published records and invalidate them on publication changes. Verify the deployed responses after publication and withdrawal. |
| [Browser security policy](https://github.com/AditHash/blogs.adithash.in/blob/ed6a43b/next.config.js) restricts images and connections to the same origin, with data images allowed. | Keep image display on the blog host. Allow direct upload connections only to the exact storage endpoint, and test the production content security policy. |

**Scope.** One author, public reading, GitHub sign-in for the owner, split Markdown preview and private drafts. Target ₹0 in additional monthly hosting within free allowances, excluding the existing domain renewal. Defer Google sign-in, reader accounts, comments, likes, newsletters and automatic syndication.

## 2. What a reader and author experience

| Address on blogs.adithash.in | Behaviour |
| --- | --- |
| `/` | Latest articles first, with title, summary, date, reading time, topics and optional cover. Show an honest empty state until the first publication. |
| `/posts/{slug}` | One complete article with a single H1, author, publication and update dates, section links, code, tables, images and related topic links. |
| `/tags/{tag}` | Browse articles under a stable topic URL. Link to every public post from crawlable lists. Paginate as the archive grows. |
| `/feed.xml`, `/sitemap.xml`, `/robots.txt` | Published feed, canonical URLs and crawl instructions. Exclude drafts, previews, admin URLs and empty topics from discovery. |
| `/admin` | Sign in, then see Draft, Published, Unpublished changes and Archived items. Show last save time and live link where applicable. |
| `/admin/posts/new`, `/admin/posts/{id}/edit` | Start or resume a private Markdown draft. Support keyboard shortcuts, file picker, clipboard paste and drag-and-drop. |
| `/admin/posts/{id}/preview` | Authenticated full-page preview using the reading layout. Private, no-store and noindex. |
| `/media/{id}/{size}` | Serve validated image variants only while referenced by a live revision. Use a separate authenticated path for private previews. |

**Example walkthrough.** Write “Context engineering for AI agents” in the editor. Choose `context-engineering-for-ai-agents` before publication. Paste an architecture diagram, describe it for screen readers, add a Python example, a table and three sections. Preview at phone width, then publish. Open the following URL in a signed-out browser.

`https://blogs.adithash.in/posts/context-engineering-for-ai-agents`

Change the title and add an unfinished section. Autosave must leave the public page, share image and RSS unchanged. Publish the update deliberately. The URL and original publication date stay the same. Only the modification date advances.

## 3. Architecture and ownership

| Component | Responsibility | Deployment proposal |
| --- | --- | --- |
| Next.js + Tailwind | Existing public pages, private editor, server-rendered Markdown, metadata and same-origin API forwarding | Existing Vercel project |
| FastAPI + SQLAlchemy + Alembic | Session checks, validation, drafts, publication and media access. Run migrations once per release. | Second Vercel Hobby project rooted at `backend/` |
| Neon PostgreSQL Free | Author sessions, post identity, editable drafts, published revisions, tags and media references | Pooled URL for requests, direct URL for migrations |
| Vercel Blob | Uploaded images, covers and resized variants | Private store with server-side authorization |
| GitHub | Source, direct OAuth and CI/CD | OAuth app and GitHub Actions with standard hosted runners |

```mermaid
flowchart TD
    Reader["Reader"] --> Web["Next.js on Vercel"]
    Owner["Author"] --> Web
    Web -->|"API requests on cache misses and admin actions"| API["FastAPI on Vercel"]
    API --> Auth["GitHub OAuth"]
    API --> DB[("Neon PostgreSQL")]
    API --> Media["Private Vercel Blob"]
```

Readers request a page from Next.js. Its server fetches the public projection from FastAPI and returns complete HTML. The dashboard calls the same origin under `/api/v1`. A narrow proxy forwards the required headers and cookies to FastAPI. FastAPI independently verifies authorization for every protected operation. The browser never gets database access or permanent storage credentials.

Keep one repository and two Vercel projects. Keep the frontend in `frontend/` and the backend in `backend/`, and route `/api/v1/*` to the FastAPI project through a same-origin rewrite. Route media requests to the matching API handler. Keep the production domain on the frontend. Never trust a request solely because it arrived through the frontend. Test direct requests to the backend URL as well.

**Public caching.** Render published pages on demand. Cache public HTML and data so repeat reads can avoid waking Neon. After each publish, update, archive or withdrawal, invalidate the article, homepage, previous and current tag pages, sitemap, RSS, social image and affected media. Use an authenticated server-to-server request to Next.js. Persist pending invalidations in the publishing transaction, retry failures and show a pending status until confirmed. Set a bounded cache lifetime as a fallback. Never put drafts, authorization checks, sessions or previews in shared caches. Treat backend outages as temporary errors, not missing posts.

**Owner login.** Use Authlib in FastAPI with a fixed GitHub OAuth callback at `https://blogs.adithash.in/api/v1/auth/github/callback`. Use single-use state and PKCE with S256. Exchange the authorization code server-side, fetch the authenticated profile and compare its numeric GitHub ID against the configured owner ID. Request no repository permissions. Discard the provider token after identification. Deny other IDs. Rotate the session on login, set an opaque Secure, HttpOnly, SameSite=Lax cookie, and revoke the stored session on logout or expiry. Expire sessions after 7 days without activity and 30 days in total, so a long writing session is not cut off. Use separate OAuth credentials for local development. No Firebase or Google Cloud project is required.

## 4. Data and publishing rules

| Record | Key fields and invariants |
| --- | --- |
| `authors`, `sessions` | Unique provider account ID, display name, hashed session identifier, expiry and revocation. Allow a single configured GitHub numeric ID. |
| `posts` | UUID, author, unique slug, first publication timestamp, nullable live revision ID, archived timestamp. Lock the slug on first publish. |
| `drafts` | One editable row per post. Title, description, Markdown, tag list, cover ID, version number and saved time. |
| `revisions` | Immutable snapshots of the complete published content and metadata. Each live pointer must reference a revision belonging to that post. |
| `tags`, `revision_tags` | Unique tag slug and display name. Use the live revision for public tag lists and counts. |
| `audit_logs` | Event type, actor ID, target ID and time for sign-ins, refused sign-ins, session revocation, uploads, edits, publication and withdrawal. Never store tokens, cookies or article text. |
| `media`, `draft_media`, `revision_media` | Opaque asset ID, private object keys, MIME type, dimensions, size, validation state and references. Store alt text per use in the Markdown. |

Use UTC timestamps. Index public lists by publication date and ID, and index both sides of tag and asset lookups. Reject duplicate slugs with a useful conflict message. Reserve old slugs if URL changes are ever supported and serve a permanent redirect to the current canonical URL.

1. **Save.** Autosave after a pause and provide manual save. Use the current draft version to detect concurrent changes. Show Saving, Saved, Failed or Conflict. Keep the unsaved buffer on errors and warn before leaving.
2. **Publish.** Validate title, description, slug, body, tags and ready media. Check the draft version and lock the post in a transaction. Snapshot the content, link the assets and tags, then move the live pointer. A repeated request for the same version must not create another revision.
3. **Edit.** Continue working in the private draft. Saving a title, tag, image or paragraph never modifies a published snapshot.
4. **Withdraw.** Clear the live pointer and retain all writing privately. Remove public reads, media with no other live references, tags, share cards, sitemap entries and RSS items. Copies already downloaded or indexed may persist elsewhere.
5. **Restore.** Copy a selected older revision into the draft, preview and explicitly republish. Archive unwanted posts with recovery available. Avoid permanent deletion in v1.

## 5. API and media contracts

All API paths below start with `/api/v1`. Keep public and author response models separate. Public handlers always select by live revision, even when a signed-in author visits.

| Methods and paths | Contract |
| --- | --- |
| GET `/posts?tag=&cursor=`, `/posts/{slug}`, `/tags` | Published summaries, article detail and live topic counts. Bound page sizes. Unknown or unpublished slugs return 404. |
| GET `/auth/github`, `/auth/github/callback`, `/auth/me` · POST `/auth/logout` | Complete OAuth with state validation, establish a revocable session, identify the signed-in author and revoke on logout. |
| GET and POST `/admin/posts` · GET and PATCH `/admin/posts/{id}` | List, create, read and save author drafts. Require a version on edits. Return 409 for stale saves or duplicate slugs. |
| POST `/admin/posts/{id}/publish`, `/unpublish`, `/archive` under the same post | Explicit state changes, idempotent retry and a response containing the resulting state and canonical URL when live. |
| GET `/admin/posts/{id}/revisions` · POST `/admin/posts/{id}/revisions/{rev}/restore` | Inspect published history and copy a revision back to the draft. |
| POST `/admin/media/init`, `/admin/media/{id}/complete` | Authorize a temporary upload, then inspect and process the stored object. Return the asset ID and dimensions. |
| GET `/admin/media/{id}/{size}` and `/media/{id}/{size}` | Author preview and publication-checked access, respectively. Expose only approved image sizes. |

**Image handling.** The editor requests a short-lived upload grant for a unique staging key. The browser sends the file directly to the private Blob store. FastAPI verifies actual bytes, size, pixel limits and decodability before re-encoding to a separate key, stripping EXIF information and generating variants. Begin with PNG, JPEG and WebP. Reject SVG, executable formats and unvalidated inputs. A failed upload stays visible in the editor with a retry option. Expire abandoned staging objects.

Store a stable reference such as `![Request path through the agent](/media/{id}/wide)` in Markdown. The renderer maps it to the authenticated preview path in the editor. Never store expiring signed URLs in articles. Render width and height to prevent layout jumps, allow tap-to-enlarge for diagrams, and use absolute public URLs in RSS and social previews. Let the CDN cache `/media` responses for live images, and purge them on withdrawal, so repeat views do not run a function or read from Blob. Keep private responses out of shared image caches. An image still used by another published article remains available.

**Security.** Use secure, HTTP-only, same-site session cookies, check Origin and CSRF tokens for writes, and rate-limit login and uploads. Permit only approved OAuth callbacks. Reject unsafe link protocols, raw scripts and arbitrary embedded HTML. Sanitize generated markup while preserving safe code formatting and heading IDs. Keep secrets in environment-specific stores. Avoid logging draft bodies, cookies or signed URLs. Use separate storage and database credentials for local, staging and production.

- **Rate limits.** Use Vercel firewall rules for public traffic, so floods are stopped before they run a function or wake Neon. Keep counters in PostgreSQL only for sign-in, uploads and publishing. Do not rely on in-memory counters, because instances scale independently.
- **Content security policy.** Do not use nonces on public pages, because they require rendering every request and would defeat caching. Test script hashes as a replacement for `unsafe-inline`.
- **Automated checks.** Keep security tests in the repository and run them on every push: no session, another GitHub user, an expired session, a cross-site write, a draft requested publicly, unsafe Markdown and an invalid upload must all be refused, including when calling the backend URL directly. Add `pip-audit` beside `npm audit`. External scans and reviews add to these tests and do not replace them.

## 6. Search and reading experience

- Return the full article in the initial HTML with a unique title, description, self-canonical URL, one H1, logical heading hierarchy and ordinary links from the homepage and relevant tags.
- Preserve the existing BlogPosting JSON-LD and Open Graph metadata. Include the author profile, first publication, last meaningful update and a public cover image when available. Use the generated card as a fallback. Verify a new slug produces a valid share image without a rebuild.
- Keep the table of contents for articles with at least three H2s. Preserve anchors across edits where practical. Support copyable code, horizontally scrollable tables, keyboard navigation, visible focus and readable dark-mode syntax.
- Serve published URLs in the sitemap with accurate modification dates. Include a sitemap reference in robots.txt. Require authentication for previews and exclude staging from indexing. A crawler directive alone cannot protect drafts.
- After the first real article, verify domain access in Google Search Console, submit the sitemap, inspect the article URL, validate structured data and review indexing reports. Submit to Bing Webmaster Tools if desired. Search engines control indexing and ranking.
- Cross-post by hand in v1, always after publishing here. Import to DEV Community from RSS and to Medium by URL, then check the canonical link, images and code blocks before publishing each copy. On LinkedIn, share a short post that links to the article.

## 7. Delivery sequence

Deliver each stage through a reviewable change. Keep production on the current release until staging passes. Use sample data for previews and never give untrusted pull request jobs access to production secrets.

| Stage | Work | Evidence required to proceed |
| --- | --- | --- |
| 0 · Baseline | Record the deployed commit, deployment triggers, route inventory, existing posts and media. Save the last known good deployment. Establish isolated staging. | The current homepage still works. A preview cannot write production data or publish to the live domain. |
| 1 · First article | Add a backend directory, local PostgreSQL, migrations and public reads. Connect the existing article template to one seeded staging post. | A URL created after the frontend build returns complete HTML. An unknown slug returns 404. |
| 2 · Author workflow | Add owner sign-in, draft CRUD, version checks, immutable revisions, publish and withdraw. | Two tabs cannot silently overwrite each other. A signed-out visitor cannot read the draft. |
| 3 · Editor and images | Add split preview, autosave, paste and drop, image validation, cover selection, previews and retry. | Reload a saved long article. Its text and images survive. A failed upload prevents accidental publication. |
| 4 · Discovery | Connect home, tags, feed, sitemap, metadata and share cards to the same public dataset. | Publish, revise and withdraw a new post and new tag without a redeploy. All surfaces agree. |
| 5 · Release | Rehearse migration, backups, restore and rollback. Deploy the compatible API, then promote the tested frontend on the existing domain. | A signed-out mobile and desktop check passes. The dashboard can save and the previous release is available. |

## 8. Acceptance tests, cutover and recovery

**Staging rehearsal.** Use a representative article with 3,000 words, several screenshots, a diagram, Python code, a wide table and repeated headings. The sizes are test fixtures, not editorial requirements.

- [ ] At phone and desktop widths, the content stays readable, heading links work, tables scroll inside their container and the full article is present without client JavaScript.
- [ ] A visitor, another GitHub user and an expired session cannot access private drafts or assets. An unpublished slug and its generated share image disclose no private content.
- [ ] Publish after the build. A fresh browser sees the article, title, image and links. Home, new tag, sitemap and RSS include it. Repeated Publish clicks create one revision.
- [ ] Change the title, body, tags and cover privately. Confirm the original version is still public everywhere. Republish, then withdraw and restore. Verify shared images survive correctly.
- [ ] Simulate a stale editor, failed save, invalid upload, database interruption and unavailable API. Show recoverable errors and keep the last published revision intact.
- [ ] Run frontend lint and production build, backend tests against PostgreSQL, migrations on a clean database and the end-to-end publishing test in CI. Require checks before production promotion.

**Migration.** Inventory again immediately before cutover. If the formatting guide is still the only file, leave it as a test fixture and start with an empty production database. Otherwise dry-run an idempotent import preserving slugs, dates, Markdown, tags, image references and draft flags. Compare counts, links, asset checksums and rendered samples. Freeze file-based publishing briefly for the final import. Switch the data source once and retire the preview draft override. Avoid two independent publishing paths.

**Production.** Keep the domain attached to the current frontend project. Check DNS and HTTPS, leave working records alone, deploy additive database migrations before the API, then promote the frontend. Verify the empty state or migrated content. Release the first article only when the author chooses. Check uptime, 5xx rates, save failures, upload errors, response latency, storage growth and spend. Keep encrypted database exports and matching media copies outside the public repository. Set retention limits and check restore procedures. Restore a sample article and its images into staging before launch.

**Rollback.** If sign-in, public reads or publication break, pause writes and revert to the last compatible frontend and API releases. Keep the database and uploaded objects intact. The original static version can temporarily restore the previous homepage, but it cannot display newer database-only articles. Prefer the previous database-compatible release once live publishing has begun. Reconcile any saved work and repeat the staging checks before retrying.

**Free-tier operations.** Use Vercel Hobby for this personal project, Neon Free and standard GitHub-hosted runners for the public repository. Track compute, transfer, database space, Blob storage and operations. Resize screenshots and remove abandoned uploads only after checking references. Quota exhaustion can interrupt reads or writes. Keep a local Markdown export available if saves fail. Do not enable paid upgrades automatically.

**CI/CD.** Use GitHub Actions for frontend lint and build, API tests, database migration tests and release checks. Use the two Vercel projects for previews and deployments. Configure a single deployment trigger per project to avoid duplicate builds. Run migrations in a trusted release job, never during a function invocation. Promote compatible backend changes before the frontend and verify the public page, private dashboard and logout after release.

## Reference links

- [Project README and original publishing workflow](https://github.com/AditHash/blogs.adithash.in/blob/ed6a43b/README.md)
- [Next.js route configuration](https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config) and [sitemap behaviour](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap)
- [Google Search Essentials](https://developers.google.com/search/docs/essentials) and [article structured data](https://developers.google.com/search/docs/appearance/structured-data/article)
- [GitHub OAuth flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) and [Neon connection pooling](https://neon.com/docs/connect/connection-pooling)
- [FastAPI on Vercel](https://vercel.com/docs/frameworks/backend/fastapi), [private Blob storage](https://vercel.com/docs/vercel-blob/private-storage) and [Next.js cache revalidation](https://nextjs.org/docs/app/getting-started/revalidating)
