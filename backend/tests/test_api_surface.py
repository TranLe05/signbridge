import pytest
from collections import Counter
from app.main import app

REQUIRED = {
    # System & Auth
    ("get", "/api/v1/health"), ("get", "/api/v1/config"),
    ("post", "/api/v1/auth/register"), ("post", "/api/v1/auth/login"), ("post", "/api/v1/auth/google"),
    ("post", "/api/v1/auth/refresh"), ("post", "/api/v1/auth/logout"),
    ("post", "/api/v1/auth/forgot-password"), ("post", "/api/v1/auth/reset-password"),
    
    # Profile & Dashboard
    ("get", "/api/v1/me"), ("patch", "/api/v1/me"), ("get", "/api/v1/me/data-summary"),
    
    # Catalog & Dictionary
    ("get", "/api/v1/categories"), ("get", "/api/v1/signs"), ("get", "/api/v1/signs/{sign_id}"),
    ("get", "/api/v1/motions"),
    
    # Contributions & Reviews
    ("post", "/api/v1/contributions"), ("get", "/api/v1/contributions"),
    ("post", "/api/v1/contributions/{contrib_id}/media/presign"),
    ("post", "/api/v1/contributions/{contrib_id}/media/complete"),
    ("post", "/api/v1/contributions/{contrib_id}/consents"),
    ("get", "/api/v1/contributions/{contrib_id}/consents"),
    ("post", "/api/v1/contributions/{contrib_id}/reviews"), ("get", "/api/v1/reviews/queue"),
    
    # Rewards
    ("get", "/api/v1/rewards/balance"), ("post", "/api/v1/rewards/redeem"),
    
    # Learning (Pro/Free)
    ("get", "/api/v1/learning/deck"), ("post", "/api/v1/learning/answers"),
    ("post", "/api/v1/learning/reviews"), ("get", "/api/v1/learning/progress"),
    
    # Core AI Features
    ("post", "/api/v1/text-to-sign/sequence"), ("post", "/api/v1/recognition/feedback"),
    
    # --- NEW: B2B Organizations & Payments ---
    ("get", "/api/v1/payment/plans"), 
    ("post", "/api/v1/payment/create"), 
    ("get", "/api/v1/payment/status/{order_id}"),
    ("post", "/api/v1/organizations"), 
    ("get", "/api/v1/organizations/me"), 
    ("post", "/api/v1/organizations/join"), 
    ("get", "/api/v1/organizations/{org_id}/members"), 
    ("delete", "/api/v1/organizations/{org_id}/members/{user_id}"),
    ("post", "/api/v1/admin/organizations/{org_id}/subscriptions"),
    
    # --- NEW: Translations ---
    ("post", "/api/v1/translations/resolve"), 
    ("get", "/api/v1/translations/history"),
    ("post", "/api/v1/translations/history/{history_id}/corrections"), 
    ("post", "/api/v1/translations/proposals/{proposal_id}/vote"), 
    ("delete", "/api/v1/translations/history/{history_id}"),
    ("delete", "/api/v1/translations/my-data")
}

def test_every_endpoint_the_frontend_uses_is_still_published(client):
    paths = client.get("/api/v1/openapi.json").json()["paths"]
    missing = sorted(f"{m.upper()} {p}" for m, p in REQUIRED if m not in paths.get(p, {}))
    assert not missing, missing

def test_all_feature_flags_are_on(client):
    features = client.get("/api/v1/config").json()["data"]["features"]
    assert all(features.values()), features

def test_no_route_is_registered_twice():
    seen = Counter((m, r.path) for r in app.routes if getattr(r, "methods", None) for m in r.methods)
    assert [k for k, n in seen.items() if n > 1] == []


# ------------------------------------------------------------------
# YÊU CẦU 5: BẢO VỆ CÁC ENDPOINT THIẾT YẾU KHỎI PAYWALL (PRO_REQUIRED)
# ------------------------------------------------------------------
ESSENTIAL_ENDPOINTS = [
    ("get", "/api/v1/signs"),
    ("get", "/api/v1/categories"),
    ("get", "/api/v1/motions"),
    ("post", "/api/v1/text-to-sign/sequence"),
    ("post", "/api/v1/translations/resolve"),
    ("get", "/api/v1/translations/history"),
    # Route có tham số động, 404 hoặc 422 đều chấp nhận được, miễn không phải 403 PRO_REQUIRED
    ("post", "/api/v1/translations/proposals/123e4567-e89b-12d3-a456-426614174000/vote"),
    ("delete", "/api/v1/translations/my-data"),
    ("post", "/api/v1/recognition/feedback"),
    ("get", "/api/v1/contributions"),
    ("get", "/api/v1/rewards/balance"),
]

@pytest.mark.parametrize("method, path", ESSENTIAL_ENDPOINTS)
def test_essential_endpoints_are_never_paywalled(client, make_user, method, path):
    # Tạo user hoàn toàn Free
    _, h = make_user()
    
    # Gửi request với body rỗng
    if method == "get":
        r = client.get(path, headers=h)
    elif method == "post":
        r = client.post(path, json={}, headers=h)
    elif method == "delete":
        r = client.delete(path, headers=h)
        
    # Tuyệt đối KHÔNG được phép trả về 403 PRO_REQUIRED
    is_paywalled = (r.status_code == 403 and r.json().get("error", {}).get("code") == "PRO_REQUIRED")
    
    assert not is_paywalled, f"NGUY HIỂM: Endpoint {method.upper()} {path} đang bị chặn sai bởi Paywall (PRO_REQUIRED)!"