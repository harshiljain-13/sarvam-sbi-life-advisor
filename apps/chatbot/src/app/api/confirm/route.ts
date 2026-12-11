import type { NextRequest } from "next/server";
import { issueConfirmToken } from "@/lib/store";
import { hydrate, persist } from "@/lib/persist";

// Issued only when the customer taps "Confirm and submit" on the review card.
// The agent's submit tool rejects any call without a valid, unused token for the exact draft version shown.
export async function POST(req: NextRequest) {
  const { sessionId, draftVersion } = (await req.json()) as { sessionId: string; draftVersion: number };
  await hydrate(sessionId);
  const token = issueConfirmToken(sessionId, draftVersion);
  if (token) await persist(sessionId);
  if (!token) return Response.json({ error: "draft_changed" }, { status: 409 });
  return Response.json({ token });
}
