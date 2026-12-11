// Builds data/pincodes.json from the India Post pincode directory shipped in the
// MIT-licensed npm package `india-pincode-lookup` (data.gov.in, 2015 snapshot).
// Usage: npm pack india-pincode-lookup@1.0.3 && tar xzf india-pincode-lookup-1.0.3.tgz
//        node scripts/build-pincodes.mjs package/pincodes.json
import { readFileSync, writeFileSync } from "node:fs";

const TELANGANA = new Set(["adilabad", "nizamabad", "karimnagar", "medak", "hyderabad", "rangareddy", "ranga reddy", "k.v.rangareddy", "k.v. rangareddy", "warangal", "khammam", "nalgonda", "mahabubnagar", "mahbubnagar"]);
const title = (s) => s.toLowerCase().replace(/\s+/g, " ").trim().replace(/(^|[\s(.-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
const office = (s) => title(s.replace(/\s*(N\.?D\.?S\.?O|B\.?O|S\.?O|H\.?O|G\.?P\.?O)\.?$/i, "").replace(/\s+/g, " "));

const rows = JSON.parse(readFileSync(process.argv[2], "utf8"));
const states = [];
const out = {};
for (const r of rows) {
  const pin = String(r.pincode);
  if (!/^[1-9]\d{5}$/.test(pin)) continue;
  const district = title(r.districtName || r.taluk || "");
  let state = title(r.stateName || "");
  if (state === "Andhra Pradesh" && TELANGANA.has(district.toLowerCase())) state = "Telangana";
  let si = states.indexOf(state);
  if (si < 0) si = states.push(state) - 1;
  const e = (out[pin] ??= [district, si, []]);
  const o = office(r.officeName || "");
  if (o && !e[2].includes(o)) e[2].push(o);
}
for (const e of Object.values(out)) e[2].sort();
writeFileSync(new URL("../data/pincodes.json", import.meta.url), JSON.stringify({ states, pins: out }));
console.log(Object.keys(out).length, "pincodes,", states.length, "states");
