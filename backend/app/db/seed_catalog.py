from app.db.database import SessionLocal
from app.models.catalog import MotionAsset, Sign, SignCategory


def get_or_create_category(db, slug: str, name: str, sort_order: int) -> SignCategory:
    existing = db.query(SignCategory).filter_by(slug=slug).first()
    if existing:
        return existing
    category = SignCategory(slug=slug, name=name, sort_order=sort_order)
    db.add(category)
    db.flush()  # flush de category.id co gia tri, dung cho sign ben duoi
    return category


def get_or_create_sign(db, key: str, word: str, gloss: str, category: SignCategory, **kwargs) -> Sign:
    existing = db.query(Sign).filter_by(key=key).first()
    if existing:
        return existing
    sign = Sign(key=key, word=word, gloss=gloss, category_id=category.id, **kwargs)
    db.add(sign)
    db.flush()
    return sign


def add_motion(db, sign: Sign, region: str, asset_uri: str, **kwargs) -> None:
    # kiem tra da co roi thi khong tao trung
    existing = (
        db.query(MotionAsset).filter_by(sign_id=sign.id, region=region).first()
    )
    if existing:
        return
    motion = MotionAsset(
        sign_id=sign.id,
        region=region,
        asset_uri=asset_uri,
        skeleton_version=kwargs.get("skeleton_version", "v1"),
        motion_version=kwargs.get("motion_version", "v1"),
        clip_name=kwargs.get("clip_name", f"{sign.key}_{region or 'default'}"),
        duration_ms=kwargs.get("duration_ms", 1500),
        sample_rate=kwargs.get("sample_rate", 30),
        entry_pose_key=kwargs.get("entry_pose_key"),
        exit_pose_key=kwargs.get("exit_pose_key"),
        face_track=kwargs.get("face_track", False),
        validation_status=kwargs.get("validation_status", "pending"),
    )
    db.add(motion)


def main() -> None:
    db = SessionLocal()
    try:
        # tao category
        greeting = get_or_create_category(db, "chao-hoi", "Chao hoi", sort_order=1)
        number = get_or_create_category(db, "so-dem", "So dem", sort_order=2)

        # tao sign - it nhat vai cai, du de FE test
        hello = get_or_create_sign(
            db,
            key="hello",
            word="xin chao",
            gloss="HELLO",
            category=greeting,
            description="Vay tay chao khi gap nhau",
            validation_status="verified",
        )
        thanks = get_or_create_sign(
            db,
            key="thank_you",
            word="cam on",
            gloss="THANK-YOU",
            category=greeting,
            validation_status="verified",
        )
        one = get_or_create_sign(
            db,
            key="number_one",
            word="mot",
            gloss="ONE",
            category=number,
            validation_status="verified",
        )
        # sign nay CO TINH tao thieu motion, de FE test truong hop missing_motion
        no_motion_yet = get_or_create_sign(
            db,
            key="number_two",
            word="hai",
            gloss="TWO",
            category=number,
            validation_status="pending",
        )

        # tao motion cho tung sign (mock uri, danh dau ro la mock)
        add_motion(db, hello, region="north", asset_uri="mock://motions/hello_north.glb")
        add_motion(db, hello, region="south", asset_uri="mock://motions/hello_south.glb")
        add_motion(db, thanks, region="", asset_uri="mock://motions/thank_you.glb")
        add_motion(db, one, region="", asset_uri="mock://motions/number_one.glb")
        # khong tao motion cho no_motion_yet -> day chinh la case "missing motion"

        db.commit()
        print("Seed catalog xong.")
        print(f"- categories: {db.query(SignCategory).count()}")
        print(f"- signs: {db.query(Sign).count()}")
        print(f"- motions: {db.query(MotionAsset).count()}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
