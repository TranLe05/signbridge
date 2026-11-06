"""Worker riêng: python -m ops.motion_worker --model /path/holistic_landmarker.task [--once].

Không chạy xử lý video trong request web/cPanel. Đọc S3 riêng tư; chỉ ghi pose
riêng tư. Admin phải xem và công bố kết quả. Không tự huấn luyện model nhận diện.
"""
import argparse
import gzip
import hashlib
import json
import math
import os
import tempfile
import time
from pathlib import Path

from app.core.config import settings
from app.db.database import SessionLocal
from app.models.contribution import Contribution, ContributionMedia
from app.models.motion_job import MotionJob
from app.services import storage_service
from app.services.motion_jobs import claim_job, complete_job, fail_job, require_eligible
from app.services.pose_validation import validate_pose, pose_stats, round_floats

MAX_SECONDS = 120
MAX_FRAMES = 1800
MAX_PIXELS = 1920 * 1080


def _points(points):
    if not points:
        return []
    if isinstance(points[0], (list, tuple)):
        points = points[0]
    return [{'x': float(p.x), 'y': float(p.y), 'z': float(p.z),
             'v': float(p.visibility) if getattr(p, 'visibility', None) is not None else 1.0} for p in points]


def extract_pose(video: Path, model: Path, word: str):
    import cv2
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions
    from mediapipe.tasks.python.vision import HolisticLandmarker, HolisticLandmarkerOptions, RunningMode
    cap = cv2.VideoCapture(str(video))
    if not cap.isOpened():
        cap.release(); raise ValueError('VIDEO_DECODE_FAILED')
    options = HolisticLandmarkerOptions(base_options=BaseOptions(model_asset_path=str(model)), running_mode=RunningMode.VIDEO)
    try:
        source_fps = float(cap.get(cv2.CAP_PROP_FPS))
        if not math.isfinite(source_fps) or not 1 <= source_fps <= 240:
            raise ValueError('UNSUPPORTED_VIDEO_FPS')
        count = cap.get(cv2.CAP_PROP_FRAME_COUNT)
        if math.isfinite(count) and count / source_fps > MAX_SECONDS:
            raise ValueError('VIDEO_TOO_LONG')
        stride = max(1, math.ceil(source_fps / 15))
        fps = source_fps / stride
        frames = []; index = 0; width = height = None
        start = time.monotonic()
        with HolisticLandmarker.create_from_options(options) as landmarker:
            while True:
                if time.monotonic() - start > 12 * 60:
                    raise ValueError('PROCESSING_TIMEOUT')
                ok, bgr = cap.read()
                if not ok: break
                if index / source_fps > MAX_SECONDS or len(frames) >= MAX_FRAMES:
                    raise ValueError('VIDEO_TOO_LONG')
                if index % stride:
                    index += 1; continue
                height, width = bgr.shape[:2]
                if width * height > MAX_PIXELS:
                    scale = (MAX_PIXELS / (width * height)) ** 0.5
                    bgr = cv2.resize(bgr, (max(1, int(width * scale)), max(1, int(height * scale))))
                    height, width = bgr.shape[:2]
                image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
                timestamp = round(index / source_fps * 1000)
                result = landmarker.detect_for_video(image, timestamp)
                frames.append({'t': index / source_fps, 'body': _points(result.pose_landmarks),
                    'body_world': _points(result.pose_world_landmarks),
                    'left_hand': _points(result.left_hand_landmarks), 'right_hand': _points(result.right_hand_landmarks),
                    'left_hand_world': _points(result.left_hand_world_landmarks),
                    'right_hand_world': _points(result.right_hand_world_landmarks)})
                index += 1
        if len(frames) < 2:
            raise ValueError('VIDEO_TOO_SHORT')
        if sum(bool(f['body']) for f in frames) < len(frames) * 0.5 or sum(bool(f['left_hand'] or f['right_hand']) for f in frames) < len(frames) * 0.5:
            raise ValueError('INSUFFICIENT_BODY_HAND_TRACKING')
        data = round_floats({'word': word, 'fps': fps, 'video_width': width, 'video_height': height,
            'n_frames': len(frames), 'frames': frames})
        errors, warnings = validate_pose(data)
        if errors: raise ValueError('INVALID_EXTRACTED_POSE')
        return data, warnings
    finally:
        cap.release()


