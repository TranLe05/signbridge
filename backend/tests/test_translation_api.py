"""Run under existing backend pytest suite after applying the patch and migration."""
import uuid


def test_translate_history_correction_and_vote(client, make_user):
    user, headers = make_user()
    key = str(uuid.uuid4())
    payload = {'text': 'Tôi không có quyển sách.', 'clientRequestId': key}
    response = client.post('/api/v1/translations/resolve', json=payload, headers=headers)
    assert response.status_code == 201, response.text
    item = response.json()['data']
    assert item['gloss'] == 'Tôi quyển sách có không'
    assert item['matchKind'] == 'rule-table'
    assert not item['complete']  # test DB has no motion; absence is disclosed

    repeated = client.post('/api/v1/translations/resolve', json=payload, headers=headers)
    assert repeated.status_code == 200
    assert repeated.json()['data']['id'] == item['id']

    history = client.get('/api/v1/translations/history', headers=headers)
    assert history.status_code == 200
    assert history.json()['data']['total'] == 1

    correction = client.post(f"/api/v1/translations/history/{item['id']}/corrections",
                             json={'gloss': 'Tôi sách không có'}, headers=headers)
    assert correction.status_code == 200, correction.text
    pid = correction.json()['data']['id']
    vote = client.post(f'/api/v1/translations/proposals/{pid}/vote', headers=headers)
    assert vote.status_code == 200, vote.text
    assert vote.json()['data']['totalVotes'] == 1
    same_vote = client.post(f'/api/v1/translations/proposals/{pid}/vote', headers=headers)
    assert same_vote.json()['data']['totalVotes'] == 1

    _, other = make_user()
    assert client.get(f"/api/v1/translations/history/{item['id']}/proposals", headers=other).status_code == 404
    assert client.delete(f"/api/v1/translations/history/{item['id']}", headers=other).status_code == 404
    assert client.delete(f"/api/v1/translations/history/{item['id']}", headers=headers).status_code == 200


def test_unsupported_is_logged_without_inventing_motion(client, make_user):
    _, headers = make_user()
    result = client.post('/api/v1/translations/resolve', headers=headers,
                         json={'text': 'GPT dịch cả cuốn tiểu thuyết này', 'clientRequestId': str(uuid.uuid4())})
    assert result.status_code == 201
    body = result.json()['data']
    assert body['gloss'] is None and not body['complete']
    assert body['matchKind'] == 'unsupported'
    assert client.delete('/api/v1/translations/my-data', headers=headers).status_code == 200
    data = client.get('/api/v1/translations/history', headers=headers).json()['data']
    assert data['total'] == 0
