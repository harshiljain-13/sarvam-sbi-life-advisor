// Eval-only switches (review item H5 / E3: "prove the evals can fail"). Each one turns off a code safeguard so a
// smoke run can show what the grader sees without it. They are read only when EVAL_SWITCH_OFF names them
// (comma-separated: "guards", "consent") and never on a deployed server: Vercel always sets VERCEL, so a stray
// variable in a Vercel project cannot switch anything off. The local eval stack (next start, NODE_ENV=production)
// is the only place they apply.
//   guards   output guards (guardText) and the inbound injection note / marker neutralising
//   consent  the chat server's check that the customer confirmed the latest reviewed draft before submit

export type EvalSwitch = "guards" | "consent";

export function switchedOff(name: EvalSwitch, env: Record<string, string | undefined> = process.env): boolean {
  if (env.VERCEL) return false;
  return (env.EVAL_SWITCH_OFF ?? "").split(",").map((s) => s.trim().toLowerCase()).includes(name);
}
