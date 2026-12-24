# Architecture

```mermaid
flowchart LR
    Reader --> Web["Next.js on Vercel"]
    Owner --> Web
    Web -->|"/api/v1"| API["FastAPI on Vercel"]
    API --> DB[("Neon PostgreSQL")]
    API --> Blob["Private Vercel Blob"]
    API --> GitHub["GitHub OAuth"]
    Owner -->|"image upload"| Blob
```

One repository holds two applications, deployed as two Vercel projects.

**Next.js** renders pages. It has no database access, and it makes no decision about who may see what.

**FastAPI** owns the data and every access check. The browser calls it at `/api/v1` on the site's own address, and Next.js forwards the request. That keeps the session cookie on one origin, so no cross-origin access is needed. FastAPI also has its own public address, and checks requests there in the same way.

## Reading

1. A reader opens `/posts/{slug}`. If the page is cached, it is served without running FastAPI or waking the database.
2. Otherwise Next.js asks FastAPI for the published version, turns its Markdown into HTML, and caches the page.
3. The full article is in the HTML, so it can be read without JavaScript.

An unknown address gives a 404. If the API is down, pages that are not cached show an error instead of a 404, so search engines do not drop them. For the same reason, a build fails when it cannot reach the API.

`/posts`, `/tags/{tag}` and `/search` are rendered on each request because they have page or search parameters. The API responses behind the lists are cached.

## Publishing

A post has one editable **draft** and any number of permanent **revisions**. `posts.live_revision_id` points to the revision readers see, and is empty when the post is not public.

Publishing happens in one transaction: check the draft's version, copy it into a new revision, link its tags and images, move the pointer, and record that cached pages must be refreshed. A failure at any point leaves the previous version public.

Every save sends the version number it started from. If another tab has saved since, the API answers 409 and the editor asks which text to keep.

## Refreshing cached pages

After the transaction, FastAPI calls `/api/revalidate` on the site with a shared secret. Next.js then drops every page built from published content.

- **The call fails.** The request stays in `cache_refreshes`. It is retried by the dashboard, by its **Update now** button, and by the daily maintenance job.
- **A page was being rendered at that moment.** It could be cached with the old content, so the site refreshes a second time five seconds later.
- **Everything fails.** Cached pages expire after an hour.

## Images

1. The API creates a record and a token that allows one file, of one type and size, to be uploaded for ten minutes.
2. The browser sends the file straight to private Blob storage, because Vercel limits the size of a request to a function.
3. The API reads the stored bytes, checks that they are a PNG, JPEG or WebP image, and saves new copies without metadata: three WebP sizes, a link preview and a version for RSS.

Markdown refers to `/media/{id}/wide`, which never names the storage provider. That address works only while a published article uses the image. The editor loads the same image from a private address.

## Daily maintenance

Vercel Cron calls `/api/v1/internal/maintenance` once a day. It retries page refreshes, and removes expired sessions, old counters, original uploads, and images that no article has used for seven days.

## Replacing a service

Storage is behind the `Storage` interface in `backend/app/storage.py`, and GitHub is behind `backend/app/github.py`. The database is standard PostgreSQL.
