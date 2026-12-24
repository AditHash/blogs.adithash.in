# Deployment

Two Vercel projects deploy from this repository: the site from `frontend/` and the API from `backend/`. Both fit the free plans of Vercel, Neon and GitHub. Check the current limits before launch, and do not enable paid upgrades.

**Merging to `main` deploys to the live site.** Follow the steps in this order.

## Environment variables

Site project:

| Name | Value |
| --- | --- |
| `BACKEND_URL` | The API project's address, with no trailing slash. It is fixed when the site is built, so redeploy after changing it |
| `REVALIDATE_SECRET` | The same value as in the API project |

API project:

| Name | Value |
| --- | --- |
| `ENVIRONMENT` | `production` |
| `DATABASE_URL` | Neon's pooled connection, using the limited account |
| `PUBLIC_URL` | `https://blogs.adithash.in` |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | From the live GitHub OAuth app |
| `OWNER_GITHUB_ID` | The owner's numeric ID, from `https://api.github.com/users/NAME` |
| `REVALIDATE_SECRET`, `CRON_SECRET` | Two different random values |
| `BLOB_READ_WRITE_TOKEN` | Added by connecting the Blob store |
| `MAX_UPLOAD_BYTES` | Optional. 5 MB by default |

Create each random value with `python -c "import secrets; print(secrets.token_urlsafe(32))"`.

Mark secrets as sensitive, and set production values for the Production environment only. Previews then fail to build instead of reaching live data. `DATABASE_URL_UNPOOLED` is for migrations and does not belong in Vercel.

## GitHub sign-in

In GitHub, open Settings, Developer settings, OAuth Apps, and create two apps:

| | Local | Live |
| --- | --- | --- |
| Homepage URL | `http://localhost:3000` | `https://blogs.adithash.in` |
| Callback URL | `http://localhost:3000/api/v1/auth/github/callback` | `https://blogs.adithash.in/api/v1/auth/github/callback` |

Create a client secret for each. Turn on two-factor authentication for your GitHub account.

## 1. Rehearse locally with the real services

This tests GitHub and Blob before anything is deployed.

1. Create a Neon branch for development, and a private Blob store for testing.
2. Put their credentials and the local OAuth app in `backend/.env`, and run `uv run alembic upgrade head`.
3. Sign in, write a long article, paste several screenshots, and publish it.
4. Open the article in a private window. Unpublish it and check that the article and its images return 404.
5. Work through the list for a security review in [the security document](SECURITY_ARCHITECTURE.md#for-a-security-review).

## 2. Prepare the database

1. Take a [backup](DATABASE.md#backup).
2. With the production connection in `DATABASE_URL_UNPOOLED`, run `uv run alembic upgrade head`.
3. Create the [limited account](DATABASE.md#a-limited-account-for-the-api).
4. If the database holds the development sample article, remove it:

```sql
BEGIN;
UPDATE posts SET live_revision_id = NULL WHERE slug = 'sample-post';
DELETE FROM drafts WHERE post_id IN (SELECT id FROM posts WHERE slug = 'sample-post');
DELETE FROM revisions WHERE post_id IN (SELECT id FROM posts WHERE slug = 'sample-post');
DELETE FROM posts WHERE slug = 'sample-post';
DELETE FROM authors WHERE github_id = 0;
COMMIT;
```

## 3. Deploy the API

1. In Vercel, import this repository as a new project. Set the root directory to `backend`, and the production branch to `main`.
2. Create the image store and connect it with a fixed token. New stores do not add one by default, and uploads need it. From `backend/`, linked to the new project:

       vercel blob create-store blog-media --access private --region sin1
       vercel storage connect blog-media --auth token --add-rw-token --dry-run

   Read what the second command would do, then run it again without `--dry-run`. Connect production only.
3. Add the environment variables and deploy.
4. Check that `/api/v1/health` answers on the project's address, that `/api/v1/admin/posts` answers 401, and that `/docs` answers 404.
5. Check that the daily job is listed under Cron Jobs.

The first deployment needs this branch to be on GitHub, but not merged.

## 4. Deploy the site

1. In the existing site project, note the current deployment, so you can return to it.
2. Set the root directory to `frontend`, the Node.js version to 24, and add the environment variables. The current deployment stays live.
3. Merge to `main`. The site builds against the running API.
4. Leave the domain and DNS as they are.

## 5. Check the live site

- [ ] The homepage, `/feed.xml`, `/sitemap.xml` and `/robots.txt` open in a private window
- [ ] `/admin` leads to sign-in, and a different GitHub account is refused
- [ ] Sign-in, saving, uploading an image, previewing and signing out work
- [ ] The first article appears on the homepage, its topic pages, the feed and the sitemap without a deployment
- [ ] Its link preview shows the right title and image
- [ ] It reads well on a phone, in light and dark

## 6. Protect and publish

- [ ] In the site project's firewall, add a rate limit for paths starting with `/api/v1/auth/`, if the plan allows it. Do the same in the API project
- [ ] On GitHub, protect `main` and require both check jobs to pass
- [ ] On GitHub, turn on private vulnerability reporting, secret scanning and push protection
- [ ] Add the site to Google Search Console and submit the sitemap
- [ ] Set usage alerts in Vercel and Neon, if available

## Later releases

1. If there is a migration, back up and apply it first. It must work with the version already running.
2. Merge to `main`. Both projects deploy, in no fixed order, so the site must also work with the previous API.
3. If the site build fails because the API was not ready, redeploy it.

## Going back

In Vercel, use Instant Rollback on the project that broke. The database can stay as it is, because migrations only add to it. Avoid `alembic downgrade` in production: it deletes data.

The version from before this platform cannot show articles from the database. Go back to it only if nothing has been published.

## When something goes wrong

| Symptom | Likely cause |
| --- | --- |
| The site build fails with `BACKEND_URL is not set` or a connection error | The variable is missing, or the API is down |
| Sign-in returns to the login page with an error | The callback URL differs from the one above, or the client secret is wrong |
| Saving fails with `not_verified` | `PUBLIC_URL` is not exactly the address in the browser |
| The dashboard says pages are waiting to be refreshed | `REVALIDATE_SECRET` differs between the projects |
| Uploads fail with `not_configured` | `BLOB_READ_WRITE_TOKEN` is missing |

The API logs one JSON line for each request, with a `request_id`. It never logs article text or secrets.
