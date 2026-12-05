import numpy as np

from signtext.train import fill_hands, vec


def test_fill_hands_interpolates_missing_hand_and_holds_edges():
    a = np.zeros((5, 225), np.float32)
    a[:, :99] = 1.0  # pose luôn có
    a[1, 99:162], a[3, 99:162] = 2.0, 4.0  # tay trái chỉ có ở frame 1 và 3
    a[:, 162:] = 7.0  # tay phải đủ -> giữ nguyên
    f = fill_hands(a)
    assert np.allclose(f[:, 99], [2, 2, 3, 4, 4])
    assert np.allclose(f[:, 162:], 7.0) and np.allclose(f[:, :99], 1.0)
    assert np.allclose(fill_hands(np.ones((3, 225)))[:, 99:], 1.0)  # không thiếu gì -> không đổi


def test_vec_pp1_keeps_old_behaviour():
    a = np.zeros((4, 225), np.float32)
    a[0, 99:162] = 1.0
    assert not np.allclose(vec(a, "pp1"), vec(a, "pp2"))
    assert np.allclose(vec(a, "pp1").reshape(-1, 225)[-1, 99:162], 0.0)
