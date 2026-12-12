"""The simulated customer: a Sarvam agent on a different model from Disha, used only by the eval runner.

    python -m evals.runner.sim_agent          # deploy (idempotent) and print the id

Its model is deliberately not Disha's (sarvam-105b), so the simulator does not share Disha's blind spots.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

SIM_MODEL = os.environ.get("SIM_MODEL", "deepseekv4.1-flash")
NAME = "eval-sim-customer"

Action = Literal["type", "tap_option", "choose_plan", "compare_plans", "use_card", "confirm_submit", "leave"]


class SimTurn(BaseModel):
    action: Action
    message: str = Field(description="What you type, in your language and script. Empty only for use_card.")
    option: str | None = Field(default=None, description="Exact button label or plan name for tap_option / choose_plan.")
    cover_rupees: int | None = Field(default=None, description="Only with use_card on the cover sliders.")
    term_years: int | None = Field(default=None, description="Only with use_card on the cover sliders.")
    riders: list[str] | None = Field(default=None, description="Only with use_card on the cover sliders: ids of the riders to tick, from the card's rider list.")
    field_label: str | None = Field(default=None, description="Only with use_card on a form you are correcting: the label of the one field you change.")
    field_value: str | None = Field(default=None, description="Only with field_label: the new value, as you would type or pick it.")
    note: str = Field(description="A few English words on why (test log only).")


def agent():
    from sarvam_agents.compose import Agent, ModelSettings, Reasoning

    return Agent(
        name=NAME,
        instructions=(Path(__file__).parent / "prompts" / "sim_customer.md").read_text(encoding="utf-8"),
        model=SIM_MODEL,
        model_settings=ModelSettings(temperature=0.7, reasoning=Reasoning("low")),
        tools=[],  # every built-in off
        output_type=SimTurn,
        metadata={"app": "sbi-life-advisor", "role": "eval-simulator"},
    )


def deploy_sim() -> str:
    from sarvam_agents.compose import deploy

    from agents.client import api_client

    d = deploy(agent(), client=api_client())
    return d.agent_id


if __name__ == "__main__":
    print(f"SIM_AGENT_ID={deploy_sim()}")
    sys.exit(0)
