"""Fail-closed Text -> VSL gloss resolver using user-supplied sample pairs.

Owner QT1..QT5 take priority for supported simple clauses; samples are fallback.
The dataset is a working draft, awaiting Deaf/VSL SME validation. GPT is not
used; it may be proposed later but cannot override validated rules.
"""
import json
import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from app.services.vsl_table_rules import TABLE_VERSION, apply_table_rules

DATASET_VERSION = 'dataset-2026-11-01'
VERSION = TABLE_VERSION + '-context-v2-school-v1'
DATASET_PATH = Path(__file__).resolve().parents[1] / 'resources' / 'text_simplifier.v1.json'


def normalize_key(value: str) -> str:
    value = unicodedata.normalize('NFC', value).casefold()
    value = re.sub(r'\s+', ' ', value).strip()
    return re.sub(r'[!?.,;:。]+$', '', value).strip()


def word_distance(a: str, b: str) -> int:
    """Token edit-distance used only to sort tied *unreviewed* proposals."""
    aa, bb = normalize_key(a).split(), normalize_key(b).split()
    row = list(range(len(bb) + 1))
    for i, token in enumerate(aa, 1):
        new = [i]
        for j, other in enumerate(bb, 1):
            new.append(min(new[-1] + 1, row[j] + 1, row[j - 1] + (token != other)))
        row = new
    return row[-1]


@dataclass(frozen=True)
class RuleDecision:
    source_text: str
    gloss: str | None
    match_kind: str
    rule_version: str = VERSION


@lru_cache(maxsize=1)
def _pairs() -> dict[str, str | None]:
    data = json.loads(DATASET_PATH.read_text(encoding='utf-8'))
    if data.get('version') != DATASET_VERSION:
        raise RuntimeError('Translation dataset version mismatch')
    out: dict[str, str | None] = {}
    for row in data['entries']:
        k = normalize_key(row['vi'])
        gloss = row['vsl'].strip()
        if not k or not gloss:
            continue
        if k in out and out[k] is not None and normalize_key(out[k]) != normalize_key(gloss):
            out[k] = None  # conflicting source: require manual adjudication
        elif k not in out:
            out[k] = gloss
    return out


# Tiểu từ cuối câu có thể bỏ khi câu nền vẫn khớp một cặp mẫu đã biết,
# hoặc khớp một cấu trúc *thử nghiệm* có giới hạn bên dưới.
# KHÔNG đưa "với" vào danh sách bỏ: trong "đi với bạn" nó nối người đồng hành.
# "nhỉ", "hả", "à" cũng không được bỏ máy móc do có thể làm đổi loại câu.
_TRAILING_POLITENESS = frozenset({'nhé', 'nha', 'nhá', 'ạ'})

# Cấu trúc minh họa hẹp, chưa được thẩm định VSL. Chỉ diễn đạt
# "A đi với B" khi hai thành tố đã biết, không mở rộng sang mẫu tự do.
# Gloss được dùng để *tra cứu* ký hiệu có thật, không phải xác nhận
# đây là bản dịch chính thức hoặc đảm bảo có đủ motion.
_PEOPLE = frozenset({'tôi', 'bạn', 'ba', 'mẹ', 'ông', 'bà', 'anh ấy', 'cô ấy', 'chúng tôi'})
_ACCOMPANIMENT = re.compile(r'^(?P<subject>.+?) đi (?:với|cùng) (?P<partner>.+)$')


def _candidate_keys(source: str) -> list[str]:
    key = normalize_key(source)
    keys = [key]
    # Dấu hỏi biểu thị nghi vấn; không xóa tiểu từ để tránh hiểu sai ý.
    if source.strip().endswith(('?', '？')):
        return keys
    words = key.split()
    # Tối đa hai tiểu từ liên tiếp. Không lược bỏ giới từ ở giữa câu.
    for _ in range(2):
        if len(words) < 2 or words[-1] not in _TRAILING_POLITENESS:
            break
        words = words[:-1]
        variant = ' '.join(words)
        if variant not in keys:
            keys.append(variant)
    return keys


def _pattern_gloss(key: str) -> str | None:
    m = _ACCOMPANIMENT.fullmatch(key)
    if m is None:
        return None
    subj, partner = m.group('subject'), m.group('partner')
    if subj not in _PEOPLE or partner not in _PEOPLE:
        return None
    # Chỉ hỗ trợ câu kể khẳng định; negation/question vẫn unsupported.
    # Giữ nguyên người đồng hành B, bỏ dấu nối "với" trong cú pháp ký hiệu.
    return f'{subj[0].upper()}{subj[1:]} {partner} đi'


