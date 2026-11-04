def make_pose(n: int = 6, fps: float = 30.0, world: bool = True, word: str = "toi") -> dict:
    def pt(offset=0.0, with_v=False):
        p = {"x": 0.1 + offset, "y": 0.2, "z": 0.0}
        if with_v:
            p["v"] = 0.9
        return p

    def frame(i: int) -> dict:
        f = {
            "t": round(i / fps, 4),
            "body": [pt(with_v=True) for _ in range(33)],
            "right_hand": [pt(offset=i*0.01) for _ in range(21)],
            "left_hand": [pt(offset=i*0.01) for _ in range(21)],
        }
        if world:
            f["body_world"] = [pt(with_v=True) for _ in range(33)]
            f["right_hand_world"] = [pt(offset=i*0.01) for _ in range(21)]
            f["left_hand_world"] = [pt(offset=i*0.01) for _ in range(21)]
        return f

    return {
        "word": word, "fps": fps, "video_width": 1080, "video_height": 1920, "n_frames": n,
        "entry_pose": frame(0), "exit_pose": frame(n - 1),
        "frames": [frame(i) for i in range(n)],
    }