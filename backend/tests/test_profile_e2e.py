from app.core.config import settings

REGISTER = "/api/v1/auth/register"
LOGIN = "/api/v1/auth/login"
ME = "/api/v1/me"


def _login(client, email="duy@example.com", password="Signbridge123"):
    client.post(REGISTER, json={"email": email, "password": password, "displayName": "Duy"})
    r = client.post(LOGIN, json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["data"]


def _auth(data):
    return {"Authorization": f"Bearer {data['accessToken']}"}


# E2E
def test_full_auth_chain_as_frontend_calls_it(client):
    # 1. register + login (khong can SMTP)
    data = _login(client)
    assert data["tokenType"] == "Bearer" and data["expiresIn"] > 0

    # 2. me
    me = client.get(ME, headers=_auth(data))
    assert me.status_code == 200
    assert me.json()["data"]["user"]["displayName"] == "Duy"

    # 3. refresh -> token moi, token refresh cu bi vo hieu
    r = client.post("/api/v1/auth/refresh", json={"refreshToken": data["refreshToken"]})
    assert r.status_code == 200
    fresh = r.json()["data"]
    assert fresh["refreshToken"] != data["refreshToken"]
    assert client.get(ME, headers=_auth(fresh)).status_code == 200

    # 4. logout -> access token chet ngay, refresh token cung chet
    out = client.post(
        "/api/v1/auth/logout", json={"refreshToken": fresh["refreshToken"]}, headers=_auth(fresh)
    )
    assert out.status_code == 200
    assert client.get(ME, headers=_auth(fresh)).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refreshToken": fresh["refreshToken"]}).status_code == 401


def test_expired_access_token_then_refresh_then_retry_succeeds(client, monkeypatch):
    """Hanh vi FE phai lam: 401 -> refresh -> goi lai request cu."""
    monkeypatch.setattr(settings, "ACCESS_TOKEN_EXPIRE_MINUTES", -1)  # token sinh ra da het han
    data = _login(client)
    monkeypatch.undo()

    first = client.get(ME, headers=_auth(data))
    assert first.status_code == 401
    assert first.json()["error"]["code"] == "TOKEN_EXPIRED"

    r = client.post("/api/v1/auth/refresh", json={"refreshToken": data["refreshToken"]})
    assert r.status_code == 200

    retry = client.get(ME, headers=_auth(r.json()["data"]))
    assert retry.status_code == 200


def test_revoked_refresh_means_frontend_must_go_back_to_login(client):
    data = _login(client)
    client.post("/api/v1/auth/logout", json={"refreshToken": data["refreshToken"]}, headers=_auth(data))
    r = client.post("/api/v1/auth/refresh", json={"refreshToken": data["refreshToken"]})
    assert r.status_code == 401
    assert r.json()["error"]["code"] in ("TOKEN_REVOKED", "INVALID_TOKEN")


# PATCH /me
def test_patch_me_requires_token(client):
    assert client.patch(ME, json={"displayName": "x"}).status_code == 401


def test_patch_me_updates_only_given_fields(client):
    data = _login(client)
    r = client.patch(ME, json={"preferredRegion": "south"}, headers=_auth(data))
    assert r.status_code == 200
    user = r.json()["data"]["user"]
    assert user["preferredRegion"] == "south"
    assert user["displayName"] == "Duy"  # khong bi dong cham

    # doc lai bang GET de chung minh da LUU that, khong chi tra ve
    again = client.get(ME, headers=_auth(data)).json()["data"]["user"]
    assert again["preferredRegion"] == "south"


def test_patch_me_can_change_display_name(client):
    data = _login(client)
    r = client.patch(ME, json={"displayName": "  Duy Moi  "}, headers=_auth(data))
    assert r.json()["data"]["user"]["displayName"] == "Duy Moi"


def test_patch_me_null_clears_a_field(client):
    data = _login(client)
    client.patch(ME, json={"preferredRegion": "north"}, headers=_auth(data))
    r = client.patch(ME, json={"preferredRegion": None}, headers=_auth(data))
    assert r.json()["data"]["user"]["preferredRegion"] is None


def test_patch_me_rejects_unknown_region(client):
    data = _login(client)
    r = client.patch(ME, json={"preferredRegion": "mars"}, headers=_auth(data))
    assert r.status_code == 422
    assert r.json()["error"]["details"][0]["field"] == "preferredRegion"


def test_patch_me_empty_body_is_422(client):
    data = _login(client)
    assert client.patch(ME, json={}, headers=_auth(data)).status_code == 422


def test_patch_me_blank_display_name_is_422(client):
    data = _login(client)
    assert client.patch(ME, json={"displayName": "   "}, headers=_auth(data)).status_code == 422


def test_patch_me_cannot_touch_email_password_or_provider(client):
    data = _login(client)
    for field, value in (("email", "hack@example.com"), ("authProvider", "google"),
                         ("passwordHash", "x"), ("isActive", False), ("googleSub", "abc")):
        r = client.patch(ME, json={field: value}, headers=_auth(data))
        assert r.status_code == 422, field
    # email cu van nguyen ven
    assert client.get(ME, headers=_auth(data)).json()["data"]["user"]["email"] == "duy@example.com"


def test_user_mode_is_accepted_when_configured(client, monkeypatch):
    monkeypatch.setattr(settings, "ALLOWED_USER_MODES", "deaf,hearing")
    data = _login(client)
    r = client.patch(ME, json={"userMode": "deaf"}, headers=_auth(data))
    assert r.status_code == 200
    user = r.json()["data"]["user"]
    assert user["userMode"] == "deaf"


def test_user_mode_accepts_only_configured_values(client, monkeypatch):
    monkeypatch.setattr(settings, "ALLOWED_USER_MODES", "alpha,beta")
    data = _login(client)
    assert client.patch(ME, json={"userMode": "alpha"}, headers=_auth(data)).status_code == 200
    assert client.patch(ME, json={"userMode": "gamma"}, headers=_auth(data)).status_code == 422


def test_patch_me_in_openapi_and_config_flag(client):
    spec = client.get("/api/v1/openapi.json").json()
    assert "patch" in spec["paths"]["/api/v1/me"]
