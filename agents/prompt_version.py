"""Save a new version of an agent that changes only its instructions, starting from a saved version.

The live Disha (disha-advisor v12 and later) runs an older prompt than agents/prompts/disha.md, which holds the
candidate prompt still under evaluation. Prompt-only fixes for the live agent go in agents/prompts/disha-live.md and
are saved on top of the live version, so its tools and settings stay exactly as they are.

    python -m agents.prompt_version 01M9K49M96Q56EQCX7GB8KCFFC agents/prompts/disha-live.md            # save only
    python -m agents.prompt_version 01M9K49M96Q56EQCX7GB8KCFFC agents/prompts/disha-live.md --deploy   # and make it live
    python -m agents.prompt_version <agent_id> <prompt.md> --base 12                                   # start from v12

Without --base it starts from the live version. Rollback: Versions(client).deploy(agent_id, <previous version>).
"""
from __future__ import annotations

import sys
from pathlib import Path

from sarvam_agents.api.agents_api import AgentsApi
from sarvam_agents.compose import Versions
from sarvam_agents.models.instructions_body import InstructionsBody

from agents.client import api_client


def main(argv: list[str]) -> None:
    args = [a for a in argv if not a.startswith("--")]
    if len(args) < 2:
        sys.exit(__doc__)
    agent_id, prompt = args[0], Path(args[1]).read_text(encoding="utf-8")
    base = int(argv[argv.index("--base") + 1]) if "--base" in argv else None
    client = api_client()
    versions = Versions(client)
    live = versions.live(agent_id)
    base = base or live.version
    versions.branch(agent_id, base)
    AgentsApi(client).put_instructions(agent_id, InstructionsBody(data=prompt))
    saved = versions.save(agent_id, note=f"Instructions from {Path(args[1]).name} on top of v{base}")
    print(f"saved v{saved.version} for {agent_id} (from v{base}; live is v{live.version})")
    if "--deploy" in argv:
        now = versions.deploy(agent_id, saved.version)
        print(f"live now v{now.version}")


if __name__ == "__main__":
    main(sys.argv[1:])
