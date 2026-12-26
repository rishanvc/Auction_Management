// Rupees use Indian grouping: 20,00,000 and 20L / 1.5Cr.
const isRupee = (currency) => /^(₹|rs\.?|inr)$/i.test(currency.trim());
const formats = {};
function formatter(currency, compact) {
  const locale = isRupee(currency) ? "en-IN" : "en-US";
  const key = locale + compact;
  formats[key] ??= new Intl.NumberFormat(locale, compact ? { notation: "compact", maximumFractionDigits: 2 } : {});
  return formats[key];
}

function withCurrency(text, currency) {
  if (!currency) return text;
  // "EUR 500" but "€500".
  return /^[A-Za-z]{2,}$/.test(currency) ? `${currency} ${text}` : `${currency}${text}`;
}

export function money(amount, currency = "") {
  if (amount == null) return "—";
  return withCurrency(formatter(currency, false).format(amount), currency);
}

/** What a team paid. Iconic players cost nothing: they came by draw. */
export function paid(player, currency = "", format = money) {
  return player.iconic ? "Iconic" : format(player.sold_price, currency);
}

export function shortMoney(amount, currency = "") {
  if (amount == null) return "—";
  // Small amounts stay exact: "1,990", not "1.99K".
  return withCurrency(formatter(currency, amount >= 100_000).format(amount), currency);
}

const UNITS = { k: 1e3, l: 1e5, lac: 1e5, lakh: 1e5, m: 1e6, mn: 1e6, cr: 1e7, crore: 1e7, b: 1e9, bn: 1e9 };

/** "2.5m" → 2500000, "1,500" → 1500, "" → null, nonsense → NaN. */
export function parseAmount(text) {
  const t = String(text ?? "")
    .trim()
    .toLowerCase()
    .replace(/[,\s_]/g, "")
    .replace(/^[^\da-z.]+/, ""); // a typed currency symbol
  if (!t) return null;
  const match = t.match(/^(\d+(?:\.\d+)?|\.\d+)([a-z]*)$/);
  const unit = match && (match[2] ? UNITS[match[2]] : 1);
  return unit ? Math.round(parseFloat(match[1]) * unit) : NaN;
}

export function initials(name) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)[0] : "")).toUpperCase();
}

/** Black or white, whichever reads better on the given team colour. */
export function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.19 ? "#0a0f1c" : "#ffffff";
}

/** Lightens (amount > 0) or darkens (amount < 0) a #rrggbb colour. */
export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const target = amount < 0 ? 0 : 255;
  const mixed = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
    Math.round(v + (target - v) * Math.abs(amount)).toString(16).padStart(2, "0"),
  );
  return "#" + mixed.join("");
}

export function teamStyle(team) {
  if (!team) return undefined;
  return {
    "--team": team.color,
    "--on-team": textOn(team.color),
    "--team-dark": shade(team.color, -0.55),
    "--team-light": shade(team.color, 0.35),
  };
}

export function downloadCsv(filename, rows) {
  const cell = (value) => {
    let text = value == null ? "" : String(value);
    if (/^[=+\-@]/.test(text)) text = "'" + text; // stop spreadsheets running it as a formula
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const csv = "\ufeff" + rows.map((row) => row.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  link.click();
  URL.revokeObjectURL(url);
}

/** Shrinks a photo in the browser so uploads stay small. */
export async function shrinkImage(file, maxSide = 900) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That file isn't an image this browser can read.");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't process that image."))), "image/jpeg", 0.85),
  );
}

/** plural(1, "player") → "1 player", plural(3, "player") → "3 players". */
export function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
