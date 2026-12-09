/**
 * drc420-state/1 (docs/INDEXING.md §6): record lines, per-block delta, chained state root, and the
 * drc420-checkpoint/1 snapshot text. Same construction as dmaps-state/3: the root is an audit
 * commitment that no rule reads, and a block that changes nothing leaves it unchanged.
 */
import { createHash } from "node:crypto";

export const STATE_VERSION = "drc420-state/1";
export const CHECKPOINT_VERSION = "drc420-checkpoint/1";

const sha256hex = (s) => createHash("sha256").update(s, "utf8").digest("hex");
const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Every consensus record as a Map from record key to its line.
 *
 *   D <source_id>            D <source_id> <deploy_id> <max> <price> <gate> <recipient>
 *   M <source_id> <edition>  M <source_id> <edition> <mint_id>
 *
 * `gate` is `open` or `dogemap`. `recipient` is the lowercase hex scriptPubKey of output 0 of the
 * deploy transaction, or `-` when that script is empty. Numbers are decimal with no leading zeros.
 * The minted count is not a record: it is the number of `M` records for the source.
 */
export function recordLines(state) {
  const m = new Map();
  for (const d of Object.values(state.deploys)) {
    m.set(`D ${d.source}`, `D ${d.source} ${d.deploy_id} ${d.max} ${d.price} ${d.gate} ${d.recipient === "" ? "-" : d.recipient}`);
  }
  for (const x of Object.values(state.mints)) {
    m.set(`M ${x.source} ${x.edition}`, `M ${x.source} ${x.edition} ${x.mint_id}`);
  }
  return m;
}

/** Canonical order: section D then M; D by source id bytewise; M by source id, then edition numerically. */
export function cmpKey(a, b) {
  if (a[0] !== b[0]) return a[0] === "D" ? -1 : 1;
  const fa = a.split(" ");
  const fb = b.split(" ");
  if (a[0] === "D") return cmpStr(fa[1], fb[1]);
  return cmpStr(fa[1], fb[1]) || Number(fa[2]) - Number(fb[2]);
}

/** Delta entries between two record maps: `+<line>` for added or changed, `-<key>` for removed. */
export function delta(before, after) {
  const keys = new Set([...before.keys(), ...after.keys()]);
  const out = [];
  for (const k of [...keys].sort(cmpKey)) {
    const a = before.get(k);
    const b = after.get(k);
    if (a === b) continue;
    out.push(b === undefined ? `-${k}` : `+${b}`);
  }
  return out;
}

/** The root before any block: names the format and the network. Nothing else. */
export function genesisRoot(meta) {
  return sha256hex(`${STATE_VERSION}\nnetwork=${meta.network}\n`);
}

export function deltaText(height, entries) {
  return `height=${height}\n` + entries.map((e) => e + "\n").join("");
}

/** A block with no delta entries leaves the root unchanged. */
export function nextRoot(prev, height, entries) {
  if (entries.length === 0) return prev;
  return sha256hex(prev + "\n" + deltaText(height, entries));
}

/** Full snapshot text (drc420-checkpoint/1) at a height, for audits and bootstrapping comparisons. */
export function encodeCheckpoint(state, meta) {
  const lines = [CHECKPOINT_VERSION, `network=${meta.network}`, `height=${meta.height}`, `root=${meta.root}`];
  const m = recordLines(state);
  for (const k of [...m.keys()].sort(cmpKey)) lines.push(m.get(k));
  return lines.join("\n") + "\n";
}

export const checkpointHash = sha256hex;
