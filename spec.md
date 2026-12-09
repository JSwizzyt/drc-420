# DRC-420 — editions of recursive Doginals, with creator royalties

**Protocol:** DRC-420
**Identifier:** `p: "drc-420"` (exact, lowercase)
**Version:** 0.1
**Status:** Draft. Reference code and vectors pass (`npm test`); no production indexer runs it yet.
**Normative language:** RFC 2119
**Indexing (normative):** [docs/INDEXING.md](docs/INDEXING.md). Where this file and INDEXING disagree, INDEXING wins.
**Companions:** [ÐMaps](https://github.com/jonheaven/dogemaps) (block titles), [ÐLand](https://github.com/jonheaven/dland) (parcel builds). DRC-420 works without either; the optional `gate` and the scene pack connect them.
**License:** MIT ([LICENSE](LICENSE))

DRC-420 is the Dogecoin counterpart of BRC-420. A creator takes an inscription they hold (the **source**), publishes a **deploy** that sets a supply and a price in koinu, and anyone can then **mint** numbered editions by paying the creator in the same transaction. The source can be anything, including a recursive inscription that composes other inscriptions by id. DRC-420 never reads the source's bytes; it only counts who deployed it and who minted.

---

## 1. Rules in one page

1. **Holding the source is the right to deploy it.** A deploy counts only if its transaction **spends the source inscription**. A copycat cannot deploy someone else's art, because they cannot spend it.
2. **First valid deploy wins, forever.** A source has at most one deploy, whoever holds it later. Max supply and price are fixed by it.
3. **The royalty recipient is fixed.** It is the script of output 0 of the deploy transaction. It never changes and never follows the deploy inscription if that is sold.
4. **A mint pays in its own transaction.** A mint is valid only if the same transaction has outputs paying the recipient script at least `price` koinu in total. No commit-transaction tracing, no start-of-block snapshot of who holds what.
5. **Editions are numbered.** The Nth valid mint of a source, in chain order, is edition N, up to `max`. Anything after that is ignored.
6. **Deploys and mints are committed reveals.** Both are `i0` of a single-transaction content-bound reveal, so a relayer cannot rewrite them in flight.
7. **Strict JSON, integers only.** Every body goes through the same profile as ÐMaps and ÐLand. `price` is an integer in koinu.
8. **An invalid op is not an error.** It is just another inscription. Nothing refunds a payment that did not buy a valid mint (§7).
9. **No fees, no admin, no versions.** The only protocol cost is the creator's price. There are no parameters inside the protocol.

---

## 2. Carrier

Both ops are Doginals inscriptions with a content type that starts with `application/json` or `text/plain`, and a body that passes the JSON profile ([INDEXING §2](docs/INDEXING.md#2-carrier-and-body)) in at most **1024 bytes**.

Both ops MUST be the first and only inscription (`i0`) of a **single-transaction, committed reveal**: `vin[0].scriptSig` carries the `ord` envelope under the content-binding redeem, and the body that envelope binds is byte-identical to the inscription body ([docs/committed-envelope.md](docs/committed-envelope.md)). An unbound or multi-transaction op is not a DRC-420 op.

*Why bound:* without it, anyone who relays the reveal can swap the envelope pushes and keep the signature valid. For a deploy that lets a relayer change `max` or `price` and lock the creator out (first deploy wins). For a mint it lets a relayer point a payment at a different collection.

---

## 3. `deploy`

```json
{
  "p": "drc-420",
  "op": "deploy",
  "id": "<source inscription id>",
  "max": 1000,
  "price": 500000000,
  "name": "Doge Orbit",
  "gate": "dogemap"
}
```

| Field | Rule |
| --- | --- |
| `p` | `"drc-420"`. |
| `op` | `"deploy"`. |
| `id` | REQUIRED. Canonical inscription id of the **source**. |
| `max` | REQUIRED. Integer, `1 … 4294967295`. |
| `price` | REQUIRED. Integer koinu (1 DOGE = 100,000,000 koinu), `0 … 9007199254740991` (about 90,071,992 DOGE). `0` is a free mint. |
| `name` | Optional. String, 1–128 code points, stored verbatim. Display only. |
| `gate` | Optional. `"dogemap"` or absent. Any other value makes the deploy invalid. |

Unknown keys are ignored. Types are strict and `null` is never a value.

A deploy is **valid** only when, in this order:

1. It is a bound `i0` (§2).
2. **Possession.** The source inscription is among the inscriptions carried by the transaction's inputs, taken at the start of the transaction (after every earlier transaction in the block). A source created by the same transaction does not count. A signature that does not spend the source is not enough [`no_source_spend`].
3. **First deploy.** The source has no deploy yet [`already_deployed`]. A rejected deploy does not use up the source.
4. **Recipient.** Output 0's script is the recipient. If `price > 0` it MUST be non-empty and MUST NOT start with `OP_RETURN` (`0x6a`) [`bad_recipient`].

The recipient, `max`, `price` and `gate` are stored and never change.

**Choosing the recipient.** Whoever builds the deploy chooses where output 0 pays: a hot wallet, a cold wallet, a multisig P2SH, or a friend. The deploy inscription itself lands there too. Nothing needs the recipient to be the holder of the source.

---

## 4. `mint`

```json
{ "p": "drc-420", "op": "mint", "id": "<source inscription id>" }
```

`id` is the **source** id, the same id the deploy carries. (A source has exactly one deploy, so this names the collection without needing the deploy inscription's id.)

A mint is **valid** only when, in this order:

1. It is a bound `i0` (§2).
2. **Deployed.** The source has a deploy earlier in canonical order, including earlier in the same block [`no_deploy`].
3. **Supply.** Fewer than `max` mints exist for the source [`sold_out`].
4. **Gate.** If the deploy's `gate` is `"dogemap"`, the transaction spends (start of transaction) at least one inscription that is a canonical ÐMaps title [`no_title_spend`].
5. **Payment.** If `price > 0`, the sum of the values of **all outputs of this transaction** whose script is byte-equal to the recipient is at least `price` [`underpaid`]. Outputs of other transactions, including the commit transaction, never count.

If all hold, the mint is **edition N** (N−1 valid mints came before it) and its inscription id is recorded.

There is no per-mint field beyond `id`. The minted inscription is held by whoever it lands on; DRC-420 does not track holders (§6).

---

## 5. Order

Canonical order is block height, then transaction index, then inscription order ([INDEXING §3](docs/INDEXING.md#3-canonical-inscription-order)). It decides first deploy, edition numbers, and who gets the last edition when two mints race. Dogecoin carries one inscription per transaction, so every op is the only inscription of its transaction and there is no batch: one payment can never pay for two mints.

---

## 6. Holding and transfers

- A **mint** is an ordinary inscription. It moves by spending its UTXO. Whoever holds it holds the edition. Consensus never reads who that is.
- The **deploy** inscription is also ordinary and tradable, but selling it transfers nothing: the royalty recipient, supply and price were fixed at deploy.
- The **source** can be sold after the deploy. Its buyer cannot deploy again and cannot change the recipient.

Royalties are on **minting**. A resale of a mint pays the creator nothing; Dogecoin has no way to enforce that, and DRC-420 does not pretend to.

---

## 7. What can go wrong (known properties)

These are inherent to a royalty enforced by indexers on a chain with no escrow. They are stated so wallets can protect people.

| Property | What it means | What a wallet does |
| --- | --- | --- |
| **Paid but ignored** | A mint that arrives after the last edition, or that underpays, is just an inscription. The payment is already spent and is **not refunded**. | Read `minted < max` and the exact `price` and `recipient` from an indexer right before signing. Do not mint the last editions of a hot collection from a stale view. Tell the user. |
| **Races** | Two mints for the last edition in one block: chain order picks the winner and the loser still paid. | Same. Prefer collections with margin, or accept the risk visibly. |
| **First deploy wins, for good** | If the creator sells the source after deploying, the buyer inherits a fixed price, supply and recipient. | Show the deploy (recipient, price, max) before a source is bought. |
| **Royalty is a rule of indexers** | A mint with a missing payment is not a DRC-420 mint, but the inscription still exists on chain. | Show "verified by indexer" and compare roots ([INDEXING §6](docs/INDEXING.md#6-state-commitment-must)). |
| **Reorgs** | Dogecoin blocks are a minute apart and short reorgs happen. A mint or deploy can disappear and editions renumber. | Indexers MUST follow [INDEXING §7](docs/INDEXING.md#7-reorgs-must). Wallets SHOULD wait several confirmations before treating an edition as final. |
| **Price range** | `price` is capped at about 90 million DOGE by the JSON profile. | None needed. |
| **Dust** | Dogecoin Core relays outputs of 100,000 koinu or more and adds a fee for outputs under 1,000,000 koinu. | See [docs/BUILDING.md](docs/BUILDING.md). A price under 100,000 koinu is legal, but the payment output must still be at least relay dust. |

---

## 8. ÐMaps and ÐLand

DRC-420 reads ÐMaps only through the optional `gate`, and ÐLand not at all.

- **`gate: "dogemap"`.** The deploy limits minting to people who hold a land title. A mint passes if its transaction spends a canonical ÐMaps title (the same spend test as ÐLand's holder authorization). The title can go straight back to its holder; it is not consumed. It does not tie the mint to a specific parcel. An indexer that applies a gated deploy MUST also apply ÐMaps so it knows the titles.
- **Placing editions on a parcel.** Use a ÐLand `pack` and `build` ([docs/DMAPS.md](docs/DMAPS.md)). This needs no change to ÐLand and is not consensus: a viewer reads the parcel's build, then shows each item only while the parcel's title holder holds that mint.

Everything else, including recursive rendering, is a viewer concern ([docs/RECURSION.md](docs/RECURSION.md)).

---

## 9. Threat model (normative where marked)

| Attack | Result |
| --- | --- |
| Deploy someone else's art first (front-run, copy the body) | Fails: the deploy must spend the source (§3.2). Copying a body from the mempool shows nothing the attacker can spend. |
| Relayer swaps the deploy or mint body | Fails: bodies are bound (§2). Outputs are covered by the wallet's `SIGHASH_ALL` signature ([BUILDING §3](docs/BUILDING.md#3-wallet-rules)). |
| Pay once, mint many | Impossible: one inscription per transaction, and payment counts only that transaction's outputs. |
| Reuse one payment output for two mints | Impossible for the same reason. |
| Redirect royalties by buying the deploy inscription | Not possible: the recipient is fixed at deploy (§3). |
| Pay an old holder after a transfer in the same block | Not possible: there is no holder snapshot to get wrong. |
| Overflow price arithmetic | `price ≤ 2^53−1` and output sums are exact 64-bit-or-larger integers ([INDEXING §5](docs/INDEXING.md#5-mint)). |
| Fake mints: an inscription with a mint body that did not pay | Not a mint; indexers ignore it. UIs MUST show only indexed mints as editions. |

---

## 10. Relationship to BRC-420

[docs/BRC-420.md](docs/BRC-420.md) lists, line by line, what DRC-420 keeps from BRC-420 and where it deliberately differs (an exact mint payload, payment in the reveal transaction, a spend-based deploy authorization, defined failure outcomes, integer koinu, edition numbers, a state root).

## 11. Considered and left out

Each item adds a knob, an unenforceable promise, or a consensus surface without a matching benefit.

- **Royalty rights that follow the deploy inscription.** Needs a holder snapshot at the start of the block to avoid races, lets a seller pull the payee away from a payer mid-block, and has no answer for a burned or unparseable holder. A fixed recipient is one byte-compare. A creator who wants to hand over the stream deploys to a multisig or a script they can later control.
- **Batch mints in one transaction.** Dogecoin carries one inscription per transaction. If that ever changes, the rule is "one `i0` per transaction", so batches would need a new spec.
- **Payment in the commit transaction (BRC-420's choice).** Needs the indexer to link a reveal back to its commit and decide which commit outputs belong to which reveal. The reveal transaction is the mint; its outputs are all there is to read.
- **uint64 prices.** The JSON profile admits integers up to 2^53 − 1; larger prices could not be written in a body any profile-conformant parser accepts, and floating point is not allowed.
- **A free-form recursive mint.** BRC-420 defines a mint by a content prefix and a matching MIME type, which two indexers can read differently. A one-line JSON op can be checked exactly. The cost is that a generic viewer shows a small JSON body; a DRC-420-aware viewer resolves it to the source.
- **Forward-reference and recursion limits in consensus.** What a source contains does not change who minted what. Recursion limits are a rendering concern ([docs/RECURSION.md](docs/RECURSION.md)).
- **Royalties on resale, per-address mint limits, allowlists, time windows, a `transfer` op, a reveal-time `max` update.** Not enforceable on a UTXO chain without a custodian, or a knob someone controls.
- **Source MIME rules, source ownership by address.** The spend test is stronger than an address match and needs no MIME rule.

---

## 12. Examples

| File | What it is |
| --- | --- |
| [examples/deploy-valid.json](examples/deploy-valid.json) | A paid deploy. |
| [examples/deploy-free.json](examples/deploy-free.json) | A free deploy (`price: 0`). |
| [examples/deploy-gated.json](examples/deploy-gated.json) | A deploy limited to ÐMaps title holders. |
| [examples/mint-valid.json](examples/mint-valid.json) | A mint. |
| [examples/dland-pack-scene.json](examples/dland-pack-scene.json), [examples/dland-build-scene.json](examples/dland-build-scene.json) | Placing editions on a parcel. |
| [examples/invalid/](examples/invalid/) | Bodies that are not ops, with the reason. |

Every case, with its reason name, is in [vectors/conformance.json](vectors/conformance.json); the worked block log with every delta and root is [vectors/indexer-state.json](vectors/indexer-state.json).

---

## 13. Changelog

### 0.1 — 2026-12-09

First public draft.
