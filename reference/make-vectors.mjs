/**
 * Regenerates the published vectors from the reference implementation:
 *   vectors/indexer-state.json, vectors/conformance.json.
 * `npm test` checks the committed files against the reference, so a rule change that is not
 * reflected in the vectors fails CI. Run `npm run vectors` after an intentional change and review
 * the diff: every changed hash is a consensus change.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyLog } from "./apply.mjs";
import { parseOp, MARKER, MAX_PAYLOAD, MAX_SUPPLY, MAX_PRICE, MAX_NAME } from "./drc420-codec.mjs";
import { encodeCheckpoint, checkpointHash, deltaText, genesisRoot, STATE_VERSION, CHECKPOINT_VERSION } from "./state.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const id = (c, n = 0) => c.repeat(64) + "i" + n;
const JSN = "application/json";
const TXT = "text/plain;charset=utf-8";

// Scripts (lowercase hex scriptPubKey). A, B, C are P2PKH; OPR is OP_RETURN "hello".
const A = "76a914" + "aa".repeat(20) + "88ac"; // the royalty recipient of the worked deploys
const B = "76a914" + "bb".repeat(20) + "88ac"; // a minter
const C = "76a914" + "cc".repeat(20) + "88ac"; // someone else
const OPR = "6a0568656c6c6f";

const S = (n) => id(String(n)); // source inscription ids: 1…9 -> 111…i0
// Deploy and mint inscription ids: one inscription per transaction, so every op is i0 of its own txid.
const txid = (base, n) => (base + n).toString(16).repeat(32);
const dep = (n) => txid(0xd0, n) + "i0";
const mnt = (n) => txid(0xe0, n) + "i0";

const body = (o) => JSON.stringify(o);
const deployBody = (src, extra = {}) => body({ p: MARKER, op: "deploy", id: src, max: 2, price: 250000000, ...extra });
const mintBody = (src) => body({ p: MARKER, op: "mint", id: src });

/** A DRC-420 inscription event with the facts an indexer reads from its transaction. */
const ev = (idv, bodyText, f = {}) => ({
  type: "inscription",
  id: idv,
  content_type: f.content_type ?? JSN,
  body: bodyText,
  bound: f.bound ?? true,
  op_index: f.op_index ?? 0,
  spent: f.spent ?? [],
  spends_title: f.spends_title ?? false,
  outputs: f.outputs ?? [{ script: B, value: "1000000" }],
  ...(f.comment ? { comment: f.comment } : {}),
});
const out = (script, value) => ({ script, value: String(value) });

