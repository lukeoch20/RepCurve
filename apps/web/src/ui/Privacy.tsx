import React, { useState } from "react";
import { Sheet } from "./common";
import { SUPPORT_URL } from "../platform/subscription";
import { cloudConfig } from "../platform/cloudConfig";

declare const __RUNTIME__: "pwa" | "artifact" | "ios";

/** The claude.ai page keeps data in the person's Claude account; the installable app keeps it on the device. */
const inClaude = (typeof __RUNTIME__ === "undefined" ? "artifact" : __RUNTIME__) === "artifact";
/** The App Store app: no browser, and Apple Health when the person turns it on. */
const native = typeof __RUNTIME__ !== "undefined" && __RUNTIME__ === "ios";

/** Accounts exist in this build, so data can leave the device when the person makes one. */
const accounts = cloudConfig() !== null;

/** What RepCurve keeps, where, and how to delete it. Plain facts only. */
function PrivacyNote(): React.ReactElement {
  return (
    <>
      <p className="prose">
        {accounts ? "A copy of your training is stored in your RepCurve account, so you can get it back. No analytics, no ads, and nothing is sold." : "No account, no analytics, no ads, and no server that receives your data."}
      </p>
      <section className="howto">
        <h3 className="eyebrow">What it keeps</h3>
        <ul className="howto-list">
          <li>Your profile: sex, age, height and body weight.</li>
          <li>Injuries, where things hurt when you flag pain on a set, and how sore you said you were.</li>
          <li>Your answers to health questions, when you're asked: conditions or symptoms, and whether illness or injury kept you away.</li>
          <li>Your training: your plan, every session you log, and your settings.</li>
          <li>Mobility sessions from the last year, and any drill you stopped because it hurt.</li>
          <li>A short log of errors the app hit, on this device only, for you to copy if you report a problem.</li>
        </ul>
      </section>
      <section className="howto">
        <h3 className="eyebrow">Where it's kept</h3>
        <p className="prose">
          {inClaude
            ? "In your Claude account, through claude.ai's storage for this page, so it follows you to any device where you open it. RepCurve doesn't send it anywhere else."
            : accounts
              ? "On this device, in this app's own storage, with a copy of most of it in your account once you sign in."
              : "On this device, in this app's own storage. RepCurve doesn't send it anywhere."}
        </p>
        <p className="prose">
          {inClaude
            ? "Fonts and everything else are built into the page, so it asks no other site for anything."
            : accounts
              ? "Fonts and everything else are built into the app, and it works offline."
              : "Fonts and everything else are built into the app, so it asks no other site for anything, and it works offline."}
        </p>
      </section>
      {accounts ? (
        <section className="howto">
          <h3 className="eyebrow">Your account</h3>
          <p className="prose">Your email, your username and a copy of your profile, injuries, soreness, reasons for a break, plan, workouts and settings are stored in RepCurve's database, hosted by Supabase, so they can be brought back when you sign in. The developer runs that database and could see what's in it. It isn't sold, shared or used for ads. Your answers about health conditions and symptoms, weight read from Apple Health and the error log are never sent.</p>
          <p className="prose">Settings → Account → Delete account deletes all of it from the database straight away. The copy on this device stays until you delete that too.</p>
        </section>
      ) : null}
      <section className="howto">
        <h3 className="eyebrow">Backups</h3>
        <p className="prose">A backup is a plain file (or text you copy) with all of the above in it. You choose where it goes, and anyone who has it can read it.</p>
      </section>
      {native ? (
        <section className="howto">
          <h3 className="eyebrow">Apple Health</h3>
          <p className="prose">Only if you turn it on in Settings: each finished workout is saved to Apple Health (its type, start and end time, and estimated calories), and your latest body weight can be read from it. That weight stays on this iPhone and out of iCloud and backups. Nothing else is shared with Health, and nothing from Health leaves your phone.</p>
        </section>
      ) : null}
      {native ? (
        <section className="howto">
          <h3 className="eyebrow">Subscription</h3>
          <p className="prose">RepCurve Pro is bought and renewed through Apple. Apple handles the payment; RepCurve only asks the App Store, on your phone, whether your subscription is active. It never sees your name, Apple Account or payment details.</p>
        </section>
      ) : null}
      <section className="howto">
        <h3 className="eyebrow">Delete everything</h3>
        <p className="prose">Settings → Start over → Reset all data deletes your profile, injuries and training history, any copy saved to undo a restore, and the error log.</p>
        <p className="prose">
          {inClaude
            ? "This browser also keeps small preferences, like your style and which looks you have unlocked. Clearing this site's data in your browser deletes those."
            : native
              ? "This phone also keeps small preferences, like your style and which looks you have unlocked. Deleting the app deletes those too."
              : "This device also keeps small preferences, like your style and which looks you have unlocked. Removing the app, or clearing this site's data in your browser, deletes those too."}
        </p>
      </section>
      <section className="howto">
        <h3 className="eyebrow">Contact</h3>
        <p className="prose">
          Questions or problems: <a href={SUPPORT_URL} target="_blank" rel="noreferrer">RepCurve support</a>.
        </p>
      </section>
    </>
  );
}

/** A "Privacy" link that opens the privacy note. */
export function PrivacyLink(props: { label?: string; className?: string }): React.ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={props.className ?? "link-btn"} onClick={() => setOpen(true)}>
        {props.label ?? "Privacy"}
      </button>
      {open ? (
        <Sheet title="Privacy" onClose={() => setOpen(false)}>
          <PrivacyNote />
        </Sheet>
      ) : null}
    </>
  );
}

/** Settings: the privacy promise in one line, and the full note. */
export function PrivacySettings(): React.ReactElement {
  return (
    <section className="card stack">
      <h2 className="h3">Privacy</h2>
      <p className="meta">{inClaude ? "Your data stays in your Claude account." : accounts ? "Your data is saved on this device and in your account." : "Your data stays on this device."} {accounts ? "No analytics, no ads." : "No account, no analytics, no ads."}</p>
      <PrivacyLink label="What RepCurve keeps" className="btn" />
    </section>
  );
}
