# DRC-420 collection records on Dogecoin mainnet

**Status: proposal for maintainer review.** This document does not change the
editions rules, records, vectors, or `drc420-state/1` root in this repository.
It records a second, already-inscribed use of `p: "drc-420"` so indexers can
recognise and display those assets, and asks how (or whether) the two modes
should share normative state.

Only public inscription content and a public delivered-box list are described
here. No website or indexer implementation is included.

## 1. Why this exists

Draft 0.1 defines editions of one source inscription (`deploy` / `mint`) and
states that mainnet may not have DRC-420 yet. Dogecoin mainnet already carries
production `drc-420` collection records: a deploy, a fixed design pool, a 3D
model and preview, and numbered boxes made of ten item inscriptions plus one
box record. Public references are in
[`../vectors/mainnet-collections.json`](../vectors/mainnet-collections.json).

Two incompatible readings of one identifier help nobody. The proposal is one
protocol with two clearly separated modes:

- **Editions mode:** Draft 0.1 as written.
- **Collection mode:** the `pool`, `item`, and collection `box` records below,
  exactly as inscribed. Inscribed bytes cannot be retrofitted to a later
  carrier or payload rule.

## 2. Shared ground

Both modes use exact `"p":"drc-420"`, a deploy naming a source inscription,
`max`, `name`, and a price in koinu; one deploy per source; fixed terms;
ownership by holding an inscription's coin; and no royalty enforced by
Dogecoin consensus.

The differences that an indexer must not paper over are:

| Point | Editions (Draft 0.1) | Inscribed collection |
| --- | --- | --- |
| Operations | `deploy`, `mint` | `deploy`, `pool`, `item`, `box` |
| Deploy `price` | integer koinu | decimal string of koinu (`"0"` for the flagship) |
| Extra deploy fields | unknown keys ignored | `v: 1`; optional `royalty: {address, bps}` |
| Deploy authorisation | reveal spends the source | flagship did not spend its source |
| Carrier | bound single-transaction reveal, at most 1024 bytes | standard Doginals commit/reveal; pool and box records can exceed 1024 bytes |
| Royalty | mint price to deploy output 0 | declared resale royalty, honoured only by marketplaces that implement it |
| Official membership | pure function of chain | contents are chain-verifiable; official boxes also need the delivered list (§6) |

## 3. Proposed common deploy

For future work, parsers could accept `price` as either a non-negative integer
or a canonical decimal string of koinu, define `v` and optional
`royalty: {"address", "bps"}` (`bps` 0–10000), and let an explicit
`royalty.address` govern a declared resale royalty while deploy output 0
remains the editions recipient default.

Draft 0.1's spend-the-source authorisation is the stronger rule and should
govern future deploys. The existing flagship deploy,
`802fe0fdcdf361c4295396c0a57f393008ab7a4072ce1e8312817476665d1b2di0`,
would need recognition by inscription ID as one named genesis exception, not
a general loophole. Its JSON body was inscribed as `text/plain`; collection
item and box records are `application/json`.

That paragraph is a proposal, not a claim that Draft 0.1 already says it.
Until the maintainer adopts a consensus change, editions indexers should keep
applying Draft 0.1 unchanged.

## 4. Collection records

Unknown top-level fields are ignored. Known fields that are malformed make the
record invalid rather than something to guess at. Hashes are SHA-256 of the
referenced inscription content bytes, lowercase hex.

### 4.1 Pool

One inscription naming the fixed design pool:

```json
{"collection":"doge-box-flagship","designs":[{"colors":["Classic Red"],"name":"Santa's First Hat","rareColorway":"Aurora Red Shimmer","slug":"santas-first-hat","tier":"Legendary"}],"op":"pool","p":"drc-420","v":1}
```

The example is shortened to one design and one colour. Each design has
`slug`, `name`, `tier`, `colors`, and `rareColorway` (a string or `null`).
The inscribed pool, not a server copy, is the source for designs and
colourways.

### 4.2 Item

```json
{"colorway":"Classic Red","design":"santas-first-hat","finish":"normal","op":"item","p":"drc-420","v":1}
```

`design` must be a pool slug. `finish` is `normal` or `rare`. `colorway` must
be one of that design's `colors`, or its `rareColorway` at the rare finish.
An item names no box and declares no royalty by itself.

### 4.3 Box

Current (v1.2-shaped) records carry:

- `p: "drc-420"`, `op: "box"`, `v: 1`
- `box`: integer serial, at least 1
- `collection: {"id", "supply"}`
- `deploy`: governing deploy inscription ID
- `items`: exactly ten `{"n", "s"}` entries, where `n` is an item inscription
  number and `s` is the SHA-256 of that item's content bytes
- `preview: {"image":{"id","sha256"}, "model":{"id","sha256"}}`
- `royalty: {"address", "bps"}`

Earlier inscribed shapes stay readable: v1 has `box` and `items`; v1.1 adds
`collection` and `royalty`; v1.2 adds `deploy` and `preview`. Reject a box
with other than ten items, a non-integer or negative item number, a hash that
is not 64 lowercase hex characters, or malformed known fields.

A box and its ten items are eleven separate inscription coins. Transferring
the box coin does not transfer the items; a viewer or marketplace must show
which coins are actually held or included in a sale.

## 5. Viewing and verifying contents

1. Fetch the inscribed pool and cache it; it never changes.
2. For each box item, resolve inscription number `n`, fetch the content
   bytes, and require SHA-256 to equal `s`. Inscription numbers are
   source-assigned, so check a second source before treating a mismatch as
   fatal. The hash is the authority; the number is the locator.
3. Parse each item against the pool.
4. Where `preview` is present, fetch the model and image by inscription ID
   and verify each `sha256` before rendering. Dogecoin has no Ordinals-style
   recursion endpoints: these are hash-verified references resolved by
   software, not content loaded on chain.

## 6. Official status, stated plainly

Shape is not provenance. Anyone can inscribe pool-shaped items and a
box-shaped record pointing at the public deploy. No box field is
issuer-signed, so an indexer must not label a box official from shape, deploy
pointer, or provenance alone.

Official Doge Boxes are the delivered boxes listed at
`GET https://dogenames.market/api/doge-box` (box number and box inscription
ID only). Chain data then verifies exactly what each listed box contains.
The selection of items was recorded by the issuer before payment and was not
committed on chain, so chain data cannot verify the draw itself. This is a
real limitation and the main reason collection membership should not be
silently folded into the pure-chain editions state root.

## 7. Royalty

Every Doge Box carries a 5% creator royalty declaration (`bps: 500`) in its
on-chain record. On a marketplace that honours it, the sale transaction
should pay the declared address `floor(price * bps / 10000)` koinu as its own
output. Wallet-to-wallet transfers pay none, and Dogecoin consensus enforces
none.

## 8. Questions for the maintainer

1. Should collection records remain a documented non-consensus mode, get a
   second state root, or enter a future root only after issuer authentication
   is defined for new collections?
2. Should future collection deploys require the bound carrier where payload
   size allows it, while pool/box records keep standard Doginals
   commit/reveal?
3. Is the named flagship genesis exception acceptable, with spend-proof
   required for every future deploy?
4. Should credit be shared if the modes are unified?

Public user and integration documents: <https://dogenames.market/protocols/>
and <https://dogenames.market/dogebox/>.
