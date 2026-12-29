#!/usr/bin/env node
// Fills in RepCurve's App Store Connect listing through the App Store Connect API, so nobody needs
// a Mac or a browser for it. Run by .github/workflows/app-store-listing.yml.
//
// Source of truth: listing.md, review-notes.md and screenshots/ in this folder. The answers in
// age-rating.md are written out below because they are yes/no choices, not text.
//
// What the API can't do: the App Privacy questionnaire ("Data Not Collected", privacy-answers.md).
// That one is done once in App Store Connect on the web (it works in Safari on an iPhone).
//
// Environment:
//   ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8   the API key (the .p8 text, with or without BEGIN/END lines)
//   BUILD          build number to attach, or "latest" for the newest processed 1.0 build
//   RELEASE        AFTER_APPROVAL (go live once approved) or MANUAL
//   SUBMIT         "true" to submit for review at the end, after everything else succeeded
//   DRY_RUN        "true" to read and report without changing anything
//   CONTACT_FIRST, CONTACT_LAST, CONTACT_PHONE, CONTACT_EMAIL   review contact; left as is when empty
//   SIGN_IN        "keep" (default) leaves App Review's sign-in setting and demo account as they are
//                  (Luke types the demo account into App Store Connect; it never goes in the repo);
//                  "not_required" says the app needs no sign-in
// Node 22, no dependencies.

import { createHash, createPrivateKey, sign } from "node:crypto";
import { appendFileSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const BUNDLE_ID = "com.repcurve.app";
const VERSION = "1.0";
const LOCALE = "en-US";
const env = (k, d = "") => (process.env[k] ?? "").trim() || d;
const DRY = env("DRY_RUN") === "true";
const API = "https://api.appstoreconnect.apple.com";

// ---------- listing text, read from the markdown in this folder ----------

/** The blockquote right after the line that starts with `label`, with "> " stripped. */
export function quoteAfter(md, label) {
  const lines = md.split("\n");
  let i = lines.findIndex((l) => l.startsWith(label));
  if (i < 0) throw new Error(`No "${label}" in the listing files`);
  i++;
  while (i < lines.length && !lines[i].startsWith(">")) i++;
  const out = [];
  while (i < lines.length && lines[i].startsWith(">")) out.push(lines[i++].replace(/^> ?/, ""));
  return out.join("\n").trim();
}

/** The first `code` span on the line that starts with `label`. */
export function codeOn(md, label) {
  const line = md.split("\n").find((l) => l.startsWith(label));
  const m = line?.match(/`([^`]+)`/);
  if (!m) throw new Error(`No value for "${label}"`);
  return m[1];
}

export function listing(dir = HERE) {
  const md = readFileSync(join(dir, "listing.md"), "utf8");
  const notes = readFileSync(join(dir, "review-notes.md"), "utf8");
  const url = (label) => md.split("\n").find((l) => l.startsWith(label))?.match(/https:\/\/\S+/)?.[0];
  const l = {
    subtitle: codeOn(md, "**Subtitle**"),
    promotionalText: quoteAfter(md, "**Promotional text**"),
    keywords: codeOn(md, "`gym,"),
    description: quoteAfter(md, "**Description**"),
    copyright: codeOn(md, "**Copyright:**"),
    supportUrl: url("**Support URL:**"),
    marketingUrl: url("**Marketing URL**"),
    privacyPolicyUrl: url("**Privacy Policy URL:**"),
    notes: quoteAfter(notes, "**Notes**"),
  };
  const limits = { subtitle: 30, promotionalText: 170, keywords: 100, description: 4000, notes: 4000 };
  for (const [k, max] of Object.entries(limits)) {
    if (l[k].length > max) throw new Error(`${k} is ${l[k].length} characters; App Store Connect allows ${max}`);
  }
  for (const k of ["supportUrl", "marketingUrl", "privacyPolicyUrl"]) if (!l[k]) throw new Error(`No ${k} in listing.md`);
  return l;
}

// age-rating.md, as API values. Health or wellness topics is the only yes.
const AGE_RATING = {
  alcoholTobaccoOrDrugUseOrReferences: "NONE",
  contests: "NONE",
  gamblingSimulated: "NONE",
  gunsOrOtherWeapons: "NONE",
  horrorOrFearThemes: "NONE",
  matureOrSuggestiveThemes: "NONE",
  medicalOrTreatmentInformation: "NONE",
  profanityOrCrudeHumor: "NONE",
  sexualContentGraphicAndNudity: "NONE",
  sexualContentOrNudity: "NONE",
  violenceCartoonOrFantasy: "NONE",
  violenceRealistic: "NONE",
  violenceRealisticProlongedGraphicOrSadistic: "NONE",
  advertising: false,
  ageAssurance: false,
  datingAndRelationships: false,
  gambling: false,
  healthOrWellnessTopics: true,
  lootBox: false,
  messagingAndChat: false,
  parentalControls: false,
  sharedLocation: false,
  socialMedia: false,
  unrestrictedWebAccess: false,
  userGeneratedContent: false,
  kidsAgeBand: null,
};

