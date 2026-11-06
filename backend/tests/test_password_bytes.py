import bcrypt
from app.core.security import hash_password, verify_password


def test_long_utf8_password_suffix_is_not_discarded():
    password = 'đ' * 60 + 'one'
    hashed = hash_password(password)
    assert verify_password(password, hashed)
    assert not verify_password('đ' * 60 + 'two', hashed)
    assert hashed.startswith('bcrypt-sha256-v1$') and len(hashed) < 255


def test_legacy_bcrypt_remains_readable_but_new_hashes_are_versioned():
    legacy = bcrypt.hashpw(b'legacy password', bcrypt.gensalt(rounds=4)).decode()
    assert verify_password('legacy password', legacy)
    assert not verify_password('wrong', legacy)
    assert not verify_password('anything', 'invalid hash')
