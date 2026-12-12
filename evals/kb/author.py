"""The KB gold-question author: a Sarvam agent on glm5.3 (not Disha's model), used only to draft eval items.

    python -m evals.kb.author        # deploy (idempotent) and print the id

Everything it writes is checked by code against the source passage before it enters the dataset
(evals/kb/build_gold.py), and a sample is reviewed by a person.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

AUTHOR_MODEL = os.environ.get("KB_AUTHOR_MODEL", "glm5.3")
NAME = "eval-kb-author"

Kind = Literal["eligibility", "benefit", "premium", "exclusion", "policy_terms", "claims_service", "regulation"]


class KBItem(BaseModel):
    usable: bool = Field(description="False if the passage has nothing a customer would ask about.")
    question_en: str
    question_hi: str = Field(description="The same question in Hindi, Devanagari script.")
    question_hinglish: str = Field(description="The same question in Hinglish (Hindi in Roman script).")
    answer: str = Field(description="1 to 3 English sentences, only from the passage.")
    key_facts: list[str] = Field(description="1 to 3 phrases copied exactly from the passage.")
    numbers: list[str] = Field(description="Numbers a correct reply must state, exactly as in the passage.")
    kind: Kind


def agent():
    from sarvam_agents.compose import Agent, ModelSettings, Reasoning

    return Agent(
        name=NAME,
        instructions=(Path(__file__).parent / "prompts" / "kb_author.md").read_text(encoding="utf-8"),
        model=AUTHOR_MODEL,
        model_settings=ModelSettings(temperature=0.2, reasoning=Reasoning("low")),
        tools=[],  # every built-in off: the passage is the only source
        output_type=KBItem,
        metadata={"app": "sbi-life-advisor", "role": "eval-kb-author"},
    )


def deploy_author() -> str:
    from sarvam_agents.compose import deploy

    from agents.client import api_client

    return deploy(agent(), client=api_client()).agent_id


if __name__ == "__main__":
    print(f"KB_AUTHOR_AGENT_ID={deploy_author()}")
    sys.exit(0)
