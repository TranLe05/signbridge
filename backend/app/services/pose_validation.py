import math

BODY_POINTS = 33
HAND_POINTS = 21
MAX_ERRORS = 20
FLOAT_DIGITS = 5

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


def round_floats(obj, digits: int = FLOAT_DIGITS):
    """Rounds all floats (notebook's EMA output can have up to 16 digits)."""
    if isinstance(obj, float):
        return round(obj, digits)
    if isinstance(obj, list):
        return [round_floats(x, digits) for x in obj]
    if isinstance(obj, dict):
        return {k: round_floats(v, digits) for k, v in obj.items()}
    return obj


def hand_quality(frames: list[dict]) -> dict:
    """Hand quality heuristic index. Requires frames that have passed point count validation."""
    checked = swapped = stale = hand_frames = longest = 0
    prev: dict = {}
    runs = {"right_hand": 0, "left_hand": 0}
    
    for f in frames:
        body = f.get("body")
        usable = isinstance(body, list) and len(body) == BODY_POINTS
        for side, own_i, other_i in (("right_hand", 16, 15), ("left_hand", 15, 16)):
            hand = f.get(side)
            if not hand:
                prev[side] = None
                runs[side] = 0
                continue
            hand_frames += 1
            last = prev.get(side)
            if last is not None and hand[0] == last[0] and hand[8] == last[8]:
                stale += 1
                runs[side] += 1
                longest = max(longest, runs[side])
            else:
                runs[side] = 0
            prev[side] = hand
            
            if usable:
                own, other = body[own_i], body[other_i]
                if own.get("v", 1.0) >= 0.5 and other.get("v", 1.0) >= 0.5:
                    checked += 1
                    d_own = math.hypot(hand[0]["x"] - own["x"], hand[0]["y"] - own["y"])
                    d_other = math.hypot(hand[0]["x"] - other["x"], hand[0]["y"] - other["y"])
                    if d_own > 0.15 and d_other < d_own * 0.5:
                        swapped += 1
                        
    return {
        "handFrames": hand_frames, "handFramesChecked": checked, "handSwapFrames": swapped,
        "staleHandFrames": stale, "longestStaleRun": longest,
    }


def _quality_warnings(q: dict) -> list[str]:
    out: list[str] = []
    if q["handFramesChecked"] and q["handSwapFrames"] / q["handFramesChecked"] > 0.02:
        out.append(
            f"{q['handSwapFrames']}/{q['handFramesChecked']} times the wrist is closer to the opposite wrist "
            "(suspected left/right hand labels are swapped)"
        )
    if q["handFrames"] and (q["staleHandFrames"] / q["handFrames"] > 0.15 or q["longestStaleRun"] >= 8):
        out.append(
            f"{q['staleHandFrames']}/{q['handFrames']} hand frames are identical to the previous frame "
            f"(suspected forward-fill, stationary hand); longest run is {q['longestStaleRun']} consecutive frames"
        )
    return out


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
    if not errors:
        warnings.extend(_quality_warnings(hand_quality(frames)))
        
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
        "quality": hand_quality(frames),
    }