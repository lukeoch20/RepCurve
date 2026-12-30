#!/usr/bin/env node
// Keeps one RepCurve build installable in TestFlight: the newest. Waits until the given build has
// finished processing at Apple, makes sure every internal tester group can install it, then expires
// every build uploaded before it, so testers can't install an older one (Luke, 30 Dec 2026).
// Expiring is permanent. Builds attached to an App Store version that is in review, waiting for
// release or live are never touched.
//
// Run by .github/workflows/ios.yml after each upload, and by hand from that workflow's "retire_only".
//
// Environment:
//   ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8   the API key (the .p8 text, with or without BEGIN/END lines)
//   KEEP           build number to keep (e.g. 42), or "latest" for the newest upload
//   WAIT_MINUTES   how long to wait for it to finish processing (default 45)
//   DRY_RUN        "true" to report without changing anything
// Node 22, no dependencies.

import { createPrivateKey, sign } from "node:crypto";
import { appendFileSync } from "node:fs";

const BUNDLE_ID = "com.repcurve.app";
const env = (k, d = "") => (process.env[k] ?? "").trim() || d;
const DRY = env("DRY_RUN") === "true";
const API = "https://api.appstoreconnect.apple.com";
// App Store version states whose build must stay as it is.
const PROTECTED_STATES = new Set([
  "WAITING_FOR_REVIEW", "IN_REVIEW", "PENDING_DEVELOPER_RELEASE", "PENDING_APPLE_RELEASE",
  "PROCESSING_FOR_APP_STORE", "PROCESSING_FOR_DISTRIBUTION", "READY_FOR_SALE", "READY_FOR_DISTRIBUTION",
  "ACCEPTED", "READY_FOR_REVIEW",
]);

