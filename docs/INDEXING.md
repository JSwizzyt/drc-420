# Deterministic indexing (DRC-420)

**Status:** Normative for any indexer that claims compatibility with this repository. **Version 0.1.0** (`drc420-state/1`). See [../changelog.md](../changelog.md).

Two independent indexers, given the same Dogecoin chain (and, for gated deploys, the same ÐMaps titles), **MUST** produce **identical** protocol state at every height and **MUST** agree on the state root in §6 after every block. The rules apply from block 0: there are no protocol versions and no activation heights.

Design rules, shared with [ÐMaps and ÐLand](https://github.com/jonheaven/dogemaps): no trusted party, no off-chain input, no tunable parameter, no floating point, every rule a pure function of confirmed chain data, every number an integer. The conflict rule is **first wins**, in one total order.

---

## 1. Constants

| Constant | Value |
| --- | --- |
| `MAX_PAYLOAD` | `1024` bytes (a committed single-transaction reveal carries about 1,270 payload bytes) |
| `MAX_DEPTH` | `32` |
| `MAX_SUPPLY` | `4294967295` (`2^32 − 1`) |
| `MAX_PRICE` | `9007199254740991` (`2^53 − 1`) koinu |
| `MAX_NAME` | `128` code points |

They are the same on every network. The network name (`dogecoin`, `testnet`, `regtest`) only seeds the genesis root (§6.4).

An indexer MAY start late or skip the protocol to save work; such an index is partial and its roots match the canonical roots only if nothing it skipped was a DRC-420 op. A gated deploy reads ÐMaps titles, so an indexer that applies gated deploys MUST also apply ÐMaps.

---

## 2. Carrier and body

### 2.1 Carrier

Only Doginals inscription payloads count. OP_RETURN-only JSON MUST be ignored.

A `deploy` or `mint` MUST be the first inscription (`i0`) of a single-transaction reveal, and MUST be **bound**: `vin[0].scriptSig` carries an `ord` envelope under the committed lock ([committed-envelope.md](committed-envelope.md) §3), and the Doginals body that envelope binds is byte-identical to the inscription body. A `dog`-marker envelope, an unbound (classic) reveal, or a body that spans several transactions is not a DRC-420 op.

Dogecoin carries the Doginals envelope in `vin[0]`'s scriptSig, so a transaction holds at most one inscription. An indexer that reads more than one inscription per transaction MUST still require `i0` here.

The content type MUST start with `application/json` or `text/plain` [`media_type`].

### 2.2 JSON profile (MUST)

Identical to ÐMaps and ÐLand ([dogemaps INDEXING §2.2](https://github.com/jonheaven/dogemaps/blob/main/docs/INDEXING.md)). A body that breaks any rule is **not** a DRC-420 op (it is ignored, not an error):

1. Size: at most `MAX_PAYLOAD` bytes [`too_large`].
2. Strict UTF-8, no byte-order mark [`utf8`, `json`].
3. Exactly one JSON value (RFC 8259) and it is an object. JSON whitespace (`SP`, `HT`, `LF`, `CR`) around it is allowed; nothing else is trimmed [`json`, `not_object`].
4. Nesting depth at most `MAX_DEPTH` [`depth`].
5. Every number is an integer literal: no fraction, no exponent, no `-0`, and `|n| ≤ 2^53 − 1` [`number`].
6. No string or key contains a lone surrogate escape [`surrogate`].
7. No object repeats a key, compared after unescaping [`duplicate_key`].
8. Types are strict. A field the spec gives a type MUST have that type; `null` is never a valid value for a named field. Keys the spec does not name are ignored (this includes `v`; there are no versions).

Inscription ids in bodies are canonical: `^[0-9a-f]{64}i(0|[1-9][0-9]{0,9})$` with the index ≤ `2^32 − 1`. Uppercase hex or a leading zero is a different, invalid string.

Reference: [../reference/json-profile.mjs](../reference/json-profile.mjs) (vendored unchanged from dogemaps) and [../reference/drc420-codec.mjs](../reference/drc420-codec.mjs).

### 2.3 Fields

After the profile, an op is read as follows (reason names in brackets):

- `p` equals `"drc-420"` exactly [`p`]. `op` is `"deploy"` or `"mint"` [`op`]. `id` is a canonical inscription id [`id`].
- `deploy` also needs `max`, an integer `1 … MAX_SUPPLY` [`max`], and `price`, an integer `0 … MAX_PRICE` [`price`]. `name`, if present, is a string of 1…`MAX_NAME` code points [`name`]. `gate`, if present, is the string `"dogemap"`; any other value, type or `null` is invalid [`gate`]. An absent `gate` is `open`.
- `mint` reads nothing besides `id`.

---

## 3. Canonical inscription order

Blocks are applied in height order, 0…tip, on the current best chain. Within a block, inscriptions are applied in transaction order (index in the block, ascending), and within a transaction in the Doginals inscription order. That total order decides every "first": the first deploy of a source, the edition number of a mint, the winner of the last edition.

---

## 4. `deploy`

Valid only if all hold, checked in this order (reason names in brackets):

1. The body parses as a `deploy` (§2).
2. It is bound and `i0` [`unbound`, `not_i0`].
3. **Possession.** The `id` source is among the inscriptions carried by this transaction's inputs, taken **at the start of the transaction** (after all earlier transactions in the block; before any input of this transaction is processed) [`no_source_spend`]. The result must not depend on the order an indexer walks inputs, outputs or inscriptions in one transaction.
4. The source has no deploy record [`already_deployed`]. (A deploy rejected for any other reason leaves no record.)
5. Let `recipient` be the lowercase hex of the `scriptPubKey` of output 0 of this transaction. If `price > 0`, `recipient` MUST be non-empty and MUST NOT begin with `6a` (`OP_RETURN`) [`bad_recipient`].

If valid, write the deploy record (§6.2). It is never changed or removed (except by a reorg).

The deploy inscription's own id is stored in the record. It plays no other role.

---

## 5. `mint`

Valid only if all hold, checked in this order:

1. The body parses as a `mint` (§2).
2. It is bound and `i0` [`unbound`, `not_i0`].
3. A deploy record exists for the `id` source, applied earlier in canonical order [`no_deploy`].
4. The number of mint records for the source is less than `max` [`sold_out`].
5. If the deploy's gate is `dogemap`: at the start of the transaction, at least one inscription carried by the inputs is a canonical ÐMaps title [`no_title_spend`].
6. If `price > 0`: the sum of the values (koinu) of **every output of this transaction** whose `scriptPubKey` bytes equal the recipient is at least `price` [`underpaid`].

**Arithmetic.** Output values are 64-bit integers and a sum can exceed `2^53`. Implementations MUST use integers of at least 64 bits (BigInt, `u64`, `i128`) and MUST NOT use floating point. `price` fits `2^53 − 1`.

If valid, the mint is edition `n + 1` where `n` is the current number of mint records for the source; write the mint record (§6.2).

Only this transaction's own outputs count. The commit transaction, other transactions and earlier or later payments never do. One transaction holds one inscription, so a payment cannot be spent twice.

---

## 6. State commitment (MUST)

### 6.1 Why

Two indexers need a cheap way to prove they hold the same state, and a reorg needs a cheap way to be checked. The root is an **audit commitment**: no rule reads it. Each block that changes state hashes only its own change onto the previous root. Nothing is written for a block that changes nothing.

### 6.2 Records

| Section | Key | Line |
| --- | --- | --- |
| Deploy | `D <source_id>` | `D <source_id> <deploy_id> <max> <price> <gate> <recipient>` |
| Mint | `M <source_id> <edition>` | `M <source_id> <edition> <mint_id>` |

- `gate` is `open` or `dogemap`.
- `recipient` is lowercase hex, or `-` if the script is empty (only possible when `price` is `0`).
- Numbers are decimal with no leading zeros. `price` is koinu.
- The minted count is the number of `M` records for the source. It is not a record.
- Names, holders, who owns a mint, and anything an explorer shows are **not** records.

**Order:** sections `D, M`; within `D` by source id, bytewise; within `M` by source id bytewise, then edition numerically.

### 6.3 Delta

The delta of block `h` compares the records before and after the block, in record order: `+<line>` for a record that is new or whose line changed, `-<key>` for a record that was removed. `delta_text(h) = "height=" h LF` followed by each entry and `LF`. UTF-8, no `CR`.

### 6.4 Root

```text
genesis_root = SHA-256("drc420-state/1" LF
                       "network=" <dogecoin|testnet|regtest> LF)

root(h) = root(h-1)                                    if delta(h) is empty
root(h) = SHA-256(root(h-1) LF delta_text(h))          otherwise
```

Hashes are 64 lowercase hex characters; `root(h-1)` enters the hash as that hex text. Before block 0 the root is `genesis_root`.

### 6.5 Snapshot (`drc420-checkpoint/1`)

On demand an indexer MAY print the full state at height `h`:

```text
drc420-checkpoint/1
network=<dogecoin|testnet|regtest>
height=<h>
root=<root(h)>
<every record line in record order>
```

LF newlines, a final LF, no other lines. Its SHA-256 is the snapshot hash.

### 6.6 API

An indexer that exposes HTTP serves the routes in [API.md](API.md).

---

## 7. Reorgs (MUST)

On a reorg that disconnects heights `h…old_tip`:

1. Undo state written at those heights, newest first.
2. Replay the new branch from the common ancestor, using the same rules as a first index.
3. Deploys, mints, deltas and roots that existed only on the orphaned branch MUST disappear.
4. The state root after the common ancestor MUST equal what it was before the orphaned blocks were applied.

The delta of block `h` is exactly what must be undone. A source whose only deploy was orphaned is open again: a different deploy of it, or the same body re-mined, can take its place. Editions renumber: a mint that was edition 3 on the orphaned branch may be edition 2 or invalid on the new one.

---

## 8. Conformance

To claim compatibility:

1. The parse cases in [../vectors/conformance.json](../vectors/conformance.json) pass or fail as listed, with the listed reason.
2. Every block in [../vectors/indexer-state.json](../vectors/indexer-state.json) produces the listed results, delta and `state_root`, and the listed `snapshot_hash`.
3. Undoing the last block of the vector restores the previous root.

`npm test` checks the reference against all of these and checks that the vector files equal what `npm run vectors` generates.

---

## 9. What is not in the consensus index

Who currently holds a deploy or a mint, a collection's floor price, "verified" badges, scene layouts, recursion results and any rendering are non-consensus. They MUST NOT appear in records, deltas or snapshots.
