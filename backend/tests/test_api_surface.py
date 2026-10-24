REQUIRED = {
    ("get", "/api/v1/health"), ("get", "/api/v1/config"),
    ("post", "/api/v1/auth/register"), ("post", "/api/v1/auth/login"), ("post", "/api/v1/auth/google"),
    ("post", "/api/v1/auth/refresh"), ("post", "/api/v1/auth/logout"),
    ("post", "/api/v1/auth/forgot-password"), ("post", "/api/v1/auth/reset-password"),
    ("get", "/api/v1/me"), ("patch", "/api/v1/me"), ("get", "/api/v1/me/data-summary"),
    ("get", "/api/v1/categories"), ("get", "/api/v1/signs"), ("get", "/api/v1/signs/{sign_id}"),
    ("get", "/api/v1/motions"),
    ("post", "/api/v1/contributions"), ("get", "/api/v1/contributions"),
    ("post", "/api/v1/contributions/{contrib_id}/media/presign"),
    ("post", "/api/v1/contributions/{contrib_id}/media/complete"),
    ("post", "/api/v1/contributions/{contrib_id}/consents"),
    ("get", "/api/v1/contributions/{contrib_id}/consents"),
    ("post", "/api/v1/contributions/{contrib_id}/reviews"), ("get", "/api/v1/reviews/queue"),
    ("get", "/api/v1/rewards/balance"), ("post", "/api/v1/rewards/redeem"),
    ("get", "/api/v1/learning/deck"), ("post", "/api/v1/learning/answers"),
    ("post", "/api/v1/learning/reviews"), ("get", "/api/v1/learning/progress"),
    ("post", "/api/v1/text-to-sign/sequence"), ("post", "/api/v1/recognition/feedback"),
}


def test_every_endpoint_the_frontend_uses_is_still_published(client):
    paths = client.get("/api/v1/openapi.json").json()["paths"]
    missing = sorted(f"{m.upper()} {p}" for m, p in REQUIRED if m not in paths.get(p, {}))
    assert not missing, missing


def test_all_feature_flags_are_on(client):
    features = client.get("/api/v1/config").json()["data"]["features"]
    assert all(features.values()), features


def test_no_route_is_registered_twice():
    from collections import Counter
    from app.main import app
    seen = Counter((m, r.path) for r in app.routes if getattr(r, "methods", None) for m in r.methods)
    assert [k for k, n in seen.items() if n > 1] == []