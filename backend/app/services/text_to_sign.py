import re
import unicodedata
from collections import defaultdict
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.catalog import MotionAsset, Sign, SignAlias

MAX_PHRASE_WORDS = 4
_PUNCT = re.compile(r"[^\w\s]|_", re.UNICODE)


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFC", text).casefold()
    return " ".join(_PUNCT.sub(" ", text).split())


def strip_accents(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text)
    base = "".join(c for c in decomposed if not unicodedata.combining(c))
    return base.replace("đ", "d")


@dataclass
class Index:
    by_word: dict = field(default_factory=dict)    
    by_key: dict = field(default_factory=dict)     
    aliases: dict = field(default_factory=dict)    
    loose: dict = field(default_factory=dict)      


@dataclass
class Match:
    kind: str          
    sign: object | None  

@dataclass
class Resolved:
    text: str
    status: str
    match_type: str | None = None
    sign: object | None = None
    motion: MotionAsset | None = None


def build_index(db: Session) -> Index:
    rows = db.execute(
        select(Sign.id, Sign.key, Sign.word, Sign.gloss, Sign.region).order_by(Sign.word, Sign.key)
    ).all()
    by_word, loose = defaultdict(list), defaultdict(list)
    by_key = {}
    for r in rows:
        by_key[r.key] = r
        n = normalize(r.word)
        if n:
            by_word[n].append(r)
            loose[strip_accents(n)].append(r)
    aliases = {a.alias: a.sign_key for a in db.scalars(select(SignAlias))}
    return Index(dict(by_word), by_key, aliases, dict(loose))


def _pick(rows, region):
    if region:
        for r in rows:
            if r.region == region:
                return r
    for r in rows:
        if r.region == "":
            return r
    return rows[0]


def _lookup(index: Index, phrase: str, region: str | None) -> Match | None:
    rows = index.by_word.get(phrase)
    if rows:
        return Match("exact", _pick(rows, region))
    key = index.aliases.get(phrase)
    if key is not None:
        return Match("alias", index.by_key.get(key))
    # An explicitly accented word is not an accentless query. In particular,
    # "tới" must never borrow "tôi" merely because both fold to "toi".
    if phrase != strip_accents(phrase):
        return None
    loose = index.loose.get(phrase)
    if loose and len({normalize(r.word) for r in loose}) == 1:  # "ma" khớp cả "má" lẫn "mã" -> bỏ
        return Match("loose", _pick(loose, region))
    return None


def _pick_motion(motions: list[MotionAsset], region: str | None) -> MotionAsset | None:
    from app.services.catalog_media import reviewed_motion_key
    motions = sorted(motions, key=reviewed_motion_key)
    if not motions:
        return None
    if region:
        for m in motions:
            if m.region == region:
                return m
    for m in motions:
        if m.region == "":
            return m
    return motions[0]


def resolve_text(db: Session, text: str, region: str | None = None) -> list[Resolved]:
    words = normalize(text).split()
    index = build_index(db)

    hits: list[tuple[str, Match | None]] = []
    i = 0
    while i < len(words):
        for n in range(min(MAX_PHRASE_WORDS, len(words) - i), 0, -1):  # cụm dài nhất trước
            phrase = " ".join(words[i:i + n])
            match = _lookup(index, phrase, region)
            if match is not None:
                hits.append((phrase, match))
                i += n
                break
        else:
            hits.append((words[i], None))
            i += 1

    sign_ids = {m.sign.id for _, m in hits if m is not None and m.sign is not None}
    motions: dict = defaultdict(list)
    if sign_ids:
        for mo in db.scalars(
            select(MotionAsset).where(MotionAsset.validation_status != 'revoked').where(MotionAsset.sign_id.in_(sign_ids)).order_by(MotionAsset.region)
        ):
            motions[mo.sign_id].append(mo)

    out: list[Resolved] = []
    for phrase, match in hits:
        if match is None:
            out.append(Resolved(phrase, "unknown_token"))
        elif match.sign is None:
            out.append(Resolved(phrase, "missing_sign", match.kind))
        else:
            motion = _pick_motion(motions.get(match.sign.id, []), region)
            status = "resolved" if motion else "missing_motion"
            out.append(Resolved(phrase, status, match.kind, match.sign, motion))
    return out
