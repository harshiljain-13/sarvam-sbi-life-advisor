"""Live happy-path polish: rupee formatting in briefs and notifications, mismatch test shared with the engine."""
from app.services import messages
from app.services.assist import money_text
from app.underwriting.engine import _differs


def test_brief_amounts_read_as_rupees():
    assert money_text("sum assured 30000000, term 24") == "sum assured ₹3,00,00,000, term 24"
    assert money_text("document shows 2499600, customer typed 2500000") == "document shows ₹24,99,600, customer typed ₹25,00,000"
    assert money_text("pincode 400050 Mumbai") == "pincode 400050 Mumbai"
    assert money_text("income 600000 and pincode 400050") == "income ₹6,00,000 and pincode 400050"


def test_round_income_and_name_case_are_not_differences():
    assert not _differs("annualIncome", "2500000", "2499600")
    assert _differs("annualIncome", "2500000", "1800000")
    assert not _differs("fullName", "Imran Sheikh", "IMRAN SHEIKH")


def test_notifications_use_rupee_sign_but_sms_says_rs():
    assert messages.fmt_amount(30_000_000) == "₹3 crore"
    assert messages.fmt_amount(49_690) == "₹49,690"
    assert "Rs 3 crore" in messages.sms_preview("Cover ₹3 crore approved.", "SBIL-1")
