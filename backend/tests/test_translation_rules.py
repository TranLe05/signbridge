from app.services.translation_rules import normalize_key, resolve_rule, rank_proposals


def test_dataset_exact_lookup_and_fail_closed():
    assert resolve_rule('Tôi không có quyển sách.').gloss == 'Tôi quyển sách có không'
    assert resolve_rule('  tôi không có quyển sách!  ').gloss == 'Tôi quyển sách có không'
    assert resolve_rule('Hôm nay AI đã dịch toàn bộ ngữ pháp VSL chưa?').gloss is None


def test_no_automatic_preference_if_tie_cannot_be_checked():
    rows = [{'id': 'p1', 'gloss': 'Tôi sách không có', 'votes': 2},
            {'id': 'p2', 'gloss': 'Tôi sách có không', 'votes': 2}]
    decision = rank_proposals(rows, 'Tôi sách có không')
    assert decision['leaderProposalId'] == 'p2'
    assert decision['rankingStatus'] == 'community_preferred_unreviewed'
    decision = rank_proposals(rows, None)
    assert decision['rankingStatus'] == 'needs_review'
    assert decision['leaderProposalId'] is None


def test_no_votes_means_no_winner():
    decision = rank_proposals([{'id': 'x', 'gloss': 'A', 'votes': 0}], 'A')
    assert decision['leaderProposalId'] is None
