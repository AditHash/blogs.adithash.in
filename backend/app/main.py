from fastapi import APIRouter, FastAPI, Request

from app import admin_posts, auth, posts, tags

app = FastAPI(title="blogs.adithash.in API")

api = APIRouter(prefix="/api/v1")


@api.get("/health")
def health() -> dict[str, str]:
    """Report that the process is up. Deliberately does not touch the database."""
    return {"status": "ok"}


api.include_router(posts.router)
api.include_router(tags.router)
api.include_router(auth.router)
api.include_router(admin_posts.router)
app.include_router(api)


@app.middleware("http")
async def never_cache_private_responses(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith(("/api/v1/auth", "/api/v1/admin")):
        response.headers["Cache-Control"] = "no-store"
    return response
