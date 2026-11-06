import uuid
from app.models.translation import TranslationProposal, ReviewedTranslation
from app.services.reviewed_translations import standard_from_reviewed_gloss
from app.services.translation_rules import normalize_key


def propose(db, owner, source='Tôi muốn đi thư viện vào ngày mai.', gloss='Ngày mai tôi thư viện đi muốn'):
    proposal = TranslationProposal(source_key=normalize_key(source), gloss_key=normalize_key(gloss),
        proposed_gloss=gloss, created_by_user_id=owner.id)
    db.add(proposal); db.commit()
    return proposal


def test_review_permission_confirmation_and_no_self_approval(client, db, make_user):
    user, h = make_user(); qa, qa_h = make_user('qa')
    proposal = propose(db, user); path = f'/api/v1/review/translation-proposals/{proposal.id}/review'
    assert client.get('/api/v1/review/translation-proposals', headers=h).status_code == 403
    assert client.post(path, headers=h, json={'decision': 'approved', 'confirmed': True}).status_code == 403
    assert client.post(path, headers=qa_h, json={'decision': 'approved'}).status_code == 422
    own = propose(db, qa, source='Tôi cần chờ bác sĩ.')
    assert client.post(f'/api/v1/review/translation-proposals/{own.id}/review', headers=qa_h,
        json={'decision': 'approved', 'confirmed': True}).status_code == 403
    assert db.get(ReviewedTranslation, proposal.source_key) is None


def test_only_approved_exact_sentence_used_then_revocable(client, db, make_user):
    owner, headers = make_user(); _, qa_h = make_user('qa')
    proposal = propose(db, owner); source = 'Tôi muốn đi thư viện vào ngày mai.'
    modes = lambda text: client.post('/api/v1/translations/text-modes', headers=headers, json={'text': text}).json()['data']
    assert modes(source)['textVsl'] is None
    response = client.post(f'/api/v1/review/translation-proposals/{proposal.id}/review', headers=qa_h,
        json={'decision': 'approved', 'confirmed': True, 'notes': 'Reviewed sentence'})
    assert response.status_code == 200, response.text
    assert modes(source)['textVsl'] == proposal.proposed_gloss
    assert modes('Tôi muốn đi thư viện vào tuần sau.')['textVsl'] is None
    result = client.post('/api/v1/translations/resolve', headers=headers,
        json={'text': source, 'clientRequestId': str(uuid.uuid4())}).json()['data']
    assert result['matchKind'] == 'human-reviewed' and not result['complete']
    client.post(f'/api/v1/review/translation-proposals/{proposal.id}/review', headers=qa_h,
        json={'decision': 'rejected', 'confirmed': True})
    assert modes(source)['textVsl'] is None


def test_ambiguous_inverse_is_disclosed_and_delete_removes_own_reference(client, db, make_user):
    owner, headers = make_user(); reviewer, qa_h = make_user('qa')
    for source in ['Tôi muốn tới thư viện.', 'Tôi muốn đến thư viện.']:
        proposal = propose(db, owner, source=source, gloss='Tôi thư viện đi muốn')
        result = client.post(f'/api/v1/review/translation-proposals/{proposal.id}/review', headers=qa_h,
            json={'decision': 'approved', 'confirmed': True})
        assert result.status_code == 200, result.text
    assert standard_from_reviewed_gloss(db, 'Tôi thư viện đi muốn') is None
    result = client.delete('/api/v1/translations/my-data', headers=headers)
    assert result.status_code == 200, result.text
    db.expire_all(); assert db.get(ReviewedTranslation, normalize_key('Tôi muốn tới thư viện.')) is None
