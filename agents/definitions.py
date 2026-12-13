"""Sarvam Managed Agents for the SBI Life advisor demo, defined as code.

Three agents:
  disha-advisor   customer chat: SBI Life knowledge base + 14 function tools (live v12 has 12: no respond_to_offer or
                  request_application_change). The tools run in the chatbot's
                  server (apps/chatbot/src/lib/agent/sarvam), which owns the customer's session, so a tool never
                  takes the customer's identity from model arguments.
  doc-extractor   no chat: one synthetic ID or income document image in, structured JSON out.
  uw-assistant    staff only: case summary and a draft customer note, structured output, no tools.

Every built-in tool (web search, sandbox, code, schedules, sub-agents...) is off: passing ``tools=`` makes the
list exact, and answers must come from the knowledge base, not the web.

The function bodies below are never run here. ``@function_tool`` only turns their signatures and docstrings
into the JSON schema the agent sees; the TypeScript executor in the chatbot implements them.
"""
from __future__ import annotations

import os
from pathlib import Path
from typing import List, Literal, Optional

from pydantic import BaseModel, Field
from sarvam_agents.compose import Agent, Limits, ModelSettings, Reasoning, function_tool

PROMPTS = Path(__file__).parent / "prompts"

# Model choice (decided 2026-12-11): Disha tries Sarvam 105B first for Indian-language quality and falls back to
# DeepSeek if 105B's tool calling proves unreliable. Override with DISHA_MODEL without editing code.
DISHA_MODEL = os.environ.get("DISHA_MODEL", "sarvam-105b")
DISHA_FALLBACK = os.environ.get("DISHA_FALLBACK_MODEL", "deepseekv4.1-flash-1017")
VISION_MODEL = os.environ.get("EXTRACTOR_MODEL", "deepseekv4.1-flash-1017")
UW_MODEL = os.environ.get("UW_MODEL", "deepseekv4.1-flash-1017")
KB_NAME = os.environ.get("SARVAM_KB_NAME", "sbi-life-products")

ProductId = Literal[
    "smart-shield-plus", "eshield-insta", "smart-platina-plus", "ewealth-plus",
    "smart-platina-young-achiever", "smart-scholar-plus", "smart-annuity-plus", "retire-smart-plus",
]
Goal = Literal["protection", "child", "retirement", "savings"]


# --------------------------------------------------------------------------------------------------------------
# disha-advisor function tools (executed by apps/chatbot/src/lib/agent/sarvam/tools.ts)

@function_tool
def get_customer_context() -> dict:
    """Read the customer's current session: language, stage, needs collected so far, shortlisted plans, the
    application draft and consent state, and whether the mobile number is verified."""


@function_tool
def save_needs(goal: Optional[Goal] = None, date_of_birth: Optional[str] = None,
               dependants: Optional[Literal["spouse", "spouse_kids", "parents", "none"]] = None,
               income_band: Optional[Literal["lt5", "5to10", "10to25", "gt25"]] = None,
               tobacco_use: Optional[bool] = None,
               risk_appetite: Optional[Literal["low", "medium", "high"]] = None,
               horizon_years: Optional[int] = None,
               existing_cover: Optional[int] = None,
               annual_income: Optional[int] = None) -> dict:
    """Save what the customer told you about their needs, as soon as you learn it, even from free text. Send only
    the fields you learned. A changed answer (for example tobacco) is saved the same way and re-prices the draft.

    Args:
        goal: What they want the plan to do.
        date_of_birth: ISO date YYYY-MM-DD. If they only gave an age, leave it out and use ask_date_of_birth.
        dependants: Who depends on them financially.
        income_band: Annual income band in rupees: lt5 = under 5 lakh, 5to10, 10to25, gt25 = over 25 lakh.
        tobacco_use: Smoked or used tobacco in the last 12 months.
        risk_appetite: How much market ups and downs they accept: low = wants guarantees, high = fine with swings.
        horizon_years: Years until they need the money (for savings, child, retirement goals).
        existing_cover: Life cover they already have, in rupees (0 if none).
        annual_income: Their yearly income in rupees when they say a figure ("about 25 lakh" = 2500000); it
            pre-fills the form. Also send income_band.
    """