def resolve_rule(source: str) -> RuleDecision:
    # The product's requested shorthand: standalone "trường", or a school
    # destination. Never replace substrings in "thị trường", "chiến trường",
    # "hiệu trưởng", a person's name, or an already complete "trường học".
    expanded = re.sub(r'(?i)^(trường)([.!?]*)$', r'trường học\2', source.strip())
    expanded = re.sub(r'(?i)\b(đi|đến|tới|về|ở) trường(?=\s*(?:[.!?]|$))', r'\1 trường học', expanded)
    if expanded != source.strip() and normalize_key(expanded) == 'trường học':
        return RuleDecision(source, 'Trường học', 'lexical-context')
    candidates = _candidate_keys(expanded)
    pairs = _pairs()
    # The owner's QT table is authoritative for bounded simple clauses.
    # Polite variants retain the same gloss; older sample mappings are fallback.
    for candidate in candidates:
        # Preserve source casing for names/foreign words (candidate keys are lowercased).
        original = re.sub(r'\s+', ' ', unicodedata.normalize('NFC', expanded)).strip()
        if candidate != candidates[0]:
            original = re.sub(r'[!?.,;:。]+$', '', original).strip()
            original = ' '.join(original.split()[:len(candidate.split())])
        gloss = apply_table_rules(original)
        if gloss is not None:
            return RuleDecision(source_text=source, gloss=gloss, match_kind='rule-table')
    # Exact dataset mappings still cover clauses outside the bounded parser.
    for index, candidate in enumerate(candidates):
        if candidate in pairs:
            gloss = pairs[candidate]
            return RuleDecision(source_text=source, gloss=gloss,
                                match_kind=('dataset' if index == 0 else 'dataset-particle') if gloss else 'unsupported')
    # Cấu trúc hẹp này chỉ là ĐỀ XUẤT THỬ NGHIỆM. Dữ liệu cần SME review.
    for candidate in candidates:
        gloss = _pattern_gloss(candidate)
        if gloss is not None:
            return RuleDecision(source_text=source, gloss=gloss, match_kind='draft-pattern')
    return RuleDecision(source_text=source, gloss=None, match_kind='unsupported')


def rank_proposals(proposals: list[dict], official_gloss: str | None) -> dict:
    """Voting ranks community suggestions; does not approve/serve them as authoritative.

    A dataset baseline is returned independently by resolve_rule; SME status is a separate gate.
    Tie-breaking uses word distance to the official answer, never string
    similarity as proof of semantic correctness. If still tied, needs SME.
    """
    total = sum(int(p.get('votes', 0)) for p in proposals)
    scores = []
    for p in proposals:
        votes = int(p.get('votes', 0))
        scores.append({**p, 'ratio': (votes / total if total else 0.0),
                       'distanceToRule': word_distance(p['gloss'], official_gloss) if official_gloss else None})
    scores.sort(key=lambda p: (-p['votes'], p['distanceToRule'] if p['distanceToRule'] is not None else 10**9, p['id']))
    if not scores or not total:
        status = 'no_votes'
        leader = None
    else:
        tied = [p for p in scores if p['votes'] == scores[0]['votes']]
        if len(tied) == 1:
            status, leader = 'community_preferred_unreviewed', scores[0]['id']
        elif official_gloss is None:
            status, leader = 'needs_review', None
        else:
            best = min(p['distanceToRule'] for p in tied)
            closest = [p for p in tied if p['distanceToRule'] == best]
            status, leader = ('community_preferred_unreviewed', closest[0]['id']) if len(closest) == 1 else ('needs_review', None)
    return {'proposals': scores, 'leaderProposalId': leader, 'rankingStatus': status,
            'ruleReferenceAvailable': official_gloss is not None, 'totalVotes': total}


def standard_from_gloss(text: str) -> str | None:
    """Only invert a unique sample pair. Word order cannot be guessed safely."""
    matches = {normalize_key(source): source for source, gloss in _pairs().items()
               if gloss and normalize_key(gloss) == normalize_key(text)}
    return next(iter(matches.values())) if len(matches) == 1 else None
