from fastapi import APIRouter, FastAPI

from app import posts

app = FastAPI(title="blogs.adithash.in API")

api = APIRouter(prefix="/api/v1")


@api.get("/health")
def health() -> dict[str, str]:
    """Report that the process is up. Deliberately does not touch the database."""
    return {"status": "ok"}


api.include_router(posts.router)
app.include_router(api)
