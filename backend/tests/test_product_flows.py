import uuid

import pytest
from sqlalchemy import select, func

from app.core.config import settings
from app.models.payment import PaymentTransaction
from app.models.translation import TranslationHistory
from app.models.user import User
from app.services.translation_rules import resolve_rule
from tests.test_learning import make_catalog


@pytest.mark.parametrize('source, expected', [
    ('trường', 'Trường học'), ('Trường!', 'Trường học'),
    ('Tôi đi trường', 'Tôi trường học đi'),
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
    assert client.get('/api/v1/learning/deck?category=absent', headers=headers).status_code == 404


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


def test_register_business_yearly_persists_preferences_without_granting_pro(client, db):
    payload = {'email': 'business@example.com', 'password': 'Signbridge123',
               'accountType': 'business', 'billingCycle': 'yearly', 'organizationName': '  SignBridge Demo  '}
    response = client.post('/api/v1/auth/register', json=payload)
    assert response.status_code == 201, response.text
    data = response.json()['data']['user']
    assert data['accountType'] == 'business' and data['billingCycle'] == 'yearly'
    assert data['organizationName'] == 'SignBridge Demo'
    assert data['paidPlanId'] is None and not data['isPro']
    user = db.scalar(select(User).where(User.email == payload['email']))
    assert user.account_type == 'business' and user.paid_pro_until is None


@pytest.mark.parametrize('extra', [
    {'accountType': 'enterprise-root'}, {'billingCycle': 'forever'},
    {'accountType': 'business'}, {'accountType': 'business', 'organizationName': '   '},
])
def test_registration_rejects_invalid_plan_preferences(client, extra):
    response = client.post('/api/v1/auth/register', json={'email': f'{uuid.uuid4().hex}@example.com',
                           'password': 'Signbridge123', **extra})
    assert response.status_code == 422


def test_plan_catalog_lists_four_offers_and_sales_are_closed_by_default(client, make_user):
    _, headers = make_user()
    plans = client.get('/api/v1/payment/plans').json()['data']
    assert {p['id'] for p in plans} == {f'{kind}_{cycle}' for kind in ('personal', 'business') for cycle in ('monthly', 'yearly')}
    assert all(p['amount'] is None and not p['available'] for p in plans)
    response = client.post('/api/v1/payment/create', json={'planId': 'personal_monthly'}, headers=headers)
    assert response.status_code == 409


def test_verified_payment_only_grants_once_and_checks_exact_amount(client, db, make_user, monkeypatch):
    monkeypatch.setattr(settings, 'SUBSCRIPTION_SALES_ENABLED', True)
    monkeypatch.setattr(settings, 'PERSONAL_YEARLY_PRICE', 123456)
    monkeypatch.setattr(settings, 'VNPAY_TMN_CODE', 'TEST')
    monkeypatch.setattr(settings, 'VNPAY_HASH_SECRET', 'test-key')
    monkeypatch.setattr('app.api.v1.payment.get_vnpay_url', lambda *args: 'https://sandbox.vnpayment.vn/mock')
    monkeypatch.setattr('app.api.v1.payment.verify_vnpay_ipn', lambda params: params.get('vnp_SecureHash') == 'verified')
    user, headers = make_user()
    _, other = make_user()
    response = client.post('/api/v1/payment/create', json={'planId': 'personal_yearly'}, headers=headers)
    assert response.status_code == 200, response.text
    order = response.json()['data']['orderId']
    txn = db.scalar(select(PaymentTransaction).where(PaymentTransaction.order_id == order))
    assert txn.amount == 123456 and txn.grant_days == 365
    assert client.get(f'/api/v1/payment/status/{order}', headers=other).status_code == 404
    params = {'vnp_TxnRef': order, 'vnp_Amount': '12345699', 'vnp_ResponseCode': '00',
              'vnp_TransactionStatus': '00', 'vnp_SecureHash': 'verified'}
    # Integer truncation used to accept wrong cents; exact gateway amount required.
    assert client.get('/api/v1/payment/ipn', params=params).json()['RspCode'] == '04'
    db.refresh(user)
    assert user.paid_pro_until is None
    params['vnp_Amount'] = '12345600'
    assert client.get('/api/v1/payment/ipn', params={**params, 'vnp_SecureHash': 'bad'}).json()['RspCode'] == '97'
    assert client.get('/api/v1/payment/ipn', params=params).json()['RspCode'] == '00'
    db.refresh(user)
    until = user.paid_pro_until
    assert until is not None and user.paid_plan_id == 'personal_yearly'
    assert client.get('/api/v1/payment/ipn', params=params).json()['RspCode'] == '02'
    db.refresh(user)
    assert user.paid_pro_until == until


def test_profile_preferences_cannot_edit_paid_entitlements(client, make_user):
    _, headers = make_user()
    assert client.patch('/api/v1/me', headers=headers, json={'paidPlanId': 'business_yearly'}).status_code == 422
    assert client.patch('/api/v1/me', headers=headers, json={'accountType': None}).status_code == 422