function token() {
  const id = env("ASC_KEY_ID").replace(/\s/g, "");
  const issuer = env("ASC_ISSUER_ID").replace(/\s/g, "");
  let p8 = process.env.ASC_KEY_P8 ?? "";
  if (!id || !issuer || !p8.trim()) throw new Error("ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_P8 must all be set");
  p8 = p8.replace(/\r/g, "").trim();
  if (!p8.includes("BEGIN")) {
    const body = p8.replace(/\s/g, "");
    p8 = `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g).join("\n")}\n-----END PRIVATE KEY-----\n`;
  }
  const key = createPrivateKey(p8);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", kid: id, typ: "JWT" });
  const claims = b64({ iss: issuer, iat: now, exp: now + 15 * 60, aud: "appstoreconnect-v1" });
  const sig = sign("sha256", Buffer.from(`${head}.${claims}`), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `${head}.${claims}.${sig}`;
}

let jwt;
let jwtAt = 0;
async function call(method, path, body) {
  if (!jwt || Date.now() - jwtAt > 10 * 60_000) { jwt = token(); jwtAt = Date.now(); }
  const write = method !== "GET";
  if (write && DRY) { console.log(`  (dry run) ${method} ${path}`); return { data: {} }; }
  const res = await fetch(path.startsWith("http") ? path : API + path, {
    method,
    headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const errs = (json.errors ?? []).map((e) => `${e.code}: ${e.title} ${e.detail ?? ""}`.trim()).join("; ");
    const err = new Error(`${method} ${path.split("?")[0]} → ${res.status} ${errs || text.slice(0, 300)}`);
    err.status = res.status;
    err.errors = json.errors ?? [];
    throw err;
  }
  return json;
}
const get = (p) => call("GET", p);
const lines = [];
const say = (m) => { console.log(m); lines.push(m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function builds(appId) {
  const res = await get(`/v1/builds?filter[app]=${appId}&sort=-uploadedDate&limit=200&include=preReleaseVersion&fields[builds]=version,uploadedDate,processingState,expired,preReleaseVersion&fields[preReleaseVersions]=version`);
  const pre = new Map((res.included ?? []).map((p) => [p.id, p.attributes.version]));
  return res.data.map((b) => ({
    id: b.id,
    number: b.attributes.version,
    version: pre.get(b.relationships?.preReleaseVersion?.data?.id) ?? "?",
    uploaded: b.attributes.uploadedDate,
    state: b.attributes.processingState,
    expired: b.attributes.expired,
  }));
}

const label = (b) => `${b.version} (${b.number})`;

async function main() {
  const want = env("KEEP", "latest");
  const waitMs = Number(env("WAIT_MINUTES", "45")) * 60_000;
  if (DRY) say("Dry run: nothing will change.");
  const app = (await get(`/v1/apps?filter[bundleId]=${BUNDLE_ID}&limit=1`)).data[0];
  if (!app) throw new Error(`No app with bundle id ${BUNDLE_ID}`);

  // 1. Wait for the build to keep to finish processing.
  const start = Date.now();
  let keep;
  for (;;) {
    const all = await builds(app.id);
    keep = want === "latest" ? all[0] : all.find((b) => b.number === want);
    if (keep?.state === "VALID") break;
    if (keep && ["FAILED", "INVALID"].includes(keep.state)) throw new Error(`Build ${label(keep)} is ${keep.state} at Apple; no build was expired`);
    if (Date.now() - start > waitMs) throw new Error(`Build ${want} was not ready after ${waitMs / 60_000} min (${keep ? keep.state : "not found yet"}); no build was expired`);
    console.log(`Waiting for build ${want}: ${keep ? keep.state : "not listed yet"}`);
    await sleep(60_000);
  }
  if (keep.expired) throw new Error(`Build ${label(keep)} is itself expired; no build was expired`);
  say(`Keeping ${label(keep)}, uploaded ${keep.uploaded}.`);

  // 2. Every internal tester group can install it.
  const groups = (await get(`/v1/apps/${app.id}/betaGroups?limit=50&fields[betaGroups]=name,isInternalGroup,hasAccessToAllBuilds`)).data;
  for (const g of groups.filter((g) => g.attributes.isInternalGroup)) {
    if (g.attributes.hasAccessToAllBuilds) {
      say(`Tester group "${g.attributes.name}" gets every build automatically.`);
      continue;
    }
    await call("POST", `/v1/betaGroups/${g.id}/relationships/builds`, { data: [{ type: "builds", id: keep.id }] });
    say(`Added ${label(keep)} to tester group "${g.attributes.name}".`);
  }
  if (!groups.some((g) => g.attributes.isInternalGroup)) say("::warning::No internal tester group exists, so nobody can install builds yet.");

  // 3. Expire every older build, except one an App Store version depends on.
  const versions = (await get(`/v1/apps/${app.id}/appStoreVersions?limit=50&include=build&fields[appStoreVersions]=versionString,appVersionState,appStoreState,build`)).data;
  const protectedIds = new Map();
  for (const v of versions) {
    const state = v.attributes.appVersionState ?? v.attributes.appStoreState;
    const id = v.relationships?.build?.data?.id;
    if (id && PROTECTED_STATES.has(state)) protectedIds.set(id, `${v.attributes.versionString} ${state}`);
  }
  const older = (await builds(app.id)).filter((b) => b.id !== keep.id && !b.expired && Date.parse(b.uploaded) < Date.parse(keep.uploaded));
  let n = 0;
  for (const b of older) {
    if (protectedIds.has(b.id)) { say(`Left ${label(b)}: App Store version ${protectedIds.get(b.id)} uses it.`); continue; }
    await call("PATCH", `/v1/builds/${b.id}`, { data: { type: "builds", id: b.id, attributes: { expired: true } } });
    say(`Expired ${label(b)}.`);
    n++;
  }
  say(n || older.length ? `${n} older build(s) expired; ${label(keep)} is the one TestFlight offers.` : `No older builds to expire; ${label(keep)} is the one TestFlight offers.`);
}

function report() {
  const summary = ["## TestFlight builds", "", ...lines.map((l) => `- ${l}`)].join("\n");
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}

main().then(report, (e) => { console.log(`::error::${e.message}`); lines.push(`Failed: ${e.message}`); report(); process.exitCode = 1; });
