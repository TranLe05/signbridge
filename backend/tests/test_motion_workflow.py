import gzip
import hashlib
import io
import json
import uuid

from sqlalchemy import select, func
from app.core.config import settings
from app.core.security import now_utc
from app.db.database import SessionLocal
from app.models.catalog import MotionAsset
from app.models.contribution import ConsentRecord, ContributionMedia
from app.models.flywheel import PointLedger
from app.models.motion_job import MotionJob
from app.services.motion_jobs import claim_job, complete_job, fail_job
from tests.pose_fixtures import make_pose
from app.services.pose_validation import pose_stats


def source(db, contribution, publication=True):
    if publication:
        db.add(ConsentRecord(user_id=contribution.user_id, contribution_id=contribution.id, purpose='motion_publication', version=1,
            granted=True, policy_version=settings.POLICY_VERSION))
    payload = b'private video test bytes'
    media = ContributionMedia(contribution_id=contribution.id, kind='raw', bucket=settings.S3_BUCKET,
        object_key='private/' + str(uuid.uuid4()), content_type='video/mp4', size_bytes=len(payload),
        sha256=hashlib.sha256(payload).hexdigest(), upload_completed_at=now_utc())
    db.add(media); db.commit()
    return media, payload


def queue(client, headers, contribution, key=None):
    return client.post('/api/v1/admin/motion-jobs', headers=headers,
        json={'contributionId': str(contribution.id), 'region': 'south', 'clientRequestId': key or str(uuid.uuid4())})


def test_admin_and_explicit_publication_consent_required(client, db, make_user, make_sign, make_contrib):
    owner, h = make_user(); _, qa_h = make_user('qa'); _, admin_h = make_user('admin')
    contribution = make_contrib(owner, make_sign(), 'accepted'); source(db, contribution, publication=False)
    assert queue(client, h, contribution).status_code == 403
    assert queue(client, qa_h, contribution).status_code == 403
    assert queue(client, admin_h, contribution).status_code == 409
    assert db.scalar(select(func.count()).select_from(MotionJob)) == 0


def test_queue_deduplication_lease_publish_and_revoke(client, db, make_user, make_sign, make_contrib, monkeypatch):
    admin, admin_h = make_user('admin'); owner, owner_h = make_user()
    sign = make_sign(); sign.word = 'Tôi'; db.commit()
    contribution = make_contrib(owner, sign, 'accepted'); source(db, contribution)
    key = str(uuid.uuid4())
    first = queue(client, admin_h, contribution, key); assert first.status_code == 200, first.text
    jid = first.json()['data']['id']; base = '/api/v1/admin/motion-jobs/' + jid
    assert queue(client, admin_h, contribution, key).json()['data']['id'] == jid
    assert queue(client, admin_h, contribution).json()['data']['id'] == jid
    assert db.scalar(select(func.count()).select_from(MotionJob)) == 1
    other = make_contrib(owner, sign, 'accepted'); source(db, other)
    assert queue(client, admin_h, other, key).status_code == 409
    claim = claim_job(db); assert str(claim[0]) == jid
    assert claim_job(db) is None
    assert not complete_job(db, claim[0], uuid.uuid4(), 'wrong', {}, [])
    stats = pose_stats(make_pose())
    assert complete_job(db, *claim, 'motions/new-pose.json.gz', stats, [])
    monkeypatch.setattr('app.services.storage_service.presign_get', lambda key, ttl: 'https://storage.test/' + key)
    assert client.get(base + '/preview', headers=admin_h).json()['data']['meaning'] == 'Tôi'
    assert client.post(base + '/publish', headers=admin_h, json={}).status_code == 422
    result = client.post(base + '/publish', headers=admin_h, json={'confirmed': True})
    assert result.status_code == 200, result.text
    motion_id = result.json()['data']['motionId']
    assert client.post(base + '/publish', headers=admin_h, json={'confirmed': True}).json()['data']['motionId'] == motion_id
    db.expire_all(); job = db.get(MotionJob, uuid.UUID(jid))
    assert job.reviewed_by == admin.id and job.reviewed_at
    listed = client.get('/api/v1/motions', params={'signId': str(sign.id)}).json()
    assert motion_id in str(listed)
    withdrawn = client.post(f'/api/v1/contributions/{contribution.id}/consents', headers=owner_h,
        json={'policyVersion': settings.POLICY_VERSION, 'consents': [{'purpose': 'motion_publication', 'granted': False}]})
    assert withdrawn.status_code == 200, withdrawn.text
    db.expire_all(); assert db.get(MotionAsset, uuid.UUID(motion_id)).validation_status == 'revoked'
    assert motion_id not in str(client.get('/api/v1/motions', params={'signId': str(sign.id)}).json())
    assert client.get(base + '/preview', headers=admin_h).status_code == 409
    assert client.post(base + '/retry', headers=admin_h).status_code == 409