# ---- Cards. Each call shows exactly ONE card; the app builds its contents from the catalogue and the saved
# needs (you pass ids and choices, never numbers). The app enforces: one card per turn, no card that is already
# the latest on screen, and a comparison only when the customer asked. A refused call returns
# {"refused": true, "reason": ...}: then just answer in text.

@function_tool
def show_quick_replies(options: List[str], multi_select: bool = False) -> dict:
    """CARD: tappable reply chips under your message. Use ONLY when your reply ends with a question that has 2 to 5
    short fixed answers (goal, who depends on them, income band, tobacco yes/no, "which plan?"). Never for
    open questions, never just to suggest next steps, and never in the same turn as another card.

    Args:
        options: 2 to 5 reply labels in the customer's language, each under 30 characters.
        multi_select: True only if several answers can apply at once.
    """


@function_tool
def ask_date_of_birth() -> dict:
    """CARD: date-of-birth picker for the CUSTOMER's own date of birth (the person insured, or the paying parent for
    child plans). Use when you need it and context.needs.age is null. Refused if it is already saved."""


@function_tool
def show_plan_cards(goal: Goal) -> dict:
    """CARD: the best-fit plan and one alternative for this goal, as plan cards with indicative premiums. The app
    ranks them from the saved needs (risk appetite, horizon, age limits, existing cover), so lead with `best_fit`.
    Use once context.missing_facts is empty, or when the customer asks to see plans or options. Refused with the
    missing fact otherwise: then ask for that fact. Returns the plans, premiums and a cover guide so you can explain
    the trade-off in two sentences.

    Args:
        goal: The customer's goal.
    """


@function_tool
def show_comparison(product_ids: List[ProductId]) -> dict:
    """CARD: side-by-side comparison table. Use ONLY when the customer asks to compare, asks how plans differ, or
    says yes to your offer to compare. A question about one plan is answered in text, not with this card. If
    they say "both" or "these", pass context.shortlisted.

    Args:
        product_ids: The 2 or 3 plans to compare.
    """


@function_tool
def show_cover_picker(product_id: ProductId) -> dict:
    """CARD: cover, term and rider picker with a live indicative premium, which starts the application for this
    plan. Use ONLY when the customer has picked this plan ("I'll take it", "go ahead with X", "apply"). Asking
    about a plan is not picking it. Also the way to change cover, term or riders at any step, including the review:
    it opens on their current numbers.

    Args:
        product_id: The plan the customer picked.
    """


@function_tool
def get_indicative_quote(product_id: ProductId, cover: int, term_years: int,
                         riders: Optional[List[Literal["wop", "adb"]]] = None) -> dict:
    """Work out an indicative yearly premium. Use it to answer "how much for X cover?" questions.

    Args:
        product_id: The plan.
        cover: Sum assured in rupees, e.g. 10000000 for 1 crore.
        term_years: Policy term in years.
        riders: Optional riders: wop = waiver of premium, adb = accidental death benefit.
    """


# ---- Flow. These show the secure step that comes next; you never choose those cards yourself.

@function_tool
def continue_application() -> dict:
    """FLOW: move the application to its next secure step and show it: mobile OTP, the next proposal-form step, a
    document upload, or the review card. Use when the customer wants to carry on with their application. Not for a
    change of cover, term or riders (use show_cover_picker), and never in the same turn as one. Returns which step
    is now on screen."""


@function_tool
def submit_application() -> dict:
    """Create the application in SBI Life's system from the reviewed draft. Works only after the customer ticked
    the declaration and tapped Confirm on the review card for the current draft; otherwise returns
    needs_confirmation and shows the review card again. Returns the application id on success."""


@function_tool
def check_application_status() -> dict:
    """FLOW: show the status tracker for the customer's applications (asks for mobile OTP first if not verified).
    Use only when they ask about an application they already submitted."""


@function_tool
def respond_to_offer(accept: bool, application_id: str = "") -> dict:
    """Record the customer's answer to a lower-cover offer from the underwriter (`open_offer` in the context), when
    they say yes or no in words instead of tapping Accept or Decline on the offer card. Call it only after they
    clearly said yes or no this turn; if unclear, ask them first. The app checks their words and their verified
    mobile, and refuses otherwise. Accepting does not approve the application: the underwriter then completes it.

    Args:
        accept: true if they accepted the offered cover, false if they declined it.
        application_id: Only if they have more than one open offer.
    """


