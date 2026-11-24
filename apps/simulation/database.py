import os
from functools import lru_cache

from sqlalchemy import create_engine


@lru_cache
def database():
    return create_engine(os.environ["DATABASE_URL"], pool_pre_ping=True)