def test_worker_stores_private_pose_requires_human_review(client, db, make_user, make_sign, make_contrib, monkeypatch, tmp_path):
    from ops.motion_worker import run_job
    owner, _ = make_user(); _, admin_h = make_user('admin')
    contribution = make_contrib(owner, make_sign(), 'accepted'); media, payload = source(db, contribution)
    jid = uuid.UUID(queue(client, admin_h, contribution).json()['data']['id'])
    class Storage:
        def get_object(self, **kwargs):
            assert kwargs == {'Bucket': settings.S3_BUCKET, 'Key': media.object_key}
            return {'Body': io.BytesIO(payload)}
    outputs = []
    monkeypatch.setattr('app.services.storage_service._internal_client', lambda: Storage())
    monkeypatch.setattr('app.services.storage_service.put_object', lambda key, body, content_type, **kw: outputs.append((key, body, content_type, kw)))
    def extractor(path, model, word):
        assert path.read_bytes() == payload and word == contribution.sign.word
        return make_pose(), []
    assert run_job(tmp_path / 'model.task', extractor)
    db.expire_all(); job = db.get(MotionJob, jid)
    assert job.status == 'ready' and job.motion_id is None
    assert db.scalar(select(func.count()).select_from(MotionAsset)) == 0
    assert len(outputs) == 1 and str(jid) in outputs[0][0]
    assert json.loads(gzip.decompress(outputs[0][1]))['n_frames'] == 6
    assert outputs[0][3] == {'content_encoding': 'gzip'}


def test_worker_cancellation_cannot_be_completed_by_stale_lease(client, db, make_user, make_sign, make_contrib):
    owner, _ = make_user(); _, admin_h = make_user('admin')
    contribution = make_contrib(owner, make_sign(), 'accepted'); source(db, contribution)
    jid = queue(client, admin_h, contribution).json()['data']['id']; claim = claim_job(db)
    assert client.post(f'/api/v1/admin/motion-jobs/{jid}/cancel', headers=admin_h).status_code == 200
    db.expire_all(); assert not complete_job(db, *claim, 'late', pose_stats(make_pose()), [])
    fail_job(db, *claim)
    assert db.get(MotionJob, uuid.UUID(jid)).status == 'cancelled'


def test_qa_media_and_review_replay_award_points_once(client, db, make_user, make_sign, make_contrib, monkeypatch):
    owner, h = make_user(); _, qa_h = make_user('qa')
    contribution = make_contrib(owner, make_sign()); source(db, contribution, publication=False)
    monkeypatch.setattr('app.services.storage_service.presign_get', lambda key, ttl: 'https://storage.test/video')
    path = f'/api/v1/reviews/{contribution.id}/media'
    assert client.get(path, headers=h).status_code == 403
    assert client.get(path, headers=qa_h).json()['data']['videoUrl'] == 'https://storage.test/video'
    review = f'/api/v1/contributions/{contribution.id}/reviews'
    body = {'status': 'accepted', 'clientRequestId': str(uuid.uuid4()), 'qualityRating': 4, 'meaningCorrect': True}
    first = client.post(review, headers=qa_h, json=body); assert first.status_code == 200, first.text
    second = client.post(review, headers=qa_h, json=body)
    assert second.headers['Idempotent-Replayed'] == 'true'
    assert second.json()['data']['id'] == first.json()['data']['id']
    assert db.scalar(select(func.count()).select_from(PointLedger)) == 1
    assert client.post(review, headers=qa_h, json={**body, 'qualityRating': 1}).status_code == 409
