import unittest
from datetime import datetime, timedelta, timezone
from app.services.entitlements import build_entitlement_summary


class EntitlementSummaryTests(unittest.TestCase):
    now = datetime(2026, 10, 30, 12, tzinfo=timezone.utc)

    def test_points_do_not_activate_pro(self):
        summary = build_entitlement_summary(None, 1000, now=self.now)
        self.assertEqual(summary["planLabel"], "Free")
        self.assertEqual(summary["rewardPro"]["status"], "inactive")

    def test_active_reward_does_not_need_remaining_points(self):
        expiry = self.now + timedelta(days=1)
        summary = build_entitlement_summary(expiry, 0, now=self.now)
        self.assertEqual(summary["planLabel"], "Reward Pro")
        self.assertEqual(summary["accessLevel"], "pro")
        self.assertEqual(summary["rewardPro"]["expiresAt"], expiry)

    def test_expiry_boundary_returns_free(self):
        for expiry in (self.now, self.now - timedelta(seconds=1)):
            with self.subTest(expiry=expiry):
                summary = build_entitlement_summary(expiry, 10, now=self.now)
                self.assertEqual(summary["accessLevel"], "free")
                self.assertEqual(summary["rewardPro"]["status"], "expired")

    def test_utc_and_naive_compatibility(self):
        expiry = (self.now + timedelta(days=1)).replace(tzinfo=None)
        summary = build_entitlement_summary(expiry, 0, now=self.now)
        self.assertEqual(summary["rewardPro"]["status"], "active")
        self.assertEqual(summary["rewardPro"]["expiresAt"].tzinfo, timezone.utc)


    def test_rejects_invalid_balance(self):
        for points in (-1, True, 1.5):
            with self.subTest(points=points):
                with self.assertRaises(ValueError):
                    build_entitlement_summary(None, points, now=self.now)

    def test_paid_pro_is_inactive_when_user_never_paid(self):
        summary = build_entitlement_summary(None, 0, now=self.now)
        self.assertEqual(summary["paidPro"], {"status": "inactive", "expiresAt": None})
        self.assertTrue(summary["paidProSupported"])
        self.assertEqual(summary["accessLevel"], "free")

    def test_active_paid_pro_makes_user_pro(self):
        summary = build_entitlement_summary(
            None, 0, paid_pro_until=self.now + timedelta(days=5), now=self.now)
        self.assertEqual(summary["accessLevel"], "pro")
        self.assertEqual(summary["planLabel"], "Pro")
        self.assertEqual(summary["paidPro"]["status"], "active")


if __name__ == "__main__":
    unittest.main()
