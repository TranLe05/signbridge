"""python -m signtext <registry|landmarks|quality|train|release|bench|phrase|export-web|eval-independent|evals|all|camera>"""
import json
import sys

from . import config, registry


def main(cmd):
    log = print
    if cmd in ("registry", "all"):
        rows, signs = registry.build()
        log(f"registry: {len(rows)} video, {len(signs)} sign -> {registry.REGISTRY_CSV.name}, {registry.MANIFEST_CSV.name}")
    if cmd in ("landmarks", "all"):
        log("landmarks: done/skipped = %s/%s" % __import__("signtext.landmarks", fromlist=["x"]).extract_all(registry.load_manifest(), log))
    if cmd in ("quality", "all"):
        from . import quality
        _, f = quality.run()
        log(json.dumps(f, indent=2, ensure_ascii=False))
    if cmd in ("train", "all"):
        from . import train
        log(json.dumps(train.run(log), indent=2, ensure_ascii=False))
    if cmd in ("export-web", "all"):  # trước release: release băm artifact FE
        from . import export_web
        log(json.dumps(export_web.run(), indent=2, ensure_ascii=False))
    if cmd in ("release", "all"):
        from . import train
        log(json.dumps(train.release(), indent=2, ensure_ascii=False))
    if cmd in ("bench", "all"):
        from . import bench
        log(json.dumps(bench.run(registry.load_manifest()), indent=2, ensure_ascii=False))
    if cmd == "phrase":
        from . import phrase_demo
        log(json.dumps(phrase_demo.run(), indent=2, ensure_ascii=False))
    if cmd == "eval-independent":  # C03: python -m signtext eval-independent <thư-mục-clip>
        from . import eval_independent
        log(json.dumps(eval_independent.run(sys.argv[2]), indent=2, ensure_ascii=False))
    if cmd == "evals":  # python -m signtext evals <thư-mục-clip> : chỉ số + cổng + hồi quy + leaderboard (xem evals.py)
        from . import evals
        log(json.dumps(evals.run(sys.argv[2]), indent=2, ensure_ascii=False))
    if cmd == "camera":
        from . import bench
        bench.run_camera()


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "all")
