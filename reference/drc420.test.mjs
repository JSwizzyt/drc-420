import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { applyLog, applyEvent, emptyState } from "./apply.mjs";
import { parseOp, MARKER } from "./drc420-codec.mjs";
import { encodeCheckpoint, checkpointHash, deltaText, genesisRoot, nextRoot, recordLines, delta } from "./state.mjs";
import { buildAll } from "./make-vectors.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const read = (rel) => JSON.parse(readFileSync(join(root, rel), "utf8"));
const vec = read("vectors/indexer-state.json");
const conf = read("vectors/conformance.json");
const meta = { network: vec.network };

test("published vectors are exactly what the reference generates (run `npm run vectors`)", () => {
  for (const [rel, doc] of Object.entries(buildAll())) {
    // A Windows checkout may use CRLF; compare content, not line endings.
    const onDisk = readFileSync(join(root, rel), "utf8").replace(/\r\n/g, "\n");
    assert.equal(onDisk, JSON.stringify(doc, null, 2) + "\n", rel);
  }
});

test("parse cases match the codec", () => {
  assert.ok(conf.parse.length >= 40);
  for (const c of conf.parse) {
    const r = parseOp(c.body, c.content_type);
    if (c.expect === "ok") {
      assert.equal(r.ok, true, `${c.id} ${c.description}`);
      assert.deepEqual(r, { ...c.op }, c.id);
    } else {
      assert.equal(r.ok, false, `${c.id} ${c.description}`);
      assert.equal(r.why, c.why, c.id);
    }
  }
});

test("state roots chain from the genesis root through each published delta", () => {
  let r = genesisRoot(meta);
  assert.equal(r, vec.genesis_root);
  for (const b of vec.blocks) {
    r = nextRoot(r, b.height, b.delta);
    assert.equal(r, b.state_root, `height ${b.height}`);
    if (b.delta.length) assert.equal(checkpointHash(deltaText(b.height, b.delta)), b.delta_text_sha256);
    else assert.equal(b.delta_text_sha256, null);
  }
});

test("replaying the log gives the published results, deltas, and snapshots", () => {
  const out = applyLog(vec.blocks, meta);
  out.blocks.forEach((b, i) => {
    const want = vec.blocks[i];
    assert.deepEqual(b.results.map((x) => (x.ok ? "ok" : x.ignored)), want.results, `results ${b.height}`);
    assert.deepEqual(b.entries, want.delta, `delta ${b.height}`);
    assert.equal(b.root, want.state_root, `root ${b.height}`);
    const text = encodeCheckpoint(b.state, { ...meta, height: b.height, root: b.root });
    assert.equal(checkpointHash(text), want.snapshot_hash, `snapshot ${b.height}`);
  });
  assert.equal(encodeCheckpoint(out.state, { ...meta, height: vec.blocks.at(-1).height, root: out.root }), vec.final_snapshot);
});

test("an empty block leaves the root unchanged", () => {
  const b103 = vec.blocks.find((b) => b.height === 103);
  const b102 = vec.blocks.find((b) => b.height === 102);
  assert.equal(b103.state_root, b102.state_root);
  assert.deepEqual(b103.delta, []);
});

test("reorg: dropping blocks and re-applying the rest returns to the earlier root", () => {
  for (let k = 1; k < vec.blocks.length; k++) {
    const out = applyLog(vec.blocks.slice(0, k), meta);
    assert.equal(out.root, vec.blocks[k - 1].state_root);
  }
  // A fork that replaces the last block with a different one gives a different root, and replaying the
  // original again gives the original root back.
  const fork = [...vec.blocks.slice(0, -1), { height: 105, events: [] }];
  assert.equal(applyLog(fork, meta).root, vec.blocks.at(-2).state_root);
  assert.equal(applyLog(vec.blocks, meta).root, vec.blocks.at(-1).state_root);
});

test("a delta applied to the previous records yields the next records", () => {
  const out = applyLog(vec.blocks, meta);
  let prev = new Map();
  for (const b of out.blocks) {
    const next = new Map(prev);
    for (const e of b.entries) {
      if (e.startsWith("+")) {
        const line = e.slice(1);
        const f = line.split(" ");
        next.set(f[0] === "D" ? `D ${f[1]}` : `M ${f[1]} ${f[2]}`, line);
      } else next.delete(e.slice(1));
    }
    assert.deepEqual([...next.entries()].sort(), [...recordLines(b.state).entries()].sort(), `height ${b.height}`);
    prev = next;
  }
});

// ---------------------------------------------------------------------------------------------
// Targeted rules, independent of the published log
// ---------------------------------------------------------------------------------------------

