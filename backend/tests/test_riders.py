"""Only the riders a plan's SBI documents list are stored (13 December 2026)."""
from app.catalog import allowed_riders


def test_allowed_riders_per_plan():
    assert allowed_riders("smart-shield-plus", ["wop", "adb"]) == ["adb"]
    assert allowed_riders("smart-platina-plus", ["wop", "adb"]) == ["wop", "adb"]
    assert allowed_riders("eshield-insta", ["wop", "adb"]) == []
    assert allowed_riders("smart-shield-plus", None) == []
