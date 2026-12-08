import os

# Unit tests run against in-memory SQLite: no PostgreSQL needed in CI's test stage.
os.environ["DATABASE_URL"] = "sqlite+pysqlite:///:memory:"
os.environ["BASE_URL"] = "http://sho.rt"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from shortener.db import Base, engine  # noqa: E402
from shortener.main import app  # noqa: E402


@pytest.fixture
def client():
    Base.metadata.drop_all(engine)
    with TestClient(app) as test_client:  # runs the lifespan (creates tables)
        yield test_client