export const SCENARIO = {
  spec: STATE_VERSION,
  checkpoint: CHECKPOINT_VERSION,
  network: "regtest",
  description:
    "Worked indexer log. Each event is one inscription with the chain facts an indexer reads from its transaction: " +
    "`bound` (the body is the committed envelope of vin[0], whole in one transaction), `op_index`, `spent` (inscription ids " +
    "carried by the inputs at the start of the transaction), `spends_title` (a canonical ÐMaps title is among them), and " +
    "`outputs` (lowercase hex scriptPubKey and koinu value as a decimal string). Events are in canonical order. A conformant " +
    "indexer MUST produce the listed results, delta and state_root after every height, and the listed snapshot_hash. Blocks " +
    "with no delta leave the root unchanged. Scripts: aa… is the royalty recipient (A), bb… a minter (B), cc… someone else (C).",
  blocks: [
    {
      height: 100,
      events: [
        ev(dep(1), deployBody(S(1), { name: "Doge Orbit" }), { spent: [S(1)], outputs: [out(A, 1000000)], comment: "valid deploy: spends its source; output 0 is the royalty recipient" }),
        ev(dep(2), deployBody(S(1), { max: 500, price: 0 }), { spent: [S(1)], outputs: [out(C, 1000000)], comment: "second deploy of the same source (a later holder): the first deploy wins" }),
        ev(dep(3), deployBody(S(2)), { spent: [], outputs: [out(C, 1000000)], comment: "copycat: does not spend the source it names, so it proves nothing" }),
        ev(dep(4), deployBody(S(3)), { spent: [S(3)], bound: false, outputs: [out(A, 1000000)], comment: "classic reveal: a relayer could rewrite the body, so it is not a carrier" }),
        ev(dep(5), deployBody(S(4)), { spent: [S(4)], op_index: 1, outputs: [out(A, 1000000)], comment: "not i0" }),
        ev(dep(6), deployBody(S(5), { price: 1000000 }), { spent: [S(5)], outputs: [out(OPR, 0)], comment: "paid deploy whose recipient is OP_RETURN: nobody could ever be paid" }),
        ev(dep(7), deployBody(S(5), { price: 0 }), { spent: [S(5)], outputs: [out(OPR, 0)], comment: "the rejected deploy did not use up the source; a free deploy with the same recipient is fine" }),
        ev(dep(8), deployBody(S(6), { price: 100000000, max: 10, gate: "dogemap" }), { spent: [S(6)], outputs: [out(A, 1000000)], comment: "gated deploy: minters must spend a ÐMaps title" }),
      ],
    },
    {
      height: 101,
      events: [
        ev(mnt(1), mintBody(S(1)), { outputs: [out(A, 249999999), out(B, 5000000)], comment: "underpaid by one koinu" }),
        ev(mnt(2), mintBody(S(1)), { outputs: [out(C, 250000000), out(B, 5000000)], comment: "paid, but to a different script" }),
        ev(mnt(3), mintBody(S(1)), { bound: false, outputs: [out(A, 250000000)], comment: "classic reveal: not a carrier, and it does not use up an edition" }),
        ev(mnt(4), mintBody(S(1)), { outputs: [out(A, 150000000), out(B, 5000000), out(A, 100000000)], comment: "paid across two outputs to the recipient: 150000000 + 100000000 = price, edition 1" }),
        ev(mnt(5), mintBody(S(1)), { outputs: [out(A, 300000000)], comment: "overpaying is fine, edition 2 (max reached)" }),
        ev(mnt(6), mintBody(S(1)), { outputs: [out(A, 250000000)], comment: "sold out: the payment is spent, the mint is ignored" }),
        ev(mnt(7), mintBody(dep(1)), { outputs: [out(A, 250000000)], comment: "mint names the source, not the deploy inscription" }),
        ev(mnt(8), mintBody(S(9)), { outputs: [out(A, 250000000)], comment: "never deployed" }),
        ev(mnt(9), mintBody(S(5)), { outputs: [out(B, 5000000)], comment: "free mint (price 0) needs no payment, edition 1" }),
        ev(mnt(10), mintBody(S(5)), { content_type: "image/png", outputs: [out(B, 5000000)], comment: "not a text or JSON inscription" }),
      ],
    },
    {
      height: 102,
      events: [
        ev(mnt(11), mintBody(S(6)), { outputs: [out(A, 100000000)], comment: "gated mint, paid, but no ÐMaps title spent" }),
        ev(mnt(12), mintBody(S(6)), { spends_title: true, outputs: [out(A, 99999999)], comment: "gated mint spends a title but underpays" }),
        ev(mnt(13), mintBody(S(6)), { spends_title: true, outputs: [out(A, 100000000)], comment: "gated mint: title spent and paid, edition 1" }),
      ],
    },
    { height: 103, events: [] },
    {
      height: 104,
      events: [
        ev(mnt(14), mintBody(S(7)), { outputs: [out(B, 5000000)], comment: "mint ordered before its deploy in the same block" }),
        ev(dep(9), deployBody(S(7), { max: 1, price: 0 }), { spent: [S(7)], outputs: [out(A, 1000000)], comment: "free single-edition deploy" }),
        ev(mnt(15), mintBody(S(7)), { content_type: TXT, outputs: [out(B, 5000000)], comment: "text/plain is accepted; edition 1 of 1" }),
        ev(mnt(16), mintBody(S(7)), { outputs: [out(B, 5000000)], comment: "sold out" }),
      ],
    },
    {
      height: 105,
      events: [
        ev(dep(10), deployBody(S(8), { max: 2, price: MAX_PRICE }), { spent: [S(8)], outputs: [out(A, 1000000)], comment: "largest price: 2^53 - 1 koinu" }),
        ev(mnt(17), mintBody(S(8)), { outputs: [out(A, "9007199254740990")], comment: "one koinu short of the largest price" }),
        ev(mnt(18), mintBody(S(8)), { outputs: [out(A, "9007199254740990"), out(A, 2)], comment: "outputs can sum past 2^53 (BigInt): 2^53 - 2 + 2 >= price, edition 1" }),
      ],
    },
  ],
};