// ---------- API plumbing ----------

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
const patch = (type, id, attributes, relationships) =>
  call("PATCH", `/v1/${type}/${id}`, { data: { type, id, ...(attributes ? { attributes } : {}), ...(relationships ? { relationships } : {}) } });

const done = [];
const todo = [];
const step = (msg) => { console.log(`✓ ${msg}`); done.push(msg); };
const warn = (msg) => { console.log(`::warning::${msg}`); todo.push(msg); };

// ---------- the steps ----------

async function main() {
  const l = listing();
  console.log(DRY ? "Dry run: nothing will change.\n" : "");

  const app = (await get(`/v1/apps?filter[bundleId]=${BUNDLE_ID}&limit=1`)).data[0];
  if (!app) throw new Error(`No app with bundle id ${BUNDLE_ID} in App Store Connect`);
  console.log(`App: ${app.attributes.name} (${app.id})`);

  if (app.attributes.contentRightsDeclaration !== "DOES_NOT_USE_THIRD_PARTY_CONTENT") {
    await patch("apps", app.id, { contentRightsDeclaration: "DOES_NOT_USE_THIRD_PARTY_CONTENT" });
  }
  step("Content rights: no third-party content");

  // App Information (the editable one, not a live version's)
  const infos = (await get(`/v1/apps/${app.id}/appInfos`)).data;
  const info = infos.find((i) => !["READY_FOR_DISTRIBUTION", "READY_FOR_SALE"].includes(i.attributes.appStoreState ?? i.attributes.state)) ?? infos[0];
  await patch("appInfos", info.id, undefined, { primaryCategory: { data: { type: "appCategories", id: "HEALTH_AND_FITNESS" } } });
  step("Category: Health & Fitness");

  const infoLocs = (await get(`/v1/appInfos/${info.id}/appInfoLocalizations`)).data;
  const infoLoc = infoLocs.find((x) => x.attributes.locale === LOCALE) ?? infoLocs[0];
  await patch("appInfoLocalizations", infoLoc.id, { subtitle: l.subtitle, privacyPolicyUrl: l.privacyPolicyUrl });
  step(`Subtitle and privacy policy URL (name stays "${infoLoc.attributes.name}")`);

  const rating = (await get(`/v1/appInfos/${info.id}/ageRatingDeclaration`)).data;
  await patch("ageRatingDeclarations", rating.id, AGE_RATING);
  try {
    await patch("ageRatingDeclarations", rating.id, { ageRatingOverrideV2: "THIRTEEN_PLUS" });
    step("Age rating answered (only Health or Wellness Topics is yes), set to 13+");
  } catch (e) {
    step("Age rating answered (only Health or Wellness Topics is yes)");
    warn(`Couldn't set the 13+ override, so Apple's own rating stands: ${e.message}`);
  }

  // Version 1.0
  const versions = (await get(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=20`)).data;
  const version = versions.find((v) => v.attributes.versionString === VERSION);
  if (!version) throw new Error(`No iOS version ${VERSION} in App Store Connect`);
  const vstate = version.attributes.appVersionState ?? version.attributes.appStoreState;
  console.log(`Version ${VERSION}: ${vstate}`);
  const editable = ["PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "READY_FOR_REVIEW", "INVALID_BINARY"].includes(vstate);
  if (!editable) {
    warn(`Version ${VERSION} is "${vstate}", so its page can't be edited now. Nothing else was changed.`);
    return report();
  }
  const release = env("RELEASE", "AFTER_APPROVAL");
  await patch("appStoreVersions", version.id, { copyright: l.copyright, releaseType: release });
  step(`Copyright "${l.copyright}", release: ${release === "AFTER_APPROVAL" ? "automatically once approved" : "manually"}`);

  const vlocs = (await get(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`)).data;
  const vloc = vlocs.find((x) => x.attributes.locale === LOCALE) ?? vlocs[0];
  await patch("appStoreVersionLocalizations", vloc.id, {
    description: l.description,
    keywords: l.keywords,
    promotionalText: l.promotionalText,
    supportUrl: l.supportUrl,
    marketingUrl: l.marketingUrl,
  });
  step("Description, keywords, promotional text, support and marketing URLs");

  await attachBuild(app, version);
  await reviewDetail(version, l);
  await screenshots(vloc);
  await availability(app);

  if (env("SUBMIT") === "true") await submit(app, version);
  else step("Not submitted (SUBMIT wasn't true)");
  report();
}

async function attachBuild(app, version) {
  const want = env("BUILD", "latest");
  const q = `/v1/builds?filter[app]=${app.id}&filter[preReleaseVersion.version]=${VERSION}&filter[processingState]=VALID&sort=-uploadedDate&limit=50&fields[builds]=version,uploadedDate,processingState,usesNonExemptEncryption,expired`;
  const builds = (await get(q)).data.filter((b) => !b.attributes.expired);
  const build = want === "latest" ? builds[0] : builds.find((b) => b.attributes.version === want);
  if (!build) {
    const all = (await get(`/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=5&fields[builds]=version,processingState`)).data;
    const seen = all.map((b) => `${b.attributes.version} (${b.attributes.processingState})`).join(", ");
    throw new Error(`Build ${want} isn't processed yet or doesn't exist. Newest builds: ${seen || "none"}`);
  }
  if (build.attributes.usesNonExemptEncryption == null) {
    await patch("builds", build.id, { usesNonExemptEncryption: false });
  }
  await call("PATCH", `/v1/appStoreVersions/${version.id}/relationships/build`, { data: { type: "builds", id: build.id } });
  step(`Build ${build.attributes.version} attached (uploaded ${build.attributes.uploadedDate}); no non-exempt encryption`);
}

async function reviewDetail(version, l) {
  const contact = {
    contactFirstName: env("CONTACT_FIRST"),
    contactLastName: env("CONTACT_LAST"),
    contactPhone: env("CONTACT_PHONE"),
    contactEmail: env("CONTACT_EMAIL"),
  };
  for (const k of Object.keys(contact)) if (!contact[k]) delete contact[k];
  const attrs = { ...contact, notes: l.notes };
  if (env("SIGN_IN", "keep") === "not_required") attrs.demoAccountRequired = false;
  let detail;
  try { detail = (await get(`/v1/appStoreVersions/${version.id}/appStoreReviewDetail`)).data; } catch (e) { if (e.status !== 404) throw e; }
  if (detail) {
    await patch("appStoreReviewDetails", detail.id, attrs);
  } else {
    await call("POST", "/v1/appStoreReviewDetails", {
      data: { type: "appStoreReviewDetails", attributes: attrs, relationships: { appStoreVersion: { data: { type: "appStoreVersions", id: version.id } } } },
    });
  }
  const have = { ...(detail?.attributes ?? {}), ...contact };
  const missing = ["contactFirstName", "contactLastName", "contactPhone", "contactEmail"].filter((k) => !have[k]);
  const signIn = attrs.demoAccountRequired === false ? "sign-in not required" : `sign-in left as is (${detail?.attributes?.demoAccountRequired ? "demo account required" : "not required"})`;
  step(`Review notes, ${signIn}${Object.keys(contact).length ? ", review contact" : ""}`);
  if (missing.length) warn(`Review contact still missing: ${missing.join(", ")}`);
}

async function screenshots(vloc) {
  const dir = join(HERE, "screenshots");
  const files = readdirSync(dir).filter((f) => /^\d\d-.*\.png$/.test(f)).sort();
  const sets = (await get(`/v1/appStoreVersionLocalizations/${vloc.id}/appScreenshotSets`)).data;
  let set = sets.find((s) => s.attributes.screenshotDisplayType === "APP_IPHONE_67");
  if (!set) {
    set = (await call("POST", "/v1/appScreenshotSets", {
      data: { type: "appScreenshotSets", attributes: { screenshotDisplayType: "APP_IPHONE_67" }, relationships: { appStoreVersionLocalization: { data: { type: "appStoreVersionLocalizations", id: vloc.id } } } },
    })).data;
  }
  if (DRY) { step(`Screenshots: would replace the 6.9" set with ${files.join(", ")}`); return; }
  const old = (await get(`/v1/appScreenshotSets/${set.id}/appScreenshots`)).data;
  for (const s of old) await call("DELETE", `/v1/appScreenshots/${s.id}`);
  const ids = [];
  for (const f of files) {
    const bytes = readFileSync(join(dir, f));
    const shot = (await call("POST", "/v1/appScreenshots", {
      data: { type: "appScreenshots", attributes: { fileName: f, fileSize: statSync(join(dir, f)).size }, relationships: { appScreenshotSet: { data: { type: "appScreenshotSets", id: set.id } } } },
    })).data;
    for (const op of shot.attributes.uploadOperations) {
      const headers = Object.fromEntries((op.requestHeaders ?? []).map((h) => [h.name, h.value]));
      const r = await fetch(op.url, { method: op.method, headers, body: bytes.subarray(op.offset, op.offset + op.length) });
      if (!r.ok) throw new Error(`Uploading ${f} failed: ${r.status}`);
    }
    await patch("appScreenshots", shot.id, { uploaded: true, sourceFileChecksum: createHash("md5").update(bytes).digest("hex") });
    ids.push(shot.id);
  }
  await call("PATCH", `/v1/appScreenshotSets/${set.id}/relationships/appScreenshots`, { data: ids.map((id) => ({ type: "appScreenshots", id })) });
  // Apple processes uploads in the background; wait until each is done or failed.
  for (let i = 0; i < 30; i++) {
    const states = await Promise.all(ids.map(async (id) => (await get(`/v1/appScreenshots/${id}`)).data.attributes.assetDeliveryState));
    const failed = states.filter((s) => s?.state === "FAILED");
    if (failed.length) throw new Error(`Apple rejected a screenshot: ${JSON.stringify(failed[0].errors)}`);
    if (states.every((s) => s?.state === "COMPLETE")) break;
    await new Promise((r) => setTimeout(r, 5000));
  }
  step(`Screenshots: replaced the 6.9" iPhone set with ${files.length} (${files.join(", ")})`);
}

async function availability(app) {
  try {
    const avail = (await get(`/v1/apps/${app.id}/appAvailabilityV2`)).data;
    const list = (await get(`/v2/appAvailabilities/${avail.id}/territoryAvailabilities?include=territory&limit=200`)).data;
    const names = list.filter((t) => t.attributes.available).map((t) => t.relationships?.territory?.data?.id ?? t.id);
    step(`Availability (not changed): ${names.length} ${names.length === 1 ? "country" : "countries"} ${names.slice(0, 5).join(", ")}${names.length > 5 ? "…" : ""}`);
    if (names.length !== 1 || names[0] !== "USA") warn("Availability isn't United States only. Change it under Pricing and Availability if that's still the plan.");
  } catch (e) {
    warn(`Couldn't read availability: ${e.message}`);
  }
}

/** Apple's reasons, including the "associated errors" it attaches to a refused review submission. */
function reasons(e) {
  const out = [];
  for (const x of e.errors ?? []) {
    if (x.detail) out.push(x.detail);
    for (const list of Object.values(x.meta?.associatedErrors ?? {})) for (const a of list) out.push(a.detail ?? a.title ?? a.code);
  }
  return [...new Set(out.filter(Boolean))];
}

async function submit(app, version) {
  try {
    const open = (await get(`/v1/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW,UNRESOLVED_ISSUES&limit=5`)).data;
    let sub = open[0];
    if (!sub) {
      sub = (await call("POST", "/v1/reviewSubmissions", { data: { type: "reviewSubmissions", attributes: { platform: "IOS" }, relationships: { app: { data: { type: "apps", id: app.id } } } } })).data;
    }
    const items = (await get(`/v1/reviewSubmissions/${sub.id}/items`)).data;
    if (items.length === 0) {
      await call("POST", "/v1/reviewSubmissionItems", {
        data: { type: "reviewSubmissionItems", relationships: { reviewSubmission: { data: { type: "reviewSubmissions", id: sub.id } }, appStoreVersion: { data: { type: "appStoreVersions", id: version.id } } } },
      });
    }
    await patch("reviewSubmissions", sub.id, { submitted: true });
    step("SUBMITTED FOR REVIEW");
  } catch (e) {
    const why = reasons(e);
    warn(`Apple refused the submission. What it says is missing:\n- ${why.join("\n- ") || e.message}`);
  }
}

function report() {
  const summary = ["## App Store Connect listing", "", ...done.map((d) => `- ✓ ${d}`), ...(todo.length ? ["", "**Still to do:**", ...todo.map((t) => `- ${t}`)] : [])].join("\n");
  console.log(`\n${summary}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  }
  if (todo.some((t) => t.startsWith("Apple refused"))) process.exitCode = 1;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  if (process.argv[2] === "--print") {
    console.log(JSON.stringify(listing(), null, 2));
  } else {
    main().catch((e) => { console.log(`::error::${e.message}`); report(); process.exitCode = 1; });
  }
}
