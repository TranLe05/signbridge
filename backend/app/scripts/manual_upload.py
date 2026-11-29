import os
import sys

import requests

BASE_URL = os.environ.get("SB_BASE_URL", "http://localhost:8000/api/v1")
TIMEOUT = 30


def main(video_path: str) -> None:
    token = os.environ["SB_TOKEN"]
    contrib = f"{BASE_URL}/contributions/{os.environ['SB_CONTRIBUTION_ID']}"
    headers = {"Authorization": f"Bearer {token}"}
    with open(video_path, "rb") as f:
        video = f.read()

    policy = requests.get(f"{BASE_URL}/config", timeout=TIMEOUT)
    policy.raise_for_status()
    requests.post(
        f"{contrib}/consents",
        headers=headers,
        timeout=TIMEOUT,
        json={
            "policyVersion": policy.json()["data"]["policyVersion"],
            "consents": [
                {"purpose": "storage", "granted": True},
                {"purpose": "qa_review", "granted": True},
            ],
        },
    ).raise_for_status()

    presign = requests.post(
        f"{contrib}/media/presign",
        headers=headers,
        timeout=TIMEOUT,
        json={"contentType": "video/mp4", "sizeBytes": len(video)},
    )
    presign.raise_for_status()
    data = presign.json()["data"]

    requests.put(data["uploadUrl"], headers=data["headers"], data=video, timeout=300).raise_for_status()

    done = requests.post(
        f"{contrib}/media/complete", headers=headers, timeout=TIMEOUT, json={"mediaId": data["mediaId"]}
    )
    done.raise_for_status()
    print("Uploaded:", done.json()["data"]["lifecycleStatus"])


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: python scripts/manual_upload.py <video.mp4>")
    main(sys.argv[1])