import type { NextRequest } from "next/server";
import { db } from "@/lib/store";
import { indicativePremium } from "@/lib/products";
import { ageFrom } from "@/lib/format";

// Quote tool: deterministic, synthetic rate table. The model never produces premium numbers itself.
export async function POST(req: NextRequest) {
  const { sid, productId, cover, term, riders } = (await req.json()) as { sid: string; productId: string; cover: number; term: number; riders: string[] };
  const s = db.sessions.get(sid);
  const age = s?.dob ? ageFrom(s.dob) : 30;
  const premium = indicativePremium({ productId, age, cover, term, smoker: !!s?.smoker, riders: riders ?? [] });
  return Response.json({ premium, indicative: true });
}
