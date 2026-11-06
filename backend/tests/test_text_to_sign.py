import uuid

from app.models.catalog import MotionAsset, Sign, SignAlias, SignCategory
from app.services.text_to_sign import normalize

URL = "/api/v1/text-to-sign/sequence"


def _cat(db):
    c = SignCategory(slug=f"c-{uuid.uuid4().hex[:6]}", name="c")
    db.add(c)
    db.commit()
    return c


def _sign(db, cat, word, key=None, region="", motions=("",)):
    s = Sign(key=key or f"k-{uuid.uuid4().hex[:6]}", word=word, gloss=word.upper(),
             category_id=cat.id, region=region)
    db.add(s)
    db.commit()
    for r in motions:
        db.add(MotionAsset(sign_id=s.id, region=r, skeleton_version="v1", motion_version="v1",
                           asset_uri="mock://x.glb", clip_name="c", duration_ms=1000, sample_rate=30))
    db.commit()
    return s


def _post(client, text, **extra):
    return client.post(URL, json={"text": text, **extra})


def test_resolved_token_is_public_and_returns_sequence(client, db):
    _sign(db, _cat(db), "xin chào")
    r = _post(client, "Xin chào!")  # không cần token
    assert r.status_code == 200
    d = r.json()["data"]
    t = d["tokens"][0]
    assert t["status"] == "resolved" and t["matchType"] == "exact" and t["motion"] is not None
    assert len(d["sequence"]) == 1 and d["summary"]["complete"] is True


def test_longest_phrase_wins_over_single_words(client, db):
    cat = _cat(db)
    _sign(db, cat, "cảm ơn")
    _sign(db, cat, "cảm")
    d = _post(client, "cảm ơn").json()["data"]
    assert [t["text"] for t in d["tokens"]] == ["cảm ơn"]


def test_unknown_token_still_returns_200(client, db):
    _sign(db, _cat(db), "xin chào")
    r = _post(client, "xyzzy")
    assert r.status_code == 200
    d = r.json()["data"]
    assert d["tokens"][0]["status"] == "unknown_token" and d["tokens"][0]["signId"] is None
    assert d["summary"]["complete"] is False and d["sequence"] == []


def test_alias_without_sign_is_missing_sign(client, db):
    db.add(SignAlias(alias=normalize("tạm biệt"), sign_key="bye"))
    db.commit()
    t = _post(client, "tạm biệt").json()["data"]["tokens"][0]
    assert t["status"] == "missing_sign" and t["matchType"] == "alias"


def test_alias_resolves_to_existing_sign(client, db):
    _sign(db, _cat(db), "xin chào", key="hello")
    db.add(SignAlias(alias=normalize("chào bạn"), sign_key="hello"))
    db.commit()
    t = _post(client, "chào bạn").json()["data"]["tokens"][0]
    assert t["status"] == "resolved" and t["matchType"] == "alias" and t["gloss"] == "XIN CHÀO"


def test_sign_without_motion_is_missing_motion(client, db):
    _sign(db, _cat(db), "xin chào", motions=())
    d = _post(client, "xin chào").json()["data"]
    assert d["tokens"][0]["status"] == "missing_motion" and d["sequence"] == []


def test_accentless_input_falls_back_to_loose_match(client, db):
    _sign(db, _cat(db), "xin chào")
    t = _post(client, "xin chao").json()["data"]["tokens"][0]
    assert t["status"] == "resolved" and t["matchType"] == "loose"


def test_ambiguous_accentless_input_is_not_guessed(client, db):
    cat = _cat(db)
    _sign(db, cat, "má")
    _sign(db, cat, "mã")
    assert _post(client, "ma").json()["data"]["tokens"][0]["status"] == "unknown_token"
    assert _post(client, "má").json()["data"]["tokens"][0]["status"] == "resolved"


def test_mixed_sentence_keeps_order(client, db):
    cat = _cat(db)
    _sign(db, cat, "xin chào")
    _sign(db, cat, "cảm ơn")
    d = _post(client, "xin chào xyzzy cảm ơn").json()["data"]
    assert [t["status"] for t in d["tokens"]] == ["resolved", "unknown_token", "resolved"]
    assert len(d["sequence"]) == 2
    assert d["summary"] == {"total": 3, "resolved": 2, "unknownToken": 1,
                            "missingSign": 0, "missingMotion": 0, "complete": False}


def test_region_picks_matching_motion(client, db):
    _sign(db, _cat(db), "xin chào", motions=("north", "south"))
    assert _post(client, "xin chào", region="south").json()["data"]["tokens"][0]["motion"]["region"] == "south"
    assert _post(client, "xin chào", region="north").json()["data"]["tokens"][0]["motion"]["region"] == "north"


def test_invalid_input_is_422(client):
    assert _post(client, "   ").status_code == 422
    assert _post(client, "a" * 501).status_code == 422
    assert _post(client, "xin chào", region="mars").status_code == 422


def test_punctuation_only_text_returns_empty_result(client):
    d = _post(client, "???").json()["data"]
    assert d["tokens"] == [] and d["summary"]["complete"] is False


def test_config_reports_new_features(client):
    f = client.get("/api/v1/config").json()["data"]["features"]
    assert f["textToSign"] is True and f["recognitionFeedback"] is True

def test_accented_toi_does_not_borrow_pronoun_motion(client, db):
    cat = _cat(db)
    pronoun = _sign(db, cat, "tôi", key="toi")
    d = _post(client, "tôi tới").json()["data"]
    assert [t["status"] for t in d["tokens"]] == ["resolved", "unknown_token"]
    assert d["tokens"][0]["signId"] == str(pronoun.id)
    assert d["tokens"][1]["signId"] is None
    assert len(d["sequence"]) == 1
    assert _post(client, "toi").json()["data"]["tokens"][0]["matchType"] == "loose"


def test_arrival_and_pronoun_keep_distinct_motions(client, db):
    cat = _cat(db)
    pronoun = _sign(db, cat, "tôi", key="toi")
    arrival = _sign(db, cat, "tới", key="toi-arrival")
    tokens = _post(client, "tôi tới").json()["data"]["tokens"]
    assert [t["signId"] for t in tokens] == [str(pronoun.id), str(arrival.id)]
    assert tokens[0]["motion"]["id"] != tokens[1]["motion"]["id"]
    assert _post(client, "toi").json()["data"]["tokens"][0]["status"] == "unknown_token"


def test_other_accented_words_do_not_borrow_different_tones(client, db):
    _sign(db, _cat(db), "má")
    assert _post(client, "mã").json()["data"]["tokens"][0]["status"] == "unknown_token"
