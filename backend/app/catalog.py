"""Product facts the backend needs (entry ages, kinds). Mirrors apps/chatbot/src/lib/products.ts."""

PRODUCTS: dict[str, dict] = {
    "smart-shield-plus": {"name": "SBI Life Smart Shield Plus", "kind": "term", "min_age": 18, "max_age": 65},
    "eshield-insta": {"name": "SBI Life eShield Insta", "kind": "term-rop", "min_age": 18, "max_age": 50},
    "smart-platina-plus": {"name": "SBI Life Smart Platina Plus", "kind": "savings", "min_age": 18, "max_age": 60},
    "ewealth-plus": {"name": "SBI Life eWealth Plus", "kind": "ulip", "min_age": 18, "max_age": 50},
    "smart-platina-young-achiever": {
        "name": "SBI Life Smart Platina Young Achiever", "kind": "child", "min_age": 21, "max_age": 50,
    },
    "smart-scholar-plus": {"name": "SBI Life Smart Scholar Plus", "kind": "child-ulip", "min_age": 21, "max_age": 50},
    "smart-annuity-plus": {"name": "SBI Life Smart Annuity Plus", "kind": "annuity", "min_age": 30, "max_age": 80},
    "retire-smart-plus": {"name": "SBI Life Retire Smart Plus", "kind": "pension", "min_age": 20, "max_age": 60},
}


# Optional riders each plan's SBI documents list (same list as ALLOWED_RIDERS in apps/chatbot/src/lib/products.ts).
ALLOWED_RIDERS: dict[str, list[str]] = {
    "smart-shield-plus": ["adb"],          # Accident Benefit Rider only
    "smart-platina-plus": ["adb", "wop"],
    "ewealth-plus": ["adb", "wop"],        # the "-Linked" versions
}


def allowed_riders(pid: str, riders: list[str] | None) -> list[str]:
    ok = ALLOWED_RIDERS.get(pid, [])
    return [r for r in (riders or []) if r in ok]


def product(pid: str) -> dict:
    return PRODUCTS.get(pid, {"name": pid, "kind": "term", "min_age": 18, "max_age": 65})
