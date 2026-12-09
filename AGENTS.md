# Notes for agents reading DRC-420

Canonical public specification: https://github.com/jonheaven/drc-420

This file is a map of the tree and a statement of current status. For the same facts written for people, see `README.md`.

## Status

| Item | State |
| --- | --- |
| Rules (`deploy`, `mint`), JSON profile, committed carrier | Draft 0.1 in `spec.md` and `docs/INDEXING.md` |
| State records `D/M`, root `drc420-state/1` | Normative in `docs/INDEXING.md` §6; worked vector in `vectors/indexer-state.json` |
| Reference code | `reference/` (zero dependencies). `npm test` passes |
| Production indexer | None yet. Dogex is the intended reference host |
| HTTP API | Contract only (`docs/API.md`, `docs/openapi.yaml`). No public host yet |
| Mainnet inscriptions | None known. There is no activation height; rules apply from block 0 |

## Protocol

- Marker: `"p": "drc-420"`, exactly. Ops: `deploy`, `mint`. Not DRC-20, not BRC-420.
- `deploy`: `{p, op, id: <source inscription id>, max: 1…2^32−1, price: koinu 0…2^53−1, name?, gate?}`. `gate` is absent or `"dogemap"`.
- `mint`: `{p, op, id: <source inscription id>}`. The `id` is the source id, not the deploy inscription id.

## Consensus rules (from the specs)

1. A deploy or mint is `i0` of a single-transaction committed (content-bound) reveal, content type `application/json*` or `text/plain*`, body ≤ 1024 bytes, strict JSON profile (integers only, no duplicate keys).
2. A deploy is valid only if its transaction spends the source inscription (start-of-transaction spent set) and the source has no deploy yet.
3. The royalty recipient is the `scriptPubKey` of output 0 of the deploy transaction. It never changes. If `price > 0` it must be non-empty and not `OP_RETURN`.
4. A mint is valid only if the source has a deploy, fewer than `max` mints exist, the gate (if any) passes, and the sum of the values of all outputs of **the mint's own transaction** paying the recipient script is ≥ `price`.
5. Edition N is the Nth valid mint in canonical order (block, transaction, inscription).
6. An invalid op is just an inscription. A payment that did not buy a valid mint is not refunded.
7. Output sums use integers of at least 64 bits. No floating point anywhere.

## Rules for agents that build transactions

- Emit exactly `"p": "drc-420"`. Never emit duplicate keys, a BOM, fractions, exponents, or a string where an integer goes.
- Put the royalty payment in the **reveal** transaction, never the commit transaction.
- Sign every input with `SIGHASH_ALL`.
- Before paying, read the collection from an indexer and refuse if `minted >= max` or the recipient script differs from what you are about to pay.
- Never describe an inscription as a DRC-420 mint unless an indexer lists it.

## The following are not in the specs and should not be invented

Transferable royalty rights, royalties on resale, batch mints, commit-transaction payment, allowlists, time windows, per-address limits, a `transfer` op, uint64 prices, a `v` field.

## How to ingest

Read, in order: this file, `README.md`, `spec.md`, `docs/INDEXING.md`, `docs/BUILDING.md`, `docs/BRC-420.md`, `docs/DMAPS.md`, `docs/RECURSION.md`, `docs/API.md`, `CONFORMANCE.md`. For payloads use `schemas/` and `examples/`. For expected index state use `vectors/indexer-state.json`, `reference/apply.mjs` and `reference/state.mjs`. `llms.txt` is a shorter map of the same tree.
