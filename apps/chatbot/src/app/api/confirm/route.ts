import type { NextRequest } from "next/server";
import { issueConfirmToken } from "@/lib/store";

// Issued only when the customer taps "Confirm and submit" on the review card.
// The agent's submit tool rejects any call without a valid, unused token for the exact draft version shown.
export async function POST(req: NextRequest) {
  const { sessionId, draftVersion } = (await req.json()) as { sessionId: string; draftVersion: number };
  const token = issueConfirmToken(sessionId, draftVersion);
  if (!token) return Response.json({ error: "draft_changed" }, { status: 409 });
  return Response.json({ token });
}
