# BlogDrop

Aditya Dey's technical blog at [blogs.adithash.in](https://blogs.adithash.in), with a private dashboard for writing and publishing. Publishing needs no commit, build or deployment.

| Folder | What it is |
| --- | --- |
| `frontend/` | Next.js: the public site and the dashboard |
| `backend/` | FastAPI: sign-in, drafts, publishing, images and all access checks |
| `docs/` | [Architecture](docs/ARCHITECTURE.md), [API](docs/API.md), [database](docs/DATABASE.md), [security](docs/SECURITY_ARCHITECTURE.md), [deployment](docs/DEPLOYMENT.md) and the original [plan](docs/PLAN.md) |

To report a security problem, see [SECURITY.md](SECURITY.md).

## Writing an article

1. Open `/admin` and sign in with GitHub. Only the owner's account is accepted.
2. Choose **New article** and write in Markdown. The preview updates as you type and the draft saves itself.
3. Paste, drop or choose images. Describe each one between the square brackets for people who cannot see it.
4. Add a description, and check the URL. It can never change after the first publication.
5. Choose **Publish**. Later edits stay private until you choose **Publish update**.

**Published versions** lists every version, and any of them can be copied back into the draft. **Unpublish** and **Archive** hide an article without deleting it.

To cross-post, publish here first. Import the article to DEV from `/feed.xml` and to Medium by its URL, then check that the canonical link points back here.

## Running locally

You need Node 24, [uv](https://docs.astral.sh/uv/) and PostgreSQL.

Create two databases, one for the app and one that the tests may erase:

    createdb blog
    createdb blog_test

Start the API:

    cd backend
    cp .env.example .env        # then fill it in
    uv sync
    uv run alembic upgrade head
    uv run uvicorn app.main:app --reload --timeout-keep-alive 30

Start the site in a second terminal:

    cd frontend
    cp .env.example .env.local  # REVALIDATE_SECRET must match the backend
    npm ci
    npm run dev

Open http://localhost:3000. Signing in needs a GitHub OAuth app for local use: see [deployment](docs/DEPLOYMENT.md#github-sign-in). Without a Blob token, images are kept in `backend/.media`.

`uv run python -m scripts.seed_sample` publishes a sample article. Use it only on a development database.

## Checks

| Where | Command | Needs |
| --- | --- | --- |
| `backend/` | `uv run pytest` | `TEST_DATABASE_URL` |
| `frontend/` | `npm run lint` and `npm test` | |
| `frontend/` | `npm run build` | The API running at `BACKEND_URL` |
| `frontend/` | `npm run e2e` | `TEST_DATABASE_URL`, and once `npx playwright install chromium` |

The tests delete everything in `TEST_DATABASE_URL`, so its name must end in `_test`. The browser tests use the real API, database and site. GitHub and Vercel Blob are replaced by stand-ins.
