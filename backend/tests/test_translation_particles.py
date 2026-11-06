"""Regression tests for context-aware Vietnamese particles and accompaniment.

The accompaniment pattern is a working draft, not an independently validated
Vietnamese Sign Language grammar rule.
"""
import uuid

from app.services.translation_rules import resolve_rule


def test_known_sentence_ignores_safe_final_particle_without_losing_meaning():
    base = resolve_rule('Tôi không có quyển sách.')
    variant = resolve_rule('Tôi không có quyển sách nhé.')
    assert base.gloss == variant.gloss == 'Tôi quyển sách có không'
    assert variant.match_kind == 'rule-table'


def test_preposition_v_supported_only_in_narrow_context():
    result = resolve_rule('tôi đi với bạn')
    assert result.gloss == 'Tôi bạn đi'
    assert result.match_kind == 'draft-pattern'
    polite = resolve_rule('Tôi đi với bạn nhé')
    assert polite.gloss == result.gloss
    assert polite.match_kind == 'draft-pattern'


def test_original_exact_with_keeps_its_verified_dataset_order():
    assert resolve_rule('Bạn đi chợ với ai?').gloss == 'Bạn chợ đi ai biểu cảm'
    result = resolve_rule('Tôi sống chung với ba mẹ nhé')
    assert result.gloss == 'Tôi ba mẹ sống chung'
    assert result.match_kind == 'dataset-particle'


def test_no_aggressive_word_deletion_or_negation_guessing():
    for sentence in (
        'Tôi không đi với bạn',
        'Tôi đi với bạn không?',
        'Tôi đi với bạn nhỉ?',
        'Tôi đi với',
        'Cô ấy sống chung với ba mẹ',
        'Đi với bạn rồi đấy',
    ):
        assert resolve_rule(sentence).gloss is None, sentence


def test_draft_pattern_uses_versioned_rule():
    result = resolve_rule('Tôi đi với bạn')
    assert 'context-v2' in result.rule_version


def test_api_records_draft_pattern_in_history(client, make_user):
    _, headers = make_user()
    response = client.post('/api/v1/translations/resolve', headers=headers,
                           json={'text': 'Tôi đi với bạn nhé', 'clientRequestId': str(uuid.uuid4())})
    assert response.status_code == 201, response.text
    data = response.json()['data']
    assert data['sourceText'] == 'Tôi đi với bạn nhé'
    assert data['gloss'] == 'Tôi bạn đi'
    assert data['matchKind'] == 'draft-pattern'
    assert not data['complete']  # isolated test DB has no motion
    assert 'context-v2' in data['ruleVersion']


def test_unreviewed_pattern_does_not_break_vote_tie(client, make_user):
    _, one = make_user()
    _, two = make_user()
    history_ids = []
    for headers in (one, two):
        result = client.post('/api/v1/translations/resolve', headers=headers,
                             json={'text': 'Tôi đi với bạn', 'clientRequestId': str(uuid.uuid4())})
        assert result.status_code == 201
        history_ids.append(result.json()['data']['id'])
    proposed = []
    for headers, history_id, gloss in zip((one, two), history_ids,
                                          ('Tôi bạn đi', 'Bạn tôi đi')):
        response = client.post(f'/api/v1/translations/history/{history_id}/corrections',
                               headers=headers, json={'gloss': gloss})
        assert response.status_code == 200
        proposed.append(response.json()['data']['id'])
    for headers, proposal_id in zip((one, two), proposed):
        response = client.post(f'/api/v1/translations/proposals/{proposal_id}/vote', headers=headers)
        assert response.status_code == 200
    ranking = response.json()['data']
    assert ranking['rankingStatus'] == 'needs_review'
    assert ranking['leaderProposalId'] is None
    assert ranking['ruleReferenceAvailable'] is False
