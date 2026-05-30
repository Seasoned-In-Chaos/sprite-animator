import pytest

pytestmark = pytest.mark.api


@pytest.mark.asyncio
async def test_health_check(client):
    response = await client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert "ml" in data


@pytest.mark.asyncio
async def test_get_config(client):
    response = await client.get("/api/config")
    assert response.status_code == 200
    data = response.json()
    assert "ml_mode" in data
    assert "max_upload_size_mb" in data


@pytest.mark.asyncio
async def test_create_project(client, sample_project_data):
    response = await client.post("/api/projects", json=sample_project_data)
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Test Character"
    assert "id" in data


@pytest.mark.asyncio
async def test_list_projects(client, created_project):
    response = await client.get("/api/projects")
    assert response.status_code == 200
    data = response.json()
    assert len(data) >= 1


@pytest.mark.asyncio
async def test_get_project(client, created_project):
    response = await client.get(f"/api/projects/{created_project['id']}")
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Test Character"


@pytest.mark.asyncio
async def test_update_project(client, created_project):
    response = await client.put(
        f"/api/projects/{created_project['id']}",
        json={"name": "Updated Name"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Updated Name"


@pytest.mark.asyncio
async def test_delete_project(client, created_project):
    response = await client.delete(f"/api/projects/{created_project['id']}")
    assert response.status_code == 204

    response = await client.get(f"/api/projects/{created_project['id']}")
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_get_nonexistent_project(client):
    response = await client.get("/api/projects/nonexistent-id")
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_create_project_empty_name(client):
    response = await client.post("/api/projects", json={"name": ""})
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_save_and_get_joints(client, created_project):
    joints = [
        {"x": 100.0, "y": 50.0, "confidence": 0.9, "name": "head_top"},
        {"x": 100.0, "y": 80.0, "confidence": 0.8, "name": "head"},
    ]
    response = await client.put(
        f"/api/projects/{created_project['id']}/joints",
        json={"joints": joints, "source": "manual"},
    )
    assert response.status_code == 200

    response = await client.get(f"/api/projects/{created_project['id']}/joints")
    assert response.status_code == 200
    data = response.json()
    assert data["joints"] is not None
    assert len(data["joints"]) == 2
    assert data["source"] == "manual"


@pytest.mark.asyncio
async def test_get_joints_empty_project(client, created_project):
    response = await client.get(f"/api/projects/{created_project['id']}/joints")
    assert response.status_code == 200
    data = response.json()
    assert data["joints"] is None


@pytest.mark.asyncio
async def test_ml_status(client):
    response = await client.get("/api/ml/status")
    assert response.status_code == 200
    data = response.json()
    assert "available" in data
    assert "gpu" in data
    assert "models" in data
