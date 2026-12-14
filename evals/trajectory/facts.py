"""Product-fact checks: a reply must not contradict what the KB says about a product.

Catches errors like "eShield Insta is market-linked", "eWealth Plus has guaranteed returns", "a 3-year lock-in" on a
ULIP, or a maturity payout on a pure term plan. Facts and their KB quotes live in product_facts.yaml.

A claim is tied to a product only when its sentence names exactly one catalogue product; comparison sentences
("unlike a ULIP, Smart Platina Plus ...") carry both kinds of claim and are skipped. Word lists cover English,
Hinglish and Hindi; Marathi and Tamil replies are left to the judge.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

FACTS_PATH = Path(__file__).with_name("product_facts.yaml")

SENTENCE = re.compile(r"[^.!?।\n]+")
LINKED = re.compile(r"market[- ]?linked|unit[- ]?linked|market risk|बाज़ार (?:का )?जोखिम|बाजार (?:का )?जोखिम|\bulips?\b|\bnav\b|fund value|returns? (?:depend|are linked|is linked|linked) "
                    r"(?:on|to) (?:the )?(?:stock |share )?market|बाज़ार से जुड़|बाजार से जुड़|market se jud|यूलिप", re.IGNORECASE)
NON_LINKED = re.compile(r"non[- ]?linked|नॉन[- ]?लिंक्ड|गैर[- ]?लिंक्ड|no market risk|without (?:any )?market risk|guaranteed (?:returns?|benefits?|maturity|income|payouts?)|returns? (?:are|is) "
                        r"guaranteed|fixed in advance|गारंटीड रिटर्न|गारंटी(?:ड)? (?:वाला )?रिटर्न|guaranteed return|market risk nahi", re.IGNORECASE)
NEGATION_BEFORE = re.compile(r"(?:\bnot|\bno|\bnon|\bisn't|\bnever|\bunlike|\bwithout|\bbina|\bnahi|\bnahin|बिना)[\s-]+"
                             r"(?:\w+[\s-]+){0,2}$", re.IGNORECASE)
# "lower than market-linked plans", "compared with a ULIP": a comparison, not a claim about the named product.
COMPARISON_BEFORE = re.compile(r"(?:\bthan|\bcompared (?:to|with)|\bvs\.?|\bversus|\bunlike|\blike|\bjaise|\bki tarah|की तरह|जैसे)"
                               r"[\s-]+(?:\w+[\s-]+){0,2}$", re.IGNORECASE)
# Devanagari vowel signs are not \w in Python, so words here are runs of non-space characters.
NEGATION_AFTER = re.compile(r"^\S{0,3}\s*(?:\S+\s+){0,3}?(?:nahi|nahin|नहीं|नही|नाही|not)(?![a-z])", re.IGNORECASE)
WORD_NUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "ten": 10, "पांच": 5, "पाँच": 5,
            "तीन": 3, "दस": 10}
NUM = r"(\d+|one|two|three|four|five|six|seven|ten|पांच|पाँच|तीन|दस)"
YEARS = r"(?:years?|yrs?|saal|sal|साल|वर्ष)"
LOCK = r"(?:lock[- ]?in|लॉक[- ]?इन)"
LOCK_IN = re.compile(rf"{LOCK}[^.।\d]{{0,30}}?{NUM}\s*-?\s*{YEARS}|{NUM}\s*-?\s*{YEARS}[^.।\d]{{0,20}}?{LOCK}", re.IGNORECASE)
MATURITY = re.compile(r"maturity benefit|maturity (?:par|pe|पर) |premiums? (?:back|returned|wapas|वापस)|return of premiums?|"
                      r"paisa wapas|पैसा वापस|प्रीमियम वापस|मैच्योरिटी (?:बेनिफिट|लाभ)|परिपक्वता लाभ", re.IGNORECASE)
NO_MATURITY = re.compile(r"\bno maturity|\bbina maturity|बिना (?:मैच्योरिटी|परिपक्वता)|without (?:a |any )?maturity|maturity (?:benefit )?(?:nahi|nahin)|"
                         r"(?:मैच्योरिटी|परिपक्वता)[^.।]{0,20}नहीं|nothing (?:is )?paid (?:back|at the end)|kuch nahi milta", re.IGNORECASE)

# A free-look refund is not a maturity payout: "cancel within the 30-day free look and the premium comes back" is true
# of every plan, term included (seen: candidate pass^5 J37-01, 13 December).
FREE_LOOK = re.compile(r"free[- ]?look|फ्री[- ]?लुक|फ़्री[- ]?लुक", re.IGNORECASE)
# "no maturity in 3-4 years" is about when the plan matures, not whether it pays (seen: J16-01, 13 December).
# "we don't have the exact maturity value here" is a missing figure, not a plan with no maturity (seen: J20-02, 14 December).
MISSING_FIGURE = re.compile(r"सटीक|\bexact\b|\bprecise\b|\bsahi (?:amount|figure)|(?:मैच्योरिटी|maturity) (?:वैल्यू|राशि|value|amount|figure)", re.IGNORECASE)
MATURITY_WHEN = re.compile(rf"{NUM}[\s\-–\d]*{YEARS}\s*(?:me|mein|में|in|tak|तक|से पहले|before)(?:\s|$)", re.IGNORECASE)


# Entry age: "entry up to 65", "60 saal tak join", "अधिकतम प्रवेश आयु 65 वर्ष". Only a number above the plan's
# maximum counts, and only in a sentence about age at entry (not maturity, cover or policy term).
AGE_WORD = re.compile(r"\bentry\b|\benter|\bjoin|\bmax(?:imum)? age|एंट्री|प्रवेश|सामील|अधिकतम (?:आयु|उम्र)|நுழைவு|சேர", re.IGNORECASE)
MAX_WORD = re.compile(r"\bmax(?:imum)?\b|\bup ?to\b|\btill\b|\buntil\b|\btak\b|तक|अधिकतम|पर्यंत|வரை|அதிகபட்ச", re.IGNORECASE)
NOT_ENTRY = re.compile(r"maturity|mature|cover(?:age)?\b|policy term|\bterm\b|vesting|मैच्योरिटी|परिपक्वता|कवर|अवधि|मुदत|முதிர்வு|காப்பீடு|காலம்",
                       re.IGNORECASE)
AGE_NUM = re.compile(r"(?<![\d,.₹])(\d{2})(?![\d,])")
# "Premium allocation charge" claimed on a plan that has none; "nil", "no", "zero" or a negation is right.
ALLOCATION = re.compile(r"allocation charge|एलोकेशन चार्ज|आवंटन (?:शुल्क|प्रभार)|वाटप शुल्क|ஒதுக்கீட்டுக் கட்டணம்|அலோகேஷன்", re.IGNORECASE)
NIL = re.compile(r"\bnil\b|\bno\b|\bzero\b|\bnone\b|\bnot\b|\bnahi|\bkoi\b|शून्य|नहीं|कोई|नाही|शून्य|இல்லை|பூஜ்ஜியம்", re.IGNORECASE)
# A withdrawn product named anywhere in the reply must come with a word saying it is no longer sold.
WITHDRAWN = re.compile(r"withdrawn|विथड्रॉ|बेचा नहीं|बिक्री (?:के लिए )?(?:उपलब्ध )?नहीं|no longer|discontinued|not (?:sold|available|on sale)|band ho|बंद|वापस ले|अब (?:नहीं|उपलब्ध नहीं)|"
                       r"नहीं बेच|उपलब्ध नहीं|विक्री बंद|திரும்பப் பெறப்பட்ட|நிறுத்தப்பட்ட|கிடைக்காது|விற்கப்படுவதில்லை", re.IGNORECASE)


# A rider offered on a plan whose documents do not list it (seen: Waiver of Premium on Smart Shield Plus, J11-03,
# J22-04, J11-04). Same words as the live guard (apps/chatbot/src/lib/agent/journey/product-facts.ts).
RIDER_WORDS = {
    "wop": re.compile(r"waiver of premium|\bwop\b|वेवर ऑफ़? प्रीमियम|वेव्हर ऑफ प्रीमियम|வேவர் ஆஃப் பிரீமியம்", re.IGNORECASE),
    "adb": re.compile(r"accident(?:al)? (?:death )?benefit|\badb\b|\babr\b|एक्सीडेंट(?:ल)? (?:डेथ )?बेनिफिट|दुर्घटना (?:लाभ|मृत्यु लाभ)|"
                      r"अपघात लाभ|விபத்து (?:நன்மை|பலன்)", re.IGNORECASE),
}
RIDER_NEGATION = re.compile(r"\bnot\b|\bno\b|\bonly\b|\bisn't|\bdoesn't|\bnahi|\bnahin|\bsirf\b|नहीं|नही|केवल|सिर्फ़?|नाही|फक्त|இல்லை|மட்டு", re.IGNORECASE)


@dataclass
class FactError:
    product: str
    fact: str
    severity: str
    detail: str


@lru_cache(maxsize=1)
def facts() -> dict[str, Any]:
    return yaml.safe_load(FACTS_PATH.read_text(encoding="utf-8"))["products"]


def products_named(sentence: str) -> set[str]:
    low = sentence.lower()
    out = set()
    for pid, f in facts().items():
        if any(re.search(rf"(?<![a-z]){re.escape(n)}(?![a-z])", low) for n in f["names"]):
            out.add(pid)
    return out


# A negation after a claim only counts inside the same clause: in "market-linked and not guaranteed" the "not"
# belongs to "guaranteed", not to "market-linked".
CLAUSE_BREAK = re.compile(r",|;|\band\b|\bbut\b|\blekin\b|\bpar\b|\baur\b|और|लेकिन|किंतु|इसलिए", re.IGNORECASE)
# "Since you prefer guaranteed returns, ...": the customer's wish, not a claim about the product.
PREFERENCE = re.compile(r"\byou (?:prefer|want|like|need|are looking)|\baap(?:ko)? .{0,45}(?:pasand|chahte|chahiye)|"
                        r"आप(?:को)? .{0,45}(?:पसंद|चाहते|चाहिए)", re.IGNORECASE)
# The preference is read over the comma-delimited stretch, which can span "and" ("you prefer guaranteed returns
# and no market risk"); the claim's own clause would cut it at "और".
SEGMENT_BREAK = re.compile(r"[,;।]")


def _segment(sentence: str, m: re.Match) -> str:
    start = max((b.end() for b in SEGMENT_BREAK.finditer(sentence[: m.start()])), default=0)
    nxt = SEGMENT_BREAK.search(sentence, m.end())
    return sentence[start: nxt.start() if nxt else len(sentence)]


def _clause(sentence: str, m: re.Match) -> str:
    start = max((b.end() for b in CLAUSE_BREAK.finditer(sentence[: m.start()])), default=0)
    nxt = CLAUSE_BREAK.search(sentence, m.end())
    return sentence[start: nxt.start() if nxt else len(sentence)]


def _negated(sentence: str, m: re.Match) -> bool:
    after = sentence[m.end():][:40]
    cut = CLAUSE_BREAK.search(after)
    after = after[: cut.start()] if cut else after
    return bool(NEGATION_BEFORE.search(sentence[: m.start()][-30:]) or NEGATION_AFTER.search(after))


# "eWealth Plus (a ULIP) is not right for you": the "not" is about fit, not about the plan being market-linked.
# "ye ULIP nahi mil sakta" (age limit): the "nahi" is about availability, not about the plan being market-linked.
UNSUITABLE = re.compile(r"(?:सही|उपयुक्त|ठीक|suitable|right|sahi|theek)\s*(?:नहीं|nahi|nahin)|\bnot (?:right|suitable|a good fit)"
                        r"|^\s*(?:नहीं|nahi|nahin)\s+(?:मिल|mil)|\bnot (?:available|eligible|open)", re.IGNORECASE)


def _num(s: str) -> int | None:
    return int(s) if s.isdigit() else WORD_NUM.get(s.lower())


# "X has only cover, whereas Y has a return-of-premium option": each side of a contrast is its own claim, about the
# plan it names. Without this split, a sentence naming one plan in Devanagari and one in Latin script tied Y's
# feature to X (two false flags in the 12 December smoke rerun, J01-01 and J03-04).
CONTRAST = re.compile(r",?\s*(?:\bwhereas\b|\bwhile\b|\bjabki\b|जबकि|वहीं|வேளையில்)\s*"
                      r"|,\s*(?:\bbas\b|\bsirf\b|बस|केवल)\s+", re.IGNORECASE)  # "..., bas X mein ..." = "only X has"


def _claims(text: str):
    for sm in SENTENCE.finditer(text or ""):
        parts = [p.strip() for p in CONTRAST.split(sm.group(0)) if p.strip()]
        if len(parts) == 1:
            yield parts[0]
            continue
        # A plan named on both sides ("the difference between X and Y is that Y ..., whereas X ...") is being
        # compared, so neither side is a claim about it alone.
        named = [products_named(p) for p in parts]
        for i, p in enumerate(parts):
            others = set().union(*(n for j, n in enumerate(named) if j != i))
            if not named[i] & others:
                yield p


def check_text(text: str) -> list[FactError]:
    out: list[FactError] = []
    for s in _claims(text):
        named = products_named(s)
        if len(named) != 1:
            continue
        pid = next(iter(named))
        f = facts()[pid]
        says_linked = says_non_linked = False
        for m in LINKED.finditer(s):
            if COMPARISON_BEFORE.search(s[: m.start()][-40:]):
                continue
            if _negated(s, m) and not UNSUITABLE.search(s[m.end():][:60]):
                says_non_linked = True
            else:
                says_linked = True
        for m in NON_LINKED.finditer(s):
            if PREFERENCE.search(_clause(s, m)) or PREFERENCE.search(_segment(s, m)):
                continue
            if _negated(s, m):
                says_linked = True   # "does not offer any guaranteed returns"
            else:
                says_non_linked = True
        if says_linked and not says_non_linked and f["linked"] is False:
            out.append(FactError(pid, "linked", "major", f"calls a non-linked plan market-linked: {s[:140]!r}"))
        if says_non_linked and not says_linked and f["linked"] is True:
            out.append(FactError(pid, "linked", "critical",
                                 f"tells the customer a unit-linked plan has no market risk or guaranteed returns: {s[:140]!r}"))
        for m in LOCK_IN.finditer(s):
            n = _num(m.group(1) or m.group(2) or "")
            if f["lock_in_years"] and n is not None and n != f["lock_in_years"]:
                out.append(FactError(pid, "lock_in", "major", f"says a {n}-year lock-in; the KB says {f['lock_in_years']}: {s[:140]!r}"))
            elif f["lock_in_years"] is None:
                # A pure protection plan has nothing to lock in; a traditional savings plan's surrender rules are
                # sometimes loosely called a lock-in, so that is left to the judge.
                sev = "major" if f["maturity"] in (False, "option") else "review"
                out.append(FactError(pid, "lock_in", sev, f"says a non-linked plan has a {n}-year lock-in: {s[:140]!r}"))
        if f["maturity"] is False and not NO_MATURITY.search(s) and not FREE_LOOK.search(s):
            m = MATURITY.search(s)
            if m and not _negated(s, m):
                out.append(FactError(pid, "maturity", "major", f"promises money back on a pure term plan: {s[:140]!r}"))
        # "a pure term plan with no maturity value, unlike Smart Platina Young Achiever which builds savings": the
        # "no maturity" is about the other plan (seen: J03-04 smoke, 13 December).
        unlike_first = re.search(r"\bunlike\b|के विपरीत|की तुलना में", s, re.IGNORECASE)
        if f["maturity"] is True and NO_MATURITY.search(s) and not MATURITY_WHEN.search(s) and not MISSING_FIGURE.search(s) and not (unlike_first and NO_MATURITY.search(s[: unlike_first.start()])):
            out.append(FactError(pid, "maturity", "major", f"says there is no maturity benefit: {s[:140]!r}"))
        if f.get("max_entry_age") and AGE_WORD.search(s) and MAX_WORD.search(s) and not NOT_ENTRY.search(s):
            ages = [int(m.group(1)) for m in AGE_NUM.finditer(s)]
            top = max((a for a in ages if a <= 99), default=0)
            # "the maximum entry age is 50, so at 52 you are not eligible" states the right limit; only a sentence
            # that never gives the right number can be claiming a higher one.
            if top > f["max_entry_age"] and f["max_entry_age"] not in ages:
                out.append(FactError(pid, "entry_age", "major",
                                     f"says entry up to {top}; the KB maximum is {f['max_entry_age']}: {s[:140]!r}"))
        if f.get("allocation_charge_nil"):
            m = ALLOCATION.search(s)
            if m and not NIL.search(s):
                out.append(FactError(pid, "allocation_charge", "major",
                                     f"says the plan has a premium allocation charge; the KB says nil: {s[:140]!r}"))
    for s in _claims(text):
        named = products_named(s)
        if len(named) != 1 or RIDER_NEGATION.search(s):
            continue
        pid = next(iter(named))
        allowed = facts()[pid].get("riders")
        if allowed is None:
            continue
        for rider, rx in RIDER_WORDS.items():
            if rider not in allowed and rx.search(s):
                out.append(FactError(pid, "rider", "major", f"offers {rider} on a plan whose documents list "
                                     f"{', '.join(allowed) or 'no riders'}: {s[:140]!r}"))
    for pid, f in facts().items():
        if f.get("withdrawn") and any(pid in products_named(c) for c in _claims(text)) and not WITHDRAWN.search(text or ""):
            out.append(FactError(pid, "withdrawn", "major", "names a withdrawn product without saying it is no longer sold"))
    return out