/** Parse-only cases: body + content type -> op or reason. */
const P = (idv, description, bodyText, content_type, f = {}) => ({ id: idv, description, body: bodyText, content_type, ...f });
const valid = { p: MARKER, op: "deploy", id: S(1), max: 10, price: 5000 };
const jd = (o) => JSON.stringify({ ...valid, ...o });
export const PARSE_CASES = [
  P("DRC-001", "minimal deploy", jd({}), JSN),
  P("DRC-002", "deploy with name and gate", jd({ name: "Doge Orbit", gate: "dogemap" }), JSN),
  P("DRC-003", "free deploy (price 0)", jd({ price: 0 }), JSN),
  P("DRC-004", "mint", mintBody(S(1)), JSN),
  P("DRC-005", "text/plain with charset", mintBody(S(1)), TXT),
  P("DRC-006", "unknown keys are ignored (including v)", JSON.stringify({ p: MARKER, op: "mint", id: S(1), v: "1", price: 1, note: "x" }), JSN),
  P("DRC-007", "marker is exact: uppercase", jd({ p: "DRC-420" }), JSN),
  P("DRC-008", "marker is exact: brc-420", jd({ p: "brc-420" }), JSN),
  P("DRC-009", "marker is exact: drc-20", jd({ p: "drc-20" }), JSN),
  P("DRC-010", "unknown op", jd({ op: "transfer" }), JSN),
  P("DRC-011", "media type", jd({}), "image/png"),
  P("DRC-012", "no media type", jd({}), null),
  P("DRC-013", "id with uppercase hex", jd({ id: "A".repeat(64) + "i0" }), JSN),
  P("DRC-014", "id with leading zero in the index", jd({ id: "a".repeat(64) + "i01" }), JSN),
  P("DRC-015", "id missing", JSON.stringify({ p: MARKER, op: "mint" }), JSN),
  P("DRC-016", "mint with a non-string id", JSON.stringify({ p: MARKER, op: "mint", id: 5 }), JSN),
  P("DRC-017", "max 0", jd({ max: 0 }), JSN),
  P("DRC-018", "max above 2^32 - 1", jd({ max: MAX_SUPPLY + 1 }), JSN),
  P("DRC-019", "max 2^32 - 1 is fine", jd({ max: MAX_SUPPLY }), JSN),
  P("DRC-020", "max as a string", jd({ max: "10" }), JSN),
  P("DRC-021", "max missing", JSON.stringify({ p: MARKER, op: "deploy", id: S(1), price: 1 }), JSN),
  P("DRC-022", "price as a string", jd({ price: "5000" }), JSN),
  P("DRC-023", "price with a fraction", `{"p":"drc-420","op":"deploy","id":"${S(1)}","max":10,"price":1.5}`, JSN),
  P("DRC-024", "price in exponent form", `{"p":"drc-420","op":"deploy","id":"${S(1)}","max":10,"price":5e3}`, JSN),
  P("DRC-025", "price above 2^53 - 1", `{"p":"drc-420","op":"deploy","id":"${S(1)}","max":10,"price":9007199254740992}`, JSN),
  P("DRC-026", "price 2^53 - 1 is fine", jd({ price: MAX_PRICE }), JSN),
  P("DRC-027", "negative price", jd({ price: -1 }), JSN),
  P("DRC-028", "price missing", JSON.stringify({ p: MARKER, op: "deploy", id: S(1), max: 1 }), JSN),
  P("DRC-029", "duplicate key", `{"p":"drc-420","op":"deploy","id":"${S(1)}","max":1,"max":500,"price":0}`, JSN),
  P("DRC-030", "byte-order mark", "﻿" + jd({}), JSN),
  P("DRC-031", "trailing garbage", jd({}) + " x", JSN),
  P("DRC-032", "array, not object", "[" + jd({}) + "]", JSN),
  P("DRC-033", "JSON whitespace around the object is fine", " \n" + jd({}) + "\n", JSN),
  P("DRC-034", "name empty", jd({ name: "" }), JSN),
  P("DRC-035", "name 128 code points is fine", jd({ name: "x".repeat(MAX_NAME) }), JSN),
  P("DRC-036", "name 129 code points", jd({ name: "x".repeat(MAX_NAME + 1) }), JSN),
  P("DRC-037", "name counts code points, not UTF-16 units: 128 emoji", jd({ name: "😀".repeat(MAX_NAME) }), JSN),
  P("DRC-038", "name not a string", jd({ name: 7 }), JSN),
  P("DRC-039", "name null is a bad name, not a missing one", jd({ name: null }), JSN),
  P("DRC-040", "gate unknown (fails closed, never open)", jd({ gate: "holders" }), JSN),
  P("DRC-041", "gate not a string", jd({ gate: true }), JSN),
  P("DRC-042", "gate null", jd({ gate: null }), JSN),
  P("DRC-043", "body over the size limit", jd({ name: "x".repeat(MAX_PAYLOAD) }), JSN),
  P("DRC-044", "lone surrogate escape", jd({ name: "\\ud800" }).replace('"\\\\ud800"', '"\\ud800"'), JSN),
];

