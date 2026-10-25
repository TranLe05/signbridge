"""python -m ops.smoke_test https://staging-api.example.com --write
--write: cho phép tạo user và contribution thử. Chỉ dùng trên staging."""
import argparse
import sys
import uuid

import httpx


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("base_url")
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()
    api = args.base_url.rstrip("/") + "/api/v1"
    results: list[bool] = []

    def check(name: str, ok: bool, detail: str = "") -> None:
        results.append(ok)
        print(f"[{'PASS' if ok else 'FAIL'}] {name} {detail}")

    with httpx.Client(timeout=20) as c:
        r = c.get(f"{api}/health")
        check("health", r.status_code == 200 and r.json()["data"]["dependencies"]["database"] == "up")

        r = c.get(f"{api}/config")
        feats = r.json()["data"]["features"] if r.status_code == 200 else {}
        check("config: mọi feature bật", bool(feats) and all(feats.values()), str(feats))
        check("config: có policyVersion", bool(r.json()["data"].get("policyVersion")))

        r = c.get(f"{api}/signs", params={"pageSize": 1})
        check("dictionary có dữ liệu", r.status_code == 200 and r.json()["meta"]["totalItems"] > 0)

        r = c.post(f"{api}/text-to-sign/sequence", json={"text": "xin chào"})
        check("text-to-sign trả 200", r.status_code == 200 and "tokens" in r.json()["data"])

        if not args.write:
            print("Bỏ qua phần ghi dữ liệu (thêm --write để chạy).")
            return 0 if all(results) else 1

        email, pw = f"smoke-{uuid.uuid4().hex[:8]}@example.com", "Smoke12345"
        r = c.post(f"{api}/auth/register", json={"email": email, "password": pw})
        check("register", r.status_code == 201)
        r = c.post(f"{api}/auth/login", json={"email": email, "password": pw})
        ok = r.status_code == 200
        check("login", ok)
        if not ok:
            return 1
        data = r.json()["data"]
        h = {"Authorization": f"Bearer {data['accessToken']}"}

        check("me", c.get(f"{api}/me", headers=h).status_code == 200)
        check("điểm bắt đầu từ 0", c.get(f"{api}/rewards/balance", headers=h).json()["data"]["points"] == 0)

        sign = c.get(f"{api}/signs", params={"pageSize": 1}).json()["data"]["items"][0]["id"]
        key = f"smoke-{uuid.uuid4().hex[:12]}"
        a = c.post(f"{api}/contributions", json={"signId": sign, "clientRequestId": key}, headers=h)
        b = c.post(f"{api}/contributions", json={"signId": sign, "clientRequestId": key}, headers=h)
        check("contribution idempotent",
              a.status_code == 201 and b.status_code == 200
              and a.json()["data"]["id"] == b.json()["data"]["id"])

        cid = a.json()["data"]["id"]
        p = c.post(f"{api}/contributions/{cid}/media/presign",
                   json={"contentType": "video/webm;codecs=vp9", "sizeBytes": 100}, headers=h)
        url = p.json()["data"]["uploadUrl"] if p.status_code == 200 else ""
        check("presign trả URL công khai (https)", url.startswith("https://"))
        done = c.post(f"{api}/contributions/{cid}/media/complete", headers=h)
        check("BE chạm được storage (file chưa upload -> 400)",
              done.status_code == 400 and done.json()["error"]["code"] == "UPLOAD_NOT_FOUND",
              f"status={done.status_code}")

        fb = c.post(f"{api}/recognition/feedback", headers=h, json={
            "predictionId": f"smoke-{uuid.uuid4().hex[:8]}", "label": "HELLO", "isCorrect": True})
        check("recognition feedback", fb.status_code == 201)

        check("logout", c.post(f"{api}/auth/logout", json={}, headers=h).status_code == 200)
        check("token chết sau logout", c.get(f"{api}/me", headers=h).status_code == 401)

    print(f"\n{sum(results)}/{len(results)} PASS")
    return 0 if all(results) else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except httpx.HTTPError as exc:
        print(f"[FAIL] Không gọi được API: {type(exc).__name__}: {exc}")
        sys.exit(1)