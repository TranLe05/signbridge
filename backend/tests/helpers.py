from app.core.config import settings
from app.models.contribution import ConsentRecord


def grant_required(client, headers, contrib_id):
    r = client.post(
        f"/api/v1/contributions/{contrib_id}/consents",
        json={"consents": [{"purpose": "storage", "granted": True},
                           {"purpose": "qa_review", "granted": True}],
              "policyVersion": settings.POLICY_VERSION},
        headers=headers,
    )
    assert r.status_code == 200, r.text


def grant_required_in_db(db, contrib):
    for purpose in ("storage", "qa_review"):
        db.add(ConsentRecord(
            user_id=contrib.user_id, contribution_id=contrib.id, purpose=purpose,
            granted=True, policy_version=settings.POLICY_VERSION, version=1,
        ))
    db.commit()