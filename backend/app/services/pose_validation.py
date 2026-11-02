import math

BODY_POINTS = 33
HAND_POINTS = 21
MAX_ERRORS = 20

_POINT_FIELDS = (
    ("body", BODY_POINTS), ("body_world", BODY_POINTS),
    ("right_hand", HAND_POINTS), ("right_hand_world", HAND_POINTS),
    ("left_hand", HAND_POINTS), ("left_hand_world", HAND_POINTS),
)


def _num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _points_error(points, expected: int, label: str) -> str | None:
    if not isinstance(points, list) or len(points) != expected:
        return f"{label}: exactly {expected} points required"
    for i, p in enumerate(points):
        if not isinstance(p, dict) or not all(_num(p.get(k)) for k in ("x", "y", "z")):
            return f"{label}[{i}]: missing valid x/y/z"
        if "v" in p and not _num(p["v"]):
            return f"{label}[{i}].v is invalid"
    return None


def validate_pose(data) -> tuple[list[str], list[str]]:
    """Returns (errors, warnings). If there are errors, the file must be rejected."""
    errors: list[str] = []
    warnings: list[str] = []
    if not isinstance(data, dict):
        return ["Root JSON must be an object"], warnings

    fps = data.get("fps")
    if not _num(fps) or not (0 < fps <= 240):
        errors.append("fps must be a number in range (0, 240]")
    for k in ("video_width", "video_height"):
        if not _num(data.get(k)) or data[k] <= 0:
            errors.append(f"{k} must be a positive number")

    frames = data.get("frames")
    if not isinstance(frames, list) or not frames:
        errors.append("frames must be a non-empty array")
        return errors, warnings
    if data.get("n_frames") != len(frames):
        errors.append(f"n_frames ({data.get('n_frames')}) does not match actual frame count ({len(frames)})")

    last_t = None
    no_world = no_hands = 0
    for i, f in enumerate(frames):
        if len(errors) >= MAX_ERRORS:
            errors.append("... more errors omitted")
            break
        if not isinstance(f, dict):
            errors.append(f"frames[{i}] is not an object")
            continue

        t = f.get("t")
        if _num(t) and t >= 0:
            if last_t is not None and t < last_t:
                errors.append(f"frames[{i}].t is decreasing")
            last_t = t
        else:
            errors.append(f"frames[{i}].t must be a number >= 0")

        if not f.get("body_world") and not f.get("body"):
            errors.append(f"frames[{i}]: missing both body_world and body")
            continue
        if not f.get("body_world"):
            no_world += 1

        for key, expected in _POINT_FIELDS:
            val = f.get(key)
            if val in (None, []):  # hand not detected in this frame
                continue
            msg = _points_error(val, expected, f"frames[{i}].{key}")
            if msg:
                errors.append(msg)

        if not any(f.get(k) for k in ("right_hand", "right_hand_world", "left_hand", "left_hand_world")):
            no_hands += 1

        hm = f.get("head_matrix")
        if hm is not None and (not isinstance(hm, list) or len(hm) != 16 or not all(_num(x) for x in hm)):
            errors.append(f"frames[{i}].head_matrix must contain exactly 16 numbers")

    if no_world:
        warnings.append(f"{no_world}/{len(frames)} frames missing body_world: engine will fall back to normalized points (less accurate)")
    if no_hands > len(frames) / 2:
        warnings.append("More than half of the frames have no detected hands")
    return errors, warnings


def pose_stats(data: dict) -> dict:
    frames = data["frames"]
    fps = float(data["fps"])
    return {
        "n_frames": len(frames),
        "fps": fps,
        "duration_ms": round(len(frames) / fps * 1000),
        "sample_rate": max(1, round(fps)),
        "has_world": all(bool(f.get("body_world")) for f in frames),
        "has_head_matrix": any(bool(f.get("head_matrix")) for f in frames),
    }