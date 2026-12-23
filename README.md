# blogs.adithash.in

Aditya Dey's technical blog. Next.js (App Router), Tailwind CSS v4 and Markdown, deployed on Vercel.

## Writing a post

1. Add `frontend/content/posts/<slug>.md`. `frontend/content/posts/formatting-guide.md` shows the frontmatter and supported formatting.
2. Keep `draft: true` while writing. Drafts appear locally and on Vercel previews, never in production.
3. Remove `draft` and push to `main` to publish.

The post page, tag pages, share image, RSS feed and sitemap are generated at build time.

## Cross-posting

Publish here first, then set the canonical URL on the other platform to `https://blogs.adithash.in/posts/<slug>`.

## Running locally

    cd frontend
    npm ci
    npm run dev
    npm run lint
    npm run build
