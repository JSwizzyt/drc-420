/**
 * Reference DRC-420 state machine over an abstract block log (vectors/indexer-state.json).
 * Normative text: docs/INDEXING.md §4–§5. An event is one inscription with the chain facts an
 * indexer reads from its transaction:
 *
 *   id            inscription id of this inscription
 *   content_type  string or null
 *   body          the complete body (string)
 *   bound         the body is the content-bound (committed) envelope of vin[0], whole in this transaction
 *   op_index      index of the inscription inside its transaction (a real op is 0)
 *   spent         inscription ids carried by this transaction's inputs, at the start of the transaction
 *   spends_title  at least one of those is a canonical ÐMaps title (only read by gated mints)
 *   outputs       [{ script, value }]: lowercase hex scriptPubKey, value in koinu as a decimal string
 *
 * Events are in canonical order (block, transaction, inscription). There is no end-of-block step.
 */
import { parseOp } from "./drc420-codec.mjs";
import { recordLines, delta, nextRoot, genesisRoot } from "./state.mjs";

export function emptyState() {
  return { deploys: {}, mints: {} };
}

/** Number of mints so far for a source (the count of `M` records). */
export function mintedCount(state, source) {
  return state.deploys[source] ? state.deploys[source].minted : 0;
}

/**
 * Apply blocks in order. Returns the final state and, per block, the state, the delta
 * entries, and the state root after the block.
 */
export function applyLog(blocks, meta, start = emptyState()) {
  const state = structuredClone(start);
  let root = genesisRoot(meta);
  const out = [];
  for (const block of blocks) {
    const before = recordLines(state);
    const results = [];
    for (const ev of block.events) results.push(applyEvent(state, ev, block.height));
    const entries = delta(before, recordLines(state));
    root = nextRoot(root, block.height, entries);
    out.push({ height: block.height, state: structuredClone(state), entries, root, results });
  }
  return { state, blocks: out, root };
}

export function applyEvent(state, ev, height) {
  const op = parseOp(ev.body, ev.content_type ?? null);
  if (!op.ok) return { ignored: op.why };
  // Carrier: a deploy or mint is i0 of a single-transaction committed reveal.
  if (ev.bound !== true) return { ignored: "unbound" };
  if ((ev.op_index ?? 0) !== 0) return { ignored: "not_i0" };
  return op.op === "deploy" ? applyDeploy(state, ev, op, height) : applyMint(state, ev, op);
}

/** Output 0's script, or "" if the transaction somehow has none (a real transaction always has one). */
const recipientOf = (ev) => (ev.outputs && ev.outputs[0] ? ev.outputs[0].script : "");

function applyDeploy(state, ev, op, height) {
  // Possession: the source is carried by an input, at the start of the transaction.
  if (!Array.isArray(ev.spent) || !ev.spent.includes(op.id)) return { ignored: "no_source_spend" };
  if (state.deploys[op.id]) return { ignored: "already_deployed" };
  const recipient = recipientOf(ev);
  // A paid deploy needs somewhere the money can go: not empty, not provably unspendable (OP_RETURN).
  if (op.price > 0 && (recipient === "" || recipient.startsWith("6a"))) return { ignored: "bad_recipient" };
  state.deploys[op.id] = {
    source: op.id,
    deploy_id: ev.id,
    max: op.max,
    price: String(op.price),
    gate: op.gate,
    recipient,
    minted: 0,
    height,
  };
  return { ok: true };
}

function applyMint(state, ev, op) {
  const d = state.deploys[op.id];
  if (!d) return { ignored: "no_deploy" };
  if (d.minted >= d.max) return { ignored: "sold_out" };
  if (d.gate === "dogemap" && ev.spends_title !== true) return { ignored: "no_title_spend" };
  const price = BigInt(d.price);
  if (price > 0n) {
    // Every output of THIS transaction that pays the recipient script counts. Values are koinu and can
    // exceed 2^53 in a real transaction, so sum as BigInt.
    let paid = 0n;
    for (const o of ev.outputs ?? []) if (o.script === d.recipient) paid += BigInt(o.value);
    if (paid < price) return { ignored: "underpaid" };
  }
  d.minted += 1;
  state.mints[`${op.id}|${d.minted}`] = { source: op.id, edition: d.minted, mint_id: ev.id };
  return { ok: true, edition: d.minted };
}
