def test_health_returns_envelope(client):
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    body = r.json()
    assert "data" in body and "meta" in body
    assert body["meta"]["requestId"]
    assert body["data"]["dependencies"]["database"] == "up"


def test_config_exposes_versions_and_no_secrets(client):
    r = client.get("/api/v1/config")
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["apiVersion"] == "v1"
    assert "mapperVersion" in data
    assert "jwtsecret" not in str(data).lower().replace("_", "")


def test_unknown_path_returns_error_envelope(client):
    r = client.get("/api/v1/khong-ton-tai")
    assert r.status_code == 404
    body = r.json()
    assert body["error"]["code"] == "NOT_FOUND"
    assert body["meta"]["requestId"]


def test_config_exposes_policy_version(client):
    assert client.get("/api/v1/config").json()["data"]["policyVersion"]


def test_unsupported_method_is_not_reported_as_server_error(client):
    r = client.patch("/api/v1/health")
    assert r.status_code == 405 and r.json()["error"]["code"] != "INTERNAL_ERROR"