def download_source(media, destination: Path):
    if media.bucket != settings.S3_BUCKET or not media.upload_completed_at:
        raise ValueError('SOURCE_UNAVAILABLE')
    if not 0 < media.size_bytes <= settings.MAX_UPLOAD_BYTES:
        raise ValueError('SOURCE_TOO_LARGE')
    response = storage_service._internal_client().get_object(Bucket=media.bucket, Key=media.object_key)
    body = response['Body']; total = 0; digest = hashlib.sha256()
    try:
        with destination.open('wb') as out:
            while chunk := body.read(1024 * 1024):
                total += len(chunk)
                if total > settings.MAX_UPLOAD_BYTES or total > media.size_bytes:
                    raise ValueError('SOURCE_TOO_LARGE')
                digest.update(chunk); out.write(chunk)
        if total != media.size_bytes or media.sha256 and media.sha256 != digest.hexdigest():
            raise ValueError('SOURCE_CHECKSUM_MISMATCH')
    finally:
        body.close()


def run_job(model: Path, extractor=extract_pose):
    with SessionLocal() as db:
        claim = claim_job(db)
    if claim is None: return False
    job_id, token = claim
    try:
        with tempfile.TemporaryDirectory(prefix='signbridge-motion-') as temp:
            os.chmod(temp, 0o700)
            with SessionLocal() as db:
                job = db.get(MotionJob, job_id); contribution = db.get(Contribution, job.contribution_id)
                require_eligible(db, contribution)
                media = db.get(ContributionMedia, job.source_media_id)
                source = Path(temp) / 'source.video'
                download_source(media, source)
                word = contribution.sign.word
            data, warnings = extractor(source, model, word)
            errors, _ = validate_pose(data)
            if errors: raise ValueError('INVALID_EXTRACTED_POSE')
            payload = gzip.compress(json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode())
            if len(payload) > settings.MAX_UPLOAD_BYTES: raise ValueError('OUTPUT_TOO_LARGE')
            with SessionLocal() as db:
                job = db.get(MotionJob, job_id)
                if job.status != 'running' or job.lease_token != token: return True
                require_eligible(db, db.get(Contribution, job.contribution_id))
            key = f'motions/jobs/{job_id}/{token}/pose.json.gz'
            storage_service.put_object(key, payload, 'application/json', content_encoding='gzip')
            with SessionLocal() as db:
                complete_job(db, job_id, token, key, {**pose_stats(data), 'sha256': hashlib.sha256(payload).hexdigest()}, warnings)
        print(f'Job {job_id}: processed; admin review required', flush=True)
    except Exception as error:
        # Never expose storage credentials, signed URLs or raw video data in errors.
        known = {'VIDEO_DECODE_FAILED','UNSUPPORTED_VIDEO_FPS','VIDEO_TOO_LONG','VIDEO_TOO_SHORT',
            'PROCESSING_TIMEOUT','INSUFFICIENT_BODY_HAND_TRACKING','INVALID_EXTRACTED_POSE',
            'SOURCE_UNAVAILABLE','SOURCE_TOO_LARGE','SOURCE_CHECKSUM_MISMATCH','OUTPUT_TOO_LARGE'}
        code = str(error) if isinstance(error, ValueError) and str(error) in known else 'PROCESSING_FAILED'
        with SessionLocal() as db: fail_job(db, job_id, token, code)
        print(f'Job {job_id}: {code}', flush=True)
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model', type=Path, required=True)
    parser.add_argument('--once', action='store_true')
    parser.add_argument('--poll-seconds', type=int, default=5)
    args = parser.parse_args()
    if not args.model.is_file(): parser.error('Holistic model file is required')
    while True:
        processed = run_job(args.model)
        if args.once: break
        if not processed: time.sleep(max(1, args.poll_seconds))


if __name__ == '__main__': main()