@function_tool
def request_application_change(
    change: Literal["cover_or_term", "nominee", "address_or_email", "health", "occupation", "income", "other",
                    "registered_mobile", "withdraw"],
    details: str = "", application_id: Optional[str] = None) -> dict:
    """A verified customer wants to change an application they ALREADY SUBMITTED. Nothing on the submitted form
    changes: the request is recorded for the underwriter. registered_mobile and withdraw book an advisor callback
    instead. Refused before the mobile OTP. Not for drafts (use continue_application).

    Args:
        change: What they want to change.
        details: Their request in their own words, e.g. "raise cover to 75 lakh" or "nominee: wife Sunita".
        application_id: Only if they have more than one application and said which.
    """


@function_tool
def request_human_callback(reason: str) -> dict:
    """Log a callback request so a human SBI Life advisor calls the customer within one working day.

    Args:
        reason: One line on why, e.g. "question not covered by documents" or "customer asked for a person".
    """


DISHA_TOOLS = [
    get_customer_context, save_needs, show_quick_replies, ask_date_of_birth, show_plan_cards, show_comparison,
    show_cover_picker, get_indicative_quote, continue_application, submit_application, check_application_status,
    respond_to_offer, request_application_change, request_human_callback,
]


def disha(model: str = DISHA_MODEL, name: str = "disha-advisor") -> Agent:
    return Agent(
        name=name,
        instructions=(PROMPTS / "disha.md").read_text(encoding="utf-8"),
        model=model,
        fallback_models=[m for m in [DISHA_FALLBACK] if m and m != model] or None,
        # Low reasoning keeps each turn quick and cheap; the work is retrieval and tool choice, not long chains.
        model_settings=ModelSettings(temperature=0.3, reasoning=Reasoning(os.environ.get("DISHA_REASONING", "low"))),
        tools=DISHA_TOOLS,  # exact list: every built-in (web search included) is off
        knowledge_bases=[KB_NAME],
        limits=Limits(max_tool_calls_per_turn=8),
        function_timeout=120,
        require_end_user=True,
        metadata={"app": "sbi-life-advisor", "role": "customer"},
    )


# --------------------------------------------------------------------------------------------------------------
# doc-extractor


# The output contract is the one the eval grades (evals/extraction/schema.py), so the live agent and the eval can
# never drift apart: document type, status (ok / reupload / wrong_type / not_a_document), fields with confidence,
# issue tags and one sentence for the customer. The backend asks for a re-upload from `status`.
from evals.extraction.schema import ExtractionResult


def doc_extractor(name: str = "doc-extractor") -> Agent:
    return Agent(
        name=name,
        instructions=(PROMPTS / "doc_extractor.md").read_text(encoding="utf-8"),
        model=VISION_MODEL,
        model_settings=ModelSettings(temperature=0),
        tools=[],
        output_type=ExtractionResult,
        metadata={"app": "sbi-life-advisor", "role": "extractor"},
    )


# --------------------------------------------------------------------------------------------------------------
# uw-assistant (staff only)


class Bullet(BaseModel):
    text: str
    source: str = Field(description="Where it comes from: field:<key>, rule:<id>, document:<key>")


class CaseBrief(BaseModel):
    summary: List[Bullet] = Field(description="3 to 6 bullets an underwriter can scan in 20 seconds.")
    questions: List[str] = Field(description="Up to 3 questions worth asking the customer.")
    customer_note: str = Field(description="Draft note to the customer in their language, plain and kind. Never "
                                           "states the decision unless the underwriter's decision is given.")
    customer_note_english: str = Field(description="The same note in English, for the underwriter to check before "
                                                   "sending. Empty when the customer's language is English.")


def uw_assistant(name: str = "uw-assistant") -> Agent:
    return Agent(
        name=name,
        instructions=(PROMPTS / "uw_assistant.md").read_text(encoding="utf-8"),
        model=UW_MODEL,
        model_settings=ModelSettings(temperature=0.2),
        tools=[],
        output_type=CaseBrief,
        metadata={"app": "sbi-life-advisor", "role": "staff"},
    )


def all_agents() -> list:
    return [disha(), doc_extractor(), uw_assistant()]
