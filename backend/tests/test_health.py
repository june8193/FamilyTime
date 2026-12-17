def test_health_endpoint_returns_200_when_db_is_connected(client):
    """GET /api/health verifies DB connectivity and returns 200 OK."""
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}
