"""Deploy the three agents (idempotent: an unchanged agent is not re-versioned).

    python -m agents.deploy                 # all three
    python -m agents.deploy disha-advisor   # one
    python -m agents.deploy --dry-run       # print each agent.json, send nothing

Prints each agent's id and live version. Put the ids in the apps' env (SARVAM_DISHA_AGENT_ID, ...).
Building and deploying agents costs no credits; only turns do.
"""
from __future__ import annotations

import json
import sys

from sarvam_agents.compose import deploy, set_default_client

from .client import api_client
from .definitions import all_agents

ENV_NAMES = {"disha-advisor": "SARVAM_DISHA_AGENT_ID", "doc-extractor": "SARVAM_EXTRACTOR_AGENT_ID",
             "uw-assistant": "SARVAM_UW_AGENT_ID"}


def main(argv: list[str]) -> None:
    dry = "--dry-run" in argv
    names = [a for a in argv if not a.startswith("--")]
    agents = [a for a in all_agents() if not names or a.name in names]
    if dry:
        for a in agents:
            print("==", a.name)
            print(json.dumps(a.to_settings(), indent=2, ensure_ascii=False)[:4000])
        return
    client = api_client()
    set_default_client(client)
    for a in agents:
        d = deploy(a, client=client, publish_bindings=True)  # KB holds only public SBI Life docs
        print(f"{ENV_NAMES.get(a.name, a.name)}={d.agent_id}   # {a.name} v{getattr(d, 'version', '?')} model={a.model}")


if __name__ == "__main__":
    main(sys.argv[1:])
