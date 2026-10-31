from app.models.catalog import MotionAsset, Sign, SignCategory


def make_category(db, slug="chao-hoi", name="Chao hoi", sort_order=1) -> SignCategory:
    category = SignCategory(slug=slug, name=name, sort_order=sort_order)
    db.add(category)
    db.commit()
    return category


def make_sign(db, category, key="hello", word="xin chao", gloss="HELLO", region="") -> Sign:
    sign = Sign(key=key, word=word, gloss=gloss, category_id=category.id, region=region)
    db.add(sign)
    db.commit()
    return sign


def make_motion(db, sign, region="") -> MotionAsset:
    motion = MotionAsset(
        sign_id=sign.id,
        region=region,
        skeleton_version="v1",
        motion_version="v1",
        asset_uri="mock://x.glb",
        clip_name="clip",
        duration_ms=1000,
        sample_rate=30,
    )
    db.add(motion)
    db.commit()
    return motion


# categories
def test_list_categories_sorted_by_sort_order(client, db):
    make_category(db, slug="so-dem", name="So dem", sort_order=2)
    make_category(db, slug="chao-hoi", name="Chao hoi", sort_order=1)

    r = client.get("/api/v1/categories")
    assert r.status_code == 200
    names = [c["name"] for c in r.json()["data"]]
    assert names == ["Chao hoi", "So dem"]


# signs
def test_list_signs_returns_pagination_meta(client, db):
    category = make_category(db)
    make_sign(db, category, key="hello", word="xin chao")
    make_sign(db, category, key="thanks", word="cam on")

    r = client.get("/api/v1/signs?page=1&pageSize=1")
    assert r.status_code == 200
    body = r.json()
    assert len(body["data"]["items"]) == 1
    assert body["meta"]["totalItems"] == 2
    assert body["meta"]["totalPages"] == 2


def test_search_signs_by_keyword(client, db):
    category = make_category(db)
    make_sign(db, category, key="hello", word="xin chao")
    make_sign(db, category, key="thanks", word="cam on")

    r = client.get("/api/v1/signs?q=chao")
    items = r.json()["data"]["items"]
    assert len(items) == 1
    assert items[0]["word"] == "xin chao"


def test_filter_signs_by_category_slug(client, db):
    greeting = make_category(db, slug="chao-hoi", name="Chao hoi")
    number = make_category(db, slug="so-dem", name="So dem", sort_order=2)
    make_sign(db, greeting, key="hello", word="xin chao")
    make_sign(db, number, key="one", word="mot")

    r = client.get("/api/v1/signs?category=so-dem")
    items = r.json()["data"]["items"]
    assert len(items) == 1
    assert items[0]["word"] == "mot"


def test_filter_signs_by_region(client, db):
    category = make_category(db)
    make_sign(db, category, key="hello_n", word="xin chao (bac)", region="north")
    make_sign(db, category, key="hello_s", word="xin chao (nam)", region="south")

    r = client.get("/api/v1/signs?region=north")
    items = r.json()["data"]["items"]
    assert len(items) == 1
    assert items[0]["word"] == "xin chao (bac)"


def test_sign_detail_includes_its_motions(client, db):
    category = make_category(db)
    sign = make_sign(db, category)
    make_motion(db, sign, region="north")
    make_motion(db, sign, region="south")

    r = client.get(f"/api/v1/signs/{sign.id}")
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["word"] == "xin chao"
    assert len(data["motions"]) == 2


def test_sign_detail_with_no_motion_returns_empty_list_not_error(client, db):
    """Day la case 'missing_motion': sign co ton tai nhung chua co dong tac."""
    category = make_category(db)
    sign = make_sign(db, category, key="no_motion", word="chua co dong tac")

    r = client.get(f"/api/v1/signs/{sign.id}")
    assert r.status_code == 200
    assert r.json()["data"]["motions"] == []


def test_sign_detail_unknown_id_returns_404(client):
    fake_id = "00000000-0000-0000-0000-000000000000"
    r = client.get(f"/api/v1/signs/{fake_id}")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "NOT_FOUND"


# motions
def test_list_motions_filtered_by_sign_id(client, db):
    category = make_category(db)
    sign_a = make_sign(db, category, key="a", word="a")
    sign_b = make_sign(db, category, key="b", word="b")
    make_motion(db, sign_a)
    make_motion(db, sign_b)

    r = client.get(f"/api/v1/motions?signId={sign_a.id}")
    items = r.json()["data"]
    assert len(items) == 1
    assert items[0]["signId"] == str(sign_a.id)

def test_motion_exposes_asset_url(client, db):
    category = make_category(db)
    sign = make_sign(db, category)
    make_motion(db, sign)   # asset_uri = "mock://x.glb"
    motion = client.get(f"/api/v1/signs/{sign.id}").json()["data"]["motions"][0]
    assert motion["assetUrl"] == "mock://x.glb"