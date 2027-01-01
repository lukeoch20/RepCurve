import { useLayoutEffect } from "react";

/**
 * During a workout, a second tap on something that closes a pop-up, or one aimed at a pop-up that has
 * just closed by itself, would land on whatever is behind it: "Log set" sits where "Continue" was. For
 * a moment after a pop-up closes, taps land on nothing instead.
 */

/** After a tap that closed something, ms. */
export const SHIELD_MS = 500;
/** After the rest pop-up closes by itself: nobody sees that coming, so a tap already on its way gets longer. */
export const SHIELD_AUTO_MS = 1200;

let guarding = false;
let shield: HTMLDivElement | null = null;
let until = 0;
let timer = 0;

const drop = () => {
  window.clearTimeout(timer);
  shield?.remove();
  shield = null;
  until = 0;
};

/** Take every tap for `ms`, or for as long as an earlier call still asks for. */
export function shieldTaps(ms = SHIELD_MS): void {
  if (!guarding) return;
  const end = performance.now() + ms;
  if (shield && end <= until) return;
  until = end;
  if (!shield) {
    shield = document.createElement("div");
    shield.className = "tap-shield";
    shield.setAttribute("aria-hidden", "true");
    document.body.append(shield);
  }
  window.clearTimeout(timer);
  timer = window.setTimeout(drop, ms);
}

/** Shield taps after pop-ups while this screen is up. */
export function useTapGuard(): void {
  useLayoutEffect(() => {
    guarding = true;
    return () => {
      guarding = false;
      drop();
    };
  }, []);
}
