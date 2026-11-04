import json
from pathlib import Path
import unicodedata
import uuid

import pytest

from app.services.translation_rules import resolve_rule
from app.services.vsl_table_rules import apply_table_rules, TABLE_VERSION

CASES = json.loads((Path(__file__).resolve().parents[2] / 'shared' / 'translation-rule-cases.json').read_text(encoding='utf-8'))


@pytest.mark.parametrize('case', CASES, ids=[x['source'] for x in CASES])
def test_shared_fe_be_table_contract(case):
    assert apply_table_rules(case['source']) == case['gloss']


@pytest.mark.parametrize('case', [x for x in CASES if x['gloss'] is not None], ids=[x['source'] for x in CASES if x['gloss'] is not None])
def test_api_result_matches_persisted_history_and_replay(client, make_user, case):
    _, headers = make_user()
    payload = {'text': case['source'], 'clientRequestId': str(uuid.uuid4())}
    response = client.post('/api/v1/translations/resolve', json=payload, headers=headers)
    assert response.status_code == 201, response.text
    result = response.json()['data']
    assert result['gloss'] == case['gloss']
    assert result['matchKind'] == 'rule-table'
    assert TABLE_VERSION in result['ruleVersion']
    history = client.get('/api/v1/translations/history', headers=headers).json()['data']['items']
    assert history[0] == result
    replay = client.post('/api/v1/translations/resolve', json=payload, headers=headers)
    assert replay.status_code == 200
    assert replay.json()['data'] == result
    # Text conversion must never invent motions for names, numbers or foreign words.
    assert not result['complete']


def test_nfc_whitespace_and_names_preserved():
    source = unicodedata.normalize('NFD', '  Bác sĩ Cường   học React  ')
    assert resolve_rule(source).gloss == 'Bác sĩ Cường React học'
    assert resolve_rule('Cường không ăn táo nhé').gloss == 'Cường táo ăn không'


def test_politeness_does_not_change_question_or_hide_negation():
    assert resolve_rule('Cường không ăn táo nhỉ?').gloss is None
    assert apply_table_rules('Cường không không ăn táo') is None


def test_conflicting_old_sample_cannot_override_table():
    assert resolve_rule('Tôi không có quyển sách.').gloss == 'Tôi quyển sách có không'


def test_old_history_replay_is_not_rewritten_but_new_request_uses_table(client, make_user, db):
    from app.models.translation import TranslationHistory
    user, headers = make_user()
    key = uuid.uuid4()
    old = TranslationHistory(user_id=user.id, client_request_id=key,
                             source_text='Cường không ăn táo', source_key='cường không ăn táo',
                             gloss=None, match_kind='unsupported', rule_version='dataset-old',
                             complete=0, missing_tokens=[])
    db.add(old)
    db.commit()
    payload = {'text': old.source_text, 'clientRequestId': str(key)}
    replay = client.post('/api/v1/translations/resolve', json=payload, headers=headers)
    assert replay.status_code == 200
    assert replay.json()['data']['gloss'] is None
    assert replay.json()['data']['ruleVersion'] == 'dataset-old'
    fresh = client.post('/api/v1/translations/resolve', json={**payload, 'clientRequestId': str(uuid.uuid4())}, headers=headers)
    assert fresh.status_code == 201
    assert fresh.json()['data']['gloss'] == 'Cường táo ăn không'
    db.refresh(old)
    assert old.gloss is None and old.rule_version == 'dataset-old'
