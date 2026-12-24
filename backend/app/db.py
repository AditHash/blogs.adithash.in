from collections.abc import Iterator
from functools import lru_cache
from typing import Annotated

from fastapi import Depends
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session

from app.config import get_settings


@lru_cache
def get_engine() -> Engine:
    return create_engine(
        get_settings().database_url.get_secret_value(),
        # Neon closes idle connections when it sleeps, so test each one before using it.
        pool_pre_ping=True,
        # Neon's pooler can move us between server connections, where a statement
        # prepared earlier may not exist.
        connect_args={"prepare_threshold": None},
        # Keep article text out of error logs.
        hide_parameters=True,
    )


def get_db() -> Iterator[Session]:
    with Session(get_engine()) as session:
        yield session


Db = Annotated[Session, Depends(get_db)]