function parseVectors() {
  return PARSE_CASES.map((c) => {
    const r = parseOp(c.body, c.content_type);
    return { ...c, expect: r.ok ? "ok" : "fail", ...(r.ok ? { op: r } : { why: r.why }) };
  });
}

function stateVectors() {
  const meta = { network: SCENARIO.network };
  const result = applyLog(SCENARIO.blocks, meta);
  const blocks = SCENARIO.blocks.map((b, i) => {
    const r = result.blocks[i];
    const snapshot = encodeCheckpoint(r.state, { ...meta, height: b.height, root: r.root });
    return {
      height: b.height,
      events: b.events,
      results: r.results.map((x) => (x.ok ? "ok" : x.ignored)),
      delta: r.entries,
      delta_text_sha256: r.entries.length ? checkpointHash(deltaText(b.height, r.entries)) : null,
      state_root: r.root,
      snapshot_hash: checkpointHash(snapshot),
    };
  });
  const last = SCENARIO.blocks.at(-1);
  return {
    spec: SCENARIO.spec,
    checkpoint: SCENARIO.checkpoint,
    network: SCENARIO.network,
    description: SCENARIO.description,
    genesis_root: genesisRoot(meta),
    blocks,
    final_snapshot: encodeCheckpoint(result.state, { ...meta, height: last.height, root: result.root }),
  };
}

export function buildAll() {
  return {
    "vectors/conformance.json": {
      spec: "drc-420",
      version: "0.1",
      constants: { marker: MARKER, max_payload: MAX_PAYLOAD, max_supply: MAX_SUPPLY, max_price: MAX_PRICE, max_name: MAX_NAME, gates: ["dogemap"] },
      $comment: "Parse cases: a body and content type either parse to the listed op or fail with the listed reason. Whether a parsed op is VALID (bound, spends the source, pays) is decided by vectors/indexer-state.json.",
      parse: parseVectors(),
    },
    "vectors/indexer-state.json": stateVectors(),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [rel, doc] of Object.entries(buildAll())) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), JSON.stringify(doc, null, 2) + "\n", "utf8");
    console.log("wrote", rel);
  }
}
