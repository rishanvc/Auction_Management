// Football-flavoured helpers: position codes, card tiers, short labels.

// Order matters: more specific patterns come first.
const POSITIONS = [
  [/goal ?keeper|keeper|^gk$/, "GK", "GK"],
  [/defensive mid|holding|^cdm$|^dm$/, "CDM", "MID"],
  [/attacking mid|playmaker|^cam$|^am$/, "CAM", "MID"],
  [/wing[- ]?back|^lwb$|^rwb$/, "WB", "DEF"],
  [/centre[- ]?back|center[- ]?back|^cb$/, "CB", "DEF"],
  [/left[- ]?back|^lb$/, "LB", "DEF"],
  [/right[- ]?back|^rb$/, "RB", "DEF"],
  [/full[- ]?back|^fb$/, "FB", "DEF"],
  [/defen[cd]|^def$|sweeper/, "DEF", "DEF"],
  [/left mid|^lm$/, "LM", "MID"],
  [/right mid|^rm$/, "RM", "MID"],
  [/cent(re|er|ral)[- ]?mid|^cm$/, "CM", "MID"],
  [/mid/, "MID", "MID"],
  [/left wing|^lw$/, "LW", "FWD"],
  [/right wing|^rw$/, "RW", "FWD"],
  [/wing/, "W", "FWD"],
  [/striker|^st$/, "ST", "FWD"],
  [/centre[- ]?forward|center[- ]?forward|^cf$/, "CF", "FWD"],
  [/forward|attack|^fw$/, "FW", "FWD"],
];

/** "Attacking midfielder" → { code: "CAM", line: "MID" }. Lines: GK, DEF, MID, FWD, OTHER. */
export function positionInfo(position) {
  const text = (position || "").trim().toLowerCase();
  if (!text) return { code: "", line: "OTHER" };
  for (const [pattern, code, line] of POSITIONS) if (pattern.test(text)) return { code, line };
  const code = text.split(/[\s-]+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
  return { code, line: "OTHER" };
}

/** "auction", "iconic" (goes to a team by draw) or "emergency" (only listed). */
export const playerKind = (player) => (player.iconic ? "iconic" : player.emergency ? "emergency" : "auction");

/** Like FIFA cards: the priciest tenth are "special", then gold, silver, bronze by base price. */
export function cardTiers(all) {
  const players = all.filter((p) => playerKind(p) === "auction");
  const prices = players.map((p) => p.base_price).sort((a, b) => b - a);
  const tiers = Object.fromEntries(all.map((p) => [p.id, p.emergency ? "emergency" : "special"])); // iconic players are always special
  for (const p of players) {
    if (prices[0] === prices.at(-1)) { // everyone starts at the same price
      tiers[p.id] = "gold";
      continue;
    }
    const share = prices.findIndex((v) => v <= p.base_price) / prices.length;
    // A price that many players share is not special.
    const sharedBy = prices.filter((v) => v === p.base_price).length;
    if (share < 0.1 && sharedBy > Math.max(1, prices.length * 0.1)) {
      tiers[p.id] = "gold";
      continue;
    }
    tiers[p.id] = share < 0.1 ? "special" : share < 0.4 ? "gold" : share < 0.7 ? "silver" : "bronze";
  }
  return tiers;
}

const GROUPS = [
  ["GK", "Goalkeepers"],
  ["DEF", "Defenders"],
  ["MID", "Midfielders"],
  ["FWD", "Strikers"],
  ["OTHER", "Position not set"],
];

const KIND_ORDER = ["auction", "iconic", "emergency"];

/** The order players are called in: the numbered ones, then the rest, then those who aren't auctioned. */
function byCallingOrder(a, b) {
  return (
    KIND_ORDER.indexOf(playerKind(a)) - KIND_ORDER.indexOf(playerKind(b)) ||
    (a.turn ?? Infinity) - (b.turn ?? Infinity) ||
    a.id - b.id
  );
}

/** [{ key, label, players }] from the goalkeepers forward, each in calling order, leaving out empty groups. */
export function groupByPosition(players) {
  return GROUPS.map(([key, label]) => ({
    key,
    label,
    players: players.filter((p) => positionInfo(p.position).line === key).sort(byCallingOrder),
  })).filter((group) => group.players.length);
}

/**
 * The big name and the small one above it: "Liam O'Connell" → { first: "Liam", last: "O'Connell" }.
 * A trailing initial stays with the name before it: "Muhammad Sahal T" → "Sahal T".
 */
export function splitName(name) {
  const parts = name.trim().split(/\s+/);
  let from = parts.length - 1;
  while (from > 0 && parts[from].replace(".", "").length === 1) from--;
  return { first: parts.slice(0, from).join(" "), last: parts.slice(from).join(" ") };
}

/** The base price most players have, so a new player starts at the same one. */
export function usualBasePrice(players) {
  const counts = new Map();
  for (const { base_price } of players) counts.set(base_price, (counts.get(base_price) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

/** "Striker · Age 24", leaving out whatever isn't filled in. */
export function playerLine(player) {
  return [player.position, player.age != null && `Age ${player.age}`].filter(Boolean).join(" · ");
}