const id = (c, n = 0) => c.repeat(64) + "i" + n;
const A = "76a914" + "aa".repeat(20) + "88ac";
const B = "76a914" + "bb".repeat(20) + "88ac";
const base = { type: "inscription", content_type: "application/json", bound: true, op_index: 0, spent: [], spends_title: false, outputs: [{ script: B, value: "1000000" }] };
const dep = (src, f = {}, o = {}) => ({ ...base, id: id("d", f.n ?? 0), body: JSON.stringify({ p: MARKER, op: "deploy", id: src, max: 3, price: 100, ...o }), spent: [src], outputs: [{ script: A, value: "1000000" }], ...f });
const mint = (src, outputs, f = {}) => ({ ...base, id: id("e", f.n ?? 0), body: JSON.stringify({ p: MARKER, op: "mint", id: src }), outputs, ...f });
const why = (r) => (r.ok ? "ok" : r.ignored);

test("deploy: the source must be spent, and a spend of something else does not count", () => {
  const s = emptyState();
  assert.equal(why(applyEvent(s, dep(id("1"), { spent: [id("2")] }), 1)), "no_source_spend");
  assert.equal(why(applyEvent(s, dep(id("1"), { spent: [] }), 1)), "no_source_spend");
  assert.equal(why(applyEvent(s, dep(id("1")), 1)), "ok");
});

test("deploy: a rejected deploy does not use up the source; an accepted one does, for every later holder", () => {
  const s = emptyState();
  assert.equal(why(applyEvent(s, dep(id("1"), { bound: false }), 1)), "unbound");
  assert.equal(why(applyEvent(s, dep(id("1"), { n: 1 }), 1)), "ok");
  assert.equal(why(applyEvent(s, dep(id("1"), { n: 2 }, { max: 9, price: 0 }), 2)), "already_deployed");
  assert.equal(s.deploys[id("1")].max, 3);
  assert.equal(s.deploys[id("1")].deploy_id, id("d", 1));
});

test("deploy: the recipient is output 0, never the holder of the deploy inscription later", () => {
  const s = emptyState();
  applyEvent(s, dep(id("1")), 1);
  assert.equal(s.deploys[id("1")].recipient, A);
  // The state machine has no transfer event: where the deploy inscription goes later cannot change
  // who is paid, so a payer's money can never land on a script the indexer did not show them.
  applyEvent(s, mint(id("1"), [{ script: A, value: "100" }]), 2);
  assert.equal(s.deploys[id("1")].recipient, A);
});

test("deploy: paid deploys need a spendable-looking recipient", () => {
  for (const script of ["", "6a", "6a0568656c6c6f"]) {
    const s = emptyState();
    assert.equal(why(applyEvent(s, dep(id("1"), { outputs: [{ script, value: "0" }] }), 1)), "bad_recipient", script);
    assert.equal(why(applyEvent(s, dep(id("1"), { outputs: [{ script, value: "0" }] }, { price: 0 }), 1)), "ok", `free ${script}`);
  }
});

test("mint: payment counts only outputs to the recipient script, summed, in this transaction", () => {
  const s = emptyState();
  applyEvent(s, dep(id("1")), 1); // price 100, max 3
  assert.equal(why(applyEvent(s, mint(id("1"), [{ script: A, value: "99" }]), 2)), "underpaid");
  assert.equal(why(applyEvent(s, mint(id("1"), [{ script: B, value: "100" }]), 2)), "underpaid");
  assert.equal(why(applyEvent(s, mint(id("1"), [{ script: A, value: "60" }, { script: B, value: "50" }, { script: A, value: "40" }], { n: 1 }), 2)), "ok");
  assert.equal(why(applyEvent(s, mint(id("1"), [{ script: A, value: "100" }], { n: 2 }), 2)), "ok");
});

test("mint: one transaction can never pay for two mints (one inscription per transaction)", () => {
  // Two mint events with the same txid would be two inscriptions in one transaction. Dogecoin
  // carries one inscription per transaction, and a mint must be i0, so the second is not i0.
  const s = emptyState();
  applyEvent(s, dep(id("1")), 1);
  const pay = [{ script: A, value: "1000" }];
  assert.equal(why(applyEvent(s, mint(id("1"), pay, { n: 1, op_index: 0 }), 2)), "ok");
  assert.equal(why(applyEvent(s, mint(id("1"), pay, { n: 2, op_index: 1 }), 2)), "not_i0");
});

test("mint: editions are 1…max in canonical order and a sold-out collection ignores paid mints", () => {
  const s = emptyState();
  applyEvent(s, dep(id("1")), 1);
  const pay = [{ script: A, value: "100" }];
  const ed = [1, 2, 3, 4].map((n) => applyEvent(s, mint(id("1"), pay, { n }), 2));
  assert.deepEqual(ed.map(why), ["ok", "ok", "ok", "sold_out"]);
  assert.deepEqual(ed.slice(0, 3).map((r) => r.edition), [1, 2, 3]);
  assert.deepEqual(Object.values(s.mints).map((m) => m.edition), [1, 2, 3]);
});

