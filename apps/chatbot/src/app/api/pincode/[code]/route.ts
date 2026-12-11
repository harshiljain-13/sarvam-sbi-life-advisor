import data from "../../../../../data/pincodes.json";

type Entry = [district: string, state: number, offices: string[]];
const d = data as unknown as { states: string[]; pins: Record<string, Entry> };

// Pincode lookup from the bundled India Post directory (see scripts/build-pincodes.mjs).
// Runs server-side so the 2.4 MB table never ships to the browser.
export async function GET(_req: Request, ctx: RouteContext<"/api/pincode/[code]">) {
  const { code } = await ctx.params;
  if (!/^[1-9]\d{5}$/.test(code)) return Response.json({ error: "invalid" }, { status: 400 });
  const e = d.pins[code];
  if (!e) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(
    { pincode: code, city: e[0], state: d.states[e[1]], localities: e[2] },
    { headers: { "Cache-Control": "public, max-age=86400, immutable" } },
  );
}
