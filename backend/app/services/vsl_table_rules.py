"""Owner-supplied QT1–QT5, restricted to a single simple clause.

Names and foreign words remain intact. Media/fingerspelling availability is
resolved separately; a successful gloss does not imply a complete animation.
"""
import re
import unicodedata

TABLE_VERSION = 'qt1-qt5-2026-11-06-v2'
VERBS = sorted([
    'yêu cầu', 'cung cấp', 'báo cáo', 'đăng ký', 'kiểm tra', 'xác nhận',
    'thanh toán', 'tiếp nhận', 'giải quyết', 'hướng dẫn', 'chuẩn bị',
    'chăm sóc', 'điều trị', 'khám', 'uống', 'ăn', 'học', 'đọc', 'viết',
    'mua', 'bán', 'thích', 'ghét', 'yêu', 'nhớ', 'biết', 'hiểu', 'gặp',
    'giúp', 'làm', 'xem', 'nghe', 'nói', 'hỏi', 'trả lời', 'nộp', 'nhận',
    'gửi', 'lấy', 'mang', 'mở', 'đóng', 'đo', 'tiêm', 'đau', 'cần',
    'muốn', 'có', 'đi tới', 'đi đến', 'đi', 'đến', 'tới', 'về', 'ở',
], key=len, reverse=True)
_NUMBER = r'(?:một|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười|mươi|trăm|nghìn|ngàn|triệu|tỷ|linh|lẻ)'
_QUANTITY = re.compile(rf'^(\d+(?:[.,]\d+)?|{_NUMBER}(?:\s+{_NUMBER})*)\s+(.+)$', re.I)
_ASK = r'đúng không|phải không|hay không|bao nhiêu|khi nào|ở đâu|tại sao|vì sao|như thế nào|thế nào|ai|gì|nào|đâu|mấy'
_NEGATIVE = r'không|chưa|chẳng|chả'


def _quantity(phrase: str) -> str:
    m = _QUANTITY.fullmatch(phrase)
    if not m or re.fullmatch(r'nay|ngoái|trước|sau|tuần|tháng', m[2], re.I):
        return phrase
    return f'{m[2]} {m[1].lower()}'


def apply_table_rules(source: str) -> str | None:
    original = re.sub(r'\s+', ' ', unicodedata.normalize('NFC', source)).strip()
    if not original or len(original) > 200:
        return None
    punctuation = '?' if original.endswith('?') else ''
    text = re.sub(r'[.!?。]+$', '', original).strip()
    if re.search(r'(?:^|\s)(nhé|nha|nhá|ạ|nhỉ|hả|à)$', text, re.I):
        return None
    if re.search(r'[,;:!?。]|\s(?:nhưng|nếu|thì|bởi vì|và|hoặc|rồi)\s', text, re.I):
        return None
    if re.search(r'(?:^|\s)(với|cùng)(?:\s|$)', text, re.I):
        return None
    ask = ''
    ending = re.search(rf'(?:^|\s)({_ASK})$', text, re.I)
    if ending:
        ask, text = ending[1], text[:ending.start()].strip()
    front = re.match(r'^ai\s+', text, re.I)
    if front:
        if ask:
            return None
        ask, text = text[:2], text[front.end():]
    elif re.match(r'^(bao nhiêu|khi nào|ở đâu|tại sao|vì sao|thế nào|như thế nào)\s', text, re.I):
        return None
    found = None
    for index in range(len(text)):
        if index and text[index - 1] != ' ':
            continue
        for verb in VERBS:
            end = index + len(verb)
            if text[index:end].lower() == verb and (end == len(text) or text[end:end+1] == ' '):
                found = text[:index].strip(), text[index:end], text[end:].strip()
                break
        if found:
            break
    if found is None:
        if ask:
            return None
        gloss = _quantity(text)
        return gloss[:1].upper() + gloss[1:] if gloss != text else None
    subject, verb, obj = found
    # In "đi tới/đến + destination", the direction belongs to the motion
    # predicate. Preserve standalone "tới" (arrival) and negation/questions.
    if verb.lower() in ('đi tới', 'đi đến'):
        if not (obj or ask):
            return None
        verb = 'đi'
    # Predicate words inside known compound nouns are not another clause.
    object_predicates = re.sub(r'(?i)\b(trường học|học sinh|sinh viên|bài học|sách học|phòng khám|nhà ở)\b', 'DANH_TU', obj)
    if any(re.search(rf'(?:^| ){re.escape(v)}(?: |$)', object_predicates, re.I) for v in VERBS):
        return None
    negative = ''
    neg = re.search(rf'(?:^|\s)({_NEGATIVE})$', subject, re.I)
    if neg:
        negative, subject = neg[1], subject[:neg.start()].strip()
    if re.search(r'(?:^|\s)(đang|đã|sẽ)(?:\s|$)', subject, re.I) or re.search(rf'(?:^|\s)({_NEGATIVE})(?:\s|$)', subject + ' ' + obj, re.I):
        return None
    if re.fullmatch(r'ai|gì|nào|đâu|mấy|bao nhiêu|khi nào|ở đâu|tại sao|vì sao|thế nào|như thế nào', subject, re.I):
        if ask:
            return None
        ask, subject = subject, ''
    count_question = re.match(r'^(mấy|bao nhiêu)\s+(.+)$', obj, re.I)
    if count_question:
        if ask:
            return None
        ask, obj = count_question[1], count_question[2]
    obj = _quantity(obj)
    if not (obj or negative or ask):
        return None
    gloss = ' '.join(p for p in (subject, obj, verb.lower(), negative.lower(), ask.lower()) if p)
    return gloss[:1].upper() + gloss[1:] + ('?' if ask or punctuation else '')
