import React, { useEffect, useState } from "react";
import type { ShareCard } from "../model/share";
import { APP_NAME } from "../platform/channel";
import { canShareFile, shareOrSaveFile } from "../platform/download";
import logoNightUrl from "../assets/brand/RepCurve-Night.svg";
import logoUrl from "../assets/brand/RepCurve.svg";
import { Icon, Sheet } from "./common";

const SIZE = 1080;

/** The current look's colours and fonts, read from the page so the card wears whatever look is on. */
function lookTokens() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    bg: v("--bg", "#fcf5e5"),
    card: v("--card", "#fffcf2"),
    ink: v("--ink", "#132938"),
    muted: v("--muted", "#52606a"),
    line: v("--line", "#dbd2c0"),
    gold: v("--gold", "#ffbd21"),
    chart: css.getPropertyValue("--accent").trim() || "#bb3322",
    slant: v("--slant", "normal"),
    display: v("--font-display", "Georgia, serif"),
    body: v("--font-body", "system-ui, sans-serif"),
  };
}

/** The wordmark in the ink that suits the look, or null if it can't be drawn. */
async function wordmark(): Promise<HTMLImageElement | null> {
  const set = document.documentElement.dataset["theme"];
  const dark = set ? set === "dark" : window.matchMedia?.("(prefers-color-scheme: dark)").matches === true;
  const img = new Image();
  img.src = dark ? logoNightUrl : logoUrl;
  try {
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draws the card: the wordmark, the curve or weekly bars, and the totals. */
export function drawShareCard(card: ShareCard, canvas: HTMLCanvasElement, logo: HTMLImageElement | null = null): void {
  const t = lookTokens();
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const pad = 60;
  const inner = SIZE - pad * 2;
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // The card, on a hard ink shadow like the gold cards in the app.
  ctx.fillStyle = t.ink;
  roundRect(ctx, pad, pad + 14, inner, inner, 44);
  ctx.fill();
  roundRect(ctx, pad, pad, inner, inner, 44);
  ctx.fillStyle = t.card;
  ctx.fill();
  ctx.strokeStyle = t.ink;
  ctx.lineWidth = 5;
  ctx.stroke();

  // The wordmark, or the name in words if the picture couldn't load.
  if (logo) ctx.drawImage(logo, pad + 56, pad + 46, 400, (400 * 153) / 576);
  else {
    ctx.fillStyle = t.ink;
    ctx.font = `${t.slant} 700 64px ${t.display}`;
    ctx.textBaseline = "middle";
    ctx.fillText(APP_NAME, pad + 60, pad + 96);
  }

  const left = pad + 60;
  const right = SIZE - pad - 60;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = t.ink;
  ctx.font = `700 46px ${t.body}`;
  ctx.fillText(card.heading, left, pad + 230, right - left - 260);
  ctx.fillStyle = t.muted;
  ctx.font = `400 34px ${t.body}`;
  ctx.fillText(card.subheading, left, pad + 285, right - left);
  if (card.big) {
    ctx.fillStyle = t.chart;
    ctx.font = `${t.slant} 700 116px ${t.display}`;
    ctx.textAlign = "right";
    ctx.fillText(card.big, right, pad + 225);
    ctx.textAlign = "left";
  }

  // The chart.
  const top = pad + 340;
  const bottom = pad + 690;
  ctx.strokeStyle = t.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  ctx.lineTo(right, bottom);
  ctx.stroke();
  if (card.line && card.line.length > 0) {
    const lo = Math.min(...card.line);
    const hi = Math.max(...card.line);
    const span = hi - lo || 1;
    const x = (i: number) => (card.line!.length === 1 ? (left + right) / 2 : left + ((right - left) * i) / (card.line!.length - 1));
    const y = (v: number) => (hi === lo ? (top + bottom) / 2 : bottom - 20 - ((bottom - top - 40) * (v - lo)) / span);
    ctx.beginPath();
    card.line.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
    ctx.lineTo(x(card.line.length - 1), bottom);
    ctx.lineTo(x(0), bottom);
    ctx.closePath();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = t.gold;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    card.line.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
    ctx.strokeStyle = t.chart;
    ctx.lineWidth = 9;
    ctx.lineJoin = "round";
    ctx.stroke();
    const last = card.line.length - 1;
    ctx.beginPath();
    ctx.arc(x(last), y(card.line[last]!), 16, 0, Math.PI * 2);
    ctx.fillStyle = t.ink;
    ctx.fill();
  } else if (card.bars && card.bars.length > 0) {
    const max = Math.max(1, ...card.bars);
    const slot = (right - left) / card.bars.length;
    ctx.fillStyle = t.chart;
    card.bars.forEach((n, i) => {
      const h = ((bottom - top - 20) * n) / max;
      if (h > 0) ctx.fillRect(left + i * slot + slot * 0.15, bottom - h, slot * 0.7, h);
    });
  }

  // The totals.
  const col = (right - left) / card.stats.length;
  card.stats.forEach((s, i) => {
    ctx.fillStyle = t.ink;
    ctx.font = `${t.slant} 700 84px ${t.display}`;
    ctx.fillText(s.value, left + i * col, pad + 810, col - 20);
    ctx.fillStyle = t.muted;
    ctx.font = `400 32px ${t.body}`;
    ctx.fillText(s.label, left + i * col, pad + 860, col - 20);
  });
}

/** Waits (briefly) for the look's fonts, so the card isn't drawn in a fallback. */
async function fontsReady(): Promise<void> {
  try {
    const t = lookTokens();
    await Promise.race([
      Promise.all([document.fonts.load(`${t.slant} 700 56px ${t.display}`, APP_NAME), document.fonts.load(`700 72px ${t.body}`, "0123456789")]),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  } catch {
    // draw with what's there
  }
}

/** The card as a PNG file. */
export async function shareCardFile(card: ShareCard): Promise<File | null> {
  await fontsReady();
  const canvas = document.createElement("canvas");
  drawShareCard(card, canvas, await wordmark());
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  return blob ? new File([blob], `repcurve-progress-${new Date().toISOString().slice(0, 10)}.png`, { type: "image/png" }) : null;
}

/** The card ready to share: a preview, then the share sheet (or a download) from a tap. */
export function ShareSheet(props: { card: ShareCard; onClose: () => void }): React.ReactElement {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    let made: string | null = null;
    void shareCardFile(props.card).then((f) => {
      if (gone) return;
      if (!f) {
        setMsg("Couldn't make the picture on this device.");
        return;
      }
      made = URL.createObjectURL(f);
      setFile(f);
      setUrl(made);
    });
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [props.card]);
  const share = async () => {
    if (!file) return;
    const r = await shareOrSaveFile(file, `My ${APP_NAME} progress`);
    if (r === "downloaded") setMsg("Picture saved to your downloads.");
    else if (r === "failed") setMsg("Couldn't share it here. Press and hold the picture to save it.");
    else if (r === "saved") props.onClose();
  };
  return (
    <Sheet title="Share your progress" onClose={props.onClose}>
      {url ? <img className="share-preview" src={url} alt={`${props.card.heading}: ${props.card.subheading}${props.card.big ? `, ${props.card.big}` : ""}`} /> : <p className="meta">Making the picture…</p>}
      <p className="meta small">Just the numbers you see here: nothing else about you.</p>
      {msg ? <p className="meta small" role="status">{msg}</p> : null}
      <div className="dock">
        <button type="button" className="btn primary" disabled={!file} onClick={() => void share()}>
          {file && canShareFile(file) ? "Share" : "Save picture"}
          <Icon name="share" size={19} />
        </button>
      </div>
    </Sheet>
  );
}
