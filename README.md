# DRC-420 — editions of recursive Doginals, with creator royalties

**This repository is the canonical public specification for DRC-420 (`p: "drc-420"`), the Dogecoin counterpart of BRC-420.** A creator deploys an inscription they hold, sets a supply and a price in koinu, and anyone can mint numbered editions by paying the creator in the same transaction. The rules, schemas, worked vectors, state root, and HTTP API are in this tree. Status: **Draft 0.1**. The reference code and vectors pass; no production indexer runs it yet.

---

## Design principles

DRC-420 is meant to be explained on one page and checked by anyone. Every rule below is a pure function of the Dogecoin chain.

**1. Holding the source is the right to deploy it.** A deploy counts only if its transaction spends the source inscription. A signature is never enough, and a copied body proves nothing.

**2. First valid deploy wins, for good.** A source has at most one deploy, whoever holds it later. Supply, price and recipient are fixed by it.

**3. The creator is paid in the mint's own transaction.** A mint is valid only if that transaction pays the recipient script at least the price. No commit-transaction tracing, no holder snapshots.

**4. The recipient never moves.** It is output 0 of the deploy transaction. Selling the deploy inscription changes nothing about who is paid, so nobody can be paid to a stale address.

**5. Editions are numbered in chain order.** The Nth valid mint is edition N, up to `max`. Everything after is ignored, and a wallet that pays for it is not refunded ([spec §7](spec.md#7-what-can-go-wrong-known-properties)).

**6. Bound, single-transaction ops.** Deploys and mints are `i0` of a committed reveal, so a relayer cannot rewrite them in flight.

**7. Strict JSON, integers only.** The same profile as ÐMaps and ÐLand. `price` is whole koinu.

**8. No fees, stakes, burns or knobs.** The only cost is the creator's price and the network fee. Nothing in the protocol can be retuned.

**9. The indexer is just a reader.** State is two record types, deploys and mints (`D/M`). Any two indexers reach the same records and the same `drc420-state/1` root. APIs are conveniences, not authorities.

**10. Obviously correct over clever.** If a rule needs a paragraph of edge cases, it is cut. The [spec](spec.md#11-considered-and-left-out) records each cut and why.

---

## Start here

| You are… | Then read |
| --- | --- |
| A creator or wallet builder | [spec.md](spec.md), then [docs/BUILDING.md](docs/BUILDING.md) (transaction shapes, dust, what to check before paying) |
| Building an indexer | [docs/INDEXING.md](docs/INDEXING.md), [CONFORMANCE.md](CONFORMANCE.md), `vectors/` and `reference/` |
| Comparing to BRC-420 | [docs/BRC-420.md](docs/BRC-420.md) |
| Using it with Dogemaps | [docs/DMAPS.md](docs/DMAPS.md) |
| Rendering recursive assets | [docs/RECURSION.md](docs/RECURSION.md) |
| Reviewing inscribed mainnet collections | [docs/COLLECTIONS.md](docs/COLLECTIONS.md) (proposal; does not change Draft 0.1 editions state) |
| An AI agent | [AGENTS.md](AGENTS.md) and [llms.txt](llms.txt) |

### The two bodies

```json
{ "p": "drc-420", "op": "deploy", "id": "<source id>", "max": 1000, "price": 500000000, "name": "Doge Orbit" }
```

```json
{ "p": "drc-420", "op": "mint", "id": "<source id>" }
```

`price` is koinu (1 DOGE = 100,000,000). Both are the only inscription of a committed single-transaction reveal. A deploy's reveal also spends the source. A mint's reveal also pays the recipient.

### What is stable now vs what is waiting

| Feature | Status | Implement today? |
| --- | --- | --- |
| `deploy` and `mint` rules, strict JSON, committed carrier, state records `D/M` and the `drc420-state/1` root | **Draft 0.1.** [spec.md](spec.md), [docs/INDEXING.md](docs/INDEXING.md), vectors in [vectors/](vectors/) | **Yes**, and tell us what is unclear |
| ÐMaps gate `"gate": "dogemap"` | In the draft. Needs the ÐMaps title set | Yes, if you also index ÐMaps |
| Scenes on a parcel via a ÐLand pack and build | **Non-consensus convention**, [docs/DMAPS.md](docs/DMAPS.md). The canonical scene pack is not inscribed yet | Optional |
| HTTP API | **Contract only.** [docs/API.md](docs/API.md), [docs/openapi.yaml](docs/openapi.yaml). No public host serves it yet | Build to it |
| Recursion limits, rendering, resource formats | **Non-consensus guidance**, [docs/RECURSION.md](docs/RECURSION.md) | Optional |
| Mainnet use | Not announced. There is no activation height; the rules apply from block 0 | Index from genesis for canonical roots |

**Draft** means the rules here are the ones a conformant indexer should follow and tests you can run in this repo check them. It does not mean mainnet has any DRC-420 yet. Breaking changes, if any, will be dated changelog revisions, not silent rewrites.

---

## Run the conformance tests

```bash
git clone https://github.com/jonheaven/drc-420.git
cd drc-420
npm test
```

Node 18+, no dependencies. `npm run vectors` regenerates every vector file from [reference/make-vectors.mjs](reference/make-vectors.mjs); `npm test` fails if the files on disk differ.

This repo is **spec, docs, schemas, vectors, and reference JavaScript only**. It does not contain indexer source, secrets, or `.env` files.

## Related protocols

| | |
| --- | --- |
| [ÐMaps](https://github.com/jonheaven/dogemaps) | Block titles (`<n>.dogemap`) and the derived H3 overlay |
| [ÐLand](https://github.com/jonheaven/dland) | Parcel builds and real-world pins, holder-gated by spending the title |
| [ÐMP](https://github.com/jonheaven/dmp) | Marketplace for inscriptions, including mints |

DRC-420 is not DRC-20 (the fungible token standard, `p: "drc-20"`). A DRC-420 edition is an inscription; there are no balances.

## Authors

Jon Heaven — GitHub [@jonheaven](https://github.com/jonheaven) · X [@jontype](https://x.com/jontype)

If you ship this in a wallet, marketplace or indexer, emit exactly `"p": "drc-420"` and keep the op shapes identical, so every indexer sees one set of collections. License: [MIT](LICENSE).
