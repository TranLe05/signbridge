import uuid

import pytest
from sqlalchemy import select, func

from app.models.translation import TranslationHistory
from app.services.translation_rules import resolve_rule
from tests.test_learning import make_catalog


@pytest.mark.parametrize('source, expected', [
    ('trường', 'Trường học'), ('Trường!', 'Trường học'),
    ('Tôi đi trường', 'Tôi trường học đi'),
    ('Tôi đi tới trường', 'Tôi trường học đi'),
    ('Tôi đi đến trường học', 'Tôi trường học đi'),
    ('Tôi không đi tới trường', 'Tôi trường học đi không'),
    ('Bạn đi tới đâu?', 'Bạn đi đâu?'),
    ('Tôi tới trường', 'Tôi trường học tới'),
    ('Tôi đến trường học', 'Tôi trường học đến'),
    ('Tôi không đi trường', 'Tôi trường học đi không'),
    ('Bạn đi trường học đúng không?', 'Bạn trường học đi đúng không?'),
    ('Tôi gặp học sinh', 'Tôi học sinh gặp'),
    ('Tôi đến phòng khám', 'Tôi phòng khám đến'),
])
def test_school_context_and_compound_nouns(source, expected):
    assert resolve_rule(source).gloss == expected


@pytest.mark.parametrize('source', ['thị trường', 'chiến trường', 'hiệu trưởng', 'Trường là tên tôi'])
def test_school_shorthand_never_replaces_unrelated_meanings(source):
    decision = resolve_rule(source)
    assert decision.match_kind != 'lexical-context'
    assert not decision.gloss or 'trường học' not in decision.gloss.lower()


def test_recognition_text_modes_are_stateless_and_authenticated(client, db, make_user):
    payload = {'text': 'Cường không ăn táo', 'inputMode': 'standard'}
    assert client.post('/api/v1/translations/text-modes', json=payload).status_code == 401
    _, headers = make_user()
    response = client.post('/api/v1/translations/text-modes', json=payload, headers=headers)
    assert response.json()['data'] == {'textStandard': payload['text'], 'textVsl': 'Cường táo ăn không'}
    assert db.scalar(select(func.count()).select_from(TranslationHistory)) == 0
    assert client.post('/api/v1/translations/text-modes', json={**payload, 'text': '   '}, headers=headers).status_code == 422


def test_topic_counts_match_playable_deck_and_filter_before_limit(client, db, make_user):
    one = make_catalog(db, 3)
    two = make_catalog(db, 2)
    no_media = make_catalog(db, 2, with_motion=False)
    _, headers = make_user()
    topics = client.get('/api/v1/learning/topics', headers=headers).json()['data']
    by_slug = {row['slug']: row['totalCards'] for row in topics}
    assert by_slug[one[0].category.slug] == 3
    assert by_slug[two[0].category.slug] == 2
    assert by_slug[no_media[0].category.slug] == 0
    deck = client.get('/api/v1/learning/deck', params={'category': two[0].category.slug, 'limit': 50}, headers=headers).json()['data']
    assert {row['signId'] for row in deck} == {str(s.id) for s in two}
    assert client.get('/api/v1/learning/deck?category=absent', headers=headers).status_code == 403


def test_sentence_lessons_are_grouped_paginated_and_use_current_rules(client, make_user):
    _, headers = make_user()
    topics = client.get('/api/v1/learning/sentence-topics', headers=headers).json()['data']
    topic = next(row for row in topics if row['total'] > 10)
    params = {'domain': topic['domain'], 'topic': topic['topic']}
    first = client.get('/api/v1/learning/sentences', params=params, headers=headers).json()['data']
    second = client.get('/api/v1/learning/sentences', params={**params, 'page': 2}, headers=headers).json()['data']
    assert first['total'] == topic['total'] and len(first['items']) == 10
    assert first['items'][0]['text'] != second['items'][0]['text']
    assert all(row['gloss'] == resolve_rule(row['text']).gloss for row in first['items'])
    assert client.get('/api/v1/learning/sentences', params={**params, 'domain': 'absent'}, headers=headers).status_code == 404



def test_topic_overview_preserves_upstream_free_pro_access(client, db, make_user, monkeypatch):
    from app.core.config import settings
    from app.core.security import now_utc
    from datetime import timedelta
    free = make_catalog(db, 2)
    paid = make_catalog(db, 2)
    monkeypatch.setattr(settings, 'FREE_LEARNING_CATEGORIES', free[0].category.slug)
    user, headers = make_user()
    response = client.get('/api/v1/learning/topics', headers=headers)
    topics = {row['slug']: row for row in response.json()['data']}
    assert topics[free[0].category.slug]['canPractice'] is True
    assert topics[paid[0].category.slug]['canPractice'] is False
    assert topics[paid[0].category.slug]['totalCards'] == 0
    assert client.get('/api/v1/learning/deck', params={'category': paid[0].category.slug}, headers=headers).status_code == 403
    user.paid_pro_until = now_utc() + timedelta(days=2)
    db.commit()
    topics = {row['slug']: row for row in client.get('/api/v1/learning/topics', headers=headers).json()['data']}
    assert topics[paid[0].category.slug]['canPractice'] is True
    assert topics[paid[0].category.slug]['totalCards'] == 2
