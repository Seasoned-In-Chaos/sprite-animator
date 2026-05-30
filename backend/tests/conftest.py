import sys
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.database import Base, get_db
from app.main import app

TEST_DB_URL = "sqlite+aiosqlite:///D:/code/sprite-animator/backend/test_data/test.db"

test_engine = create_async_engine(
    TEST_DB_URL, echo=False, connect_args={"check_same_thread": False}
)
TestSessionLocal = async_sessionmaker(
    test_engine, class_=AsyncSession, expire_on_commit=False
)


@pytest_asyncio.fixture(autouse=True)
async def setup_db():
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    db_path = Path("./test_data/test.db")
    if db_path.exists():
        db_path.unlink()


async def override_get_db():
    async with TestSessionLocal() as session:
        yield session


app.dependency_overrides[get_db] = override_get_db


@pytest_asyncio.fixture
async def client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


@pytest.fixture
def sample_project_data():
    return {"name": "Test Character", "description": "A test sprite character"}


@pytest_asyncio.fixture
async def created_project(client, sample_project_data):
    response = await client.post("/api/projects", json=sample_project_data)
    assert response.status_code == 201
    return response.json()