test("mint: a failed mint changes no state", () => {
  const s = emptyState();
  applyEvent(s, dep(id("1")), 1);
  const before = recordLines(s);
  for (const f of [{ bound: false }, { op_index: 1 }, { content_type: "image/png" }]) {
    applyEvent(s, mint(id("1"), [{ script: A, value: "100" }], f), 2);
  }
  applyEvent(s, mint(id("1"), [{ script: A, value: "1" }]), 2);
  assert.deepEqual(delta(before, recordLines(s)), []);
});

test("gate: a gated mint needs a spent ÐMaps title; an ungated one ignores spends_title", () => {
  const s = emptyState();
  applyEvent(s, dep(id("1"), {}, { gate: "dogemap", price: 0 }), 1);
  applyEvent(s, dep(id("2"), { n: 1 }, { price: 0 }), 1);
  assert.equal(why(applyEvent(s, mint(id("1"), [], { n: 1 }), 2)), "no_title_spend");
  assert.equal(why(applyEvent(s, mint(id("1"), [], { n: 2, spends_title: true }), 2)), "ok");
  assert.equal(why(applyEvent(s, mint(id("2"), [], { n: 3 }), 2)), "ok");
});

test("amounts: sums above 2^53 are exact", () => {
  const s = emptyState();
  applyEvent(s, dep(id("1"), {}, { price: Number.MAX_SAFE_INTEGER }), 1);
  const half = String(2n ** 62n);
  assert.equal(why(applyEvent(s, mint(id("1"), [{ script: A, value: half }], { n: 1 }), 2)), "ok");
  assert.equal(why(applyEvent(s, mint(id("1"), [{ script: A, value: "9007199254740990" }, { script: A, value: "1" }], { n: 2 }), 2)), "ok");
  assert.equal(why(applyEvent(s, mint(id("1"), [{ script: A, value: "9007199254740990" }], { n: 3 }), 2)), "underpaid");
});

test("the state root does not depend on anything but the records", () => {
  // Two different histories that end in the same records but through different blocks give different roots
  // (the root commits to the deltas), while the snapshot text depends only on the records.
  const a = applyLog([{ height: 1, events: [dep(id("1"))] }], meta);
  const b = applyLog([{ height: 1, events: [] }, { height: 2, events: [dep(id("1"))] }], meta);
  assert.notEqual(a.root, b.root);
  assert.equal(encodeCheckpoint(a.state, { ...meta, height: 2, root: "x" }), encodeCheckpoint(b.state, { ...meta, height: 2, root: "x" }));
});

// ---------------------------------------------------------------------------------------------
// Published examples
// ---------------------------------------------------------------------------------------------
import { readdirSync } from "node:fs";
import { parseBody } from "./json-profile.mjs";
const text = (rel) => readFileSync(join(root, rel), "utf8").replace(/\r\n/g, "\n");

test("examples/*.json are valid ops; examples/invalid/*.json fail with the listed reason", () => {
  for (const f of ["deploy-valid", "deploy-free", "deploy-gated", "mint-valid"]) {
    assert.equal(parseOp(text(`examples/${f}.json`), "application/json").ok, true, f);
  }
  const reasons = {
    "price-fraction": "number",
    "price-string": "price",
    "duplicate-key": "duplicate_key",
    "marker-uppercase": "p",
    "gate-unknown": "gate",
    "id-uppercase": "id",
  };
  const files = readdirSync(join(root, "examples/invalid")).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
  assert.deepEqual(files.sort(), Object.keys(reasons).sort());
  const readme = text("examples/invalid/README.md");
  for (const [f, why] of Object.entries(reasons)) {
    const r = parseOp(text(`examples/invalid/${f}.json`), "application/json");
    assert.equal(r.ok, false, f);
    assert.equal(r.why, why, f);
    assert.ok(readme.includes(`\`${f}.json\` | \`${why}\``), `README lists ${f}`);
  }
});

test("ÐLand scene examples pass the ÐLand JSON profile (16 KiB) and the doc shows the same pack", () => {
  for (const f of ["dland-pack-scene", "dland-build-scene"]) {
    const r = parseBody(text(`examples/${f}.json`), 16 * 1024);
    assert.equal(r.ok, true, f);
    assert.equal(r.value.p, "dland");
  }
  const pack = JSON.parse(text("examples/dland-pack-scene.json"));
  const doc = text("docs/DMAPS.md");
  const block = doc.match(/```json\n(\{\n  "p": "dland",\n  "op": "pack"[\s\S]*?\n\})\n```/);
  assert.ok(block, "docs/DMAPS.md shows the scene pack");
  assert.deepEqual(JSON.parse(block[1]), pack);
});

test("the schema accepts the valid examples shape constants", () => {
  const schema = JSON.parse(text("schemas/operation.schema.json"));
  const d = schema.oneOf[0].properties;
  assert.equal(d.max.maximum, 4294967295);
  assert.equal(d.price.maximum, Number.MAX_SAFE_INTEGER);
  assert.equal(d.name.maxLength, 128);
});
