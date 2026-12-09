# Recursive sources and rendering

Informative and **not consensus**. DRC-420 never reads the bytes of a source. A source can be an image, a page, or a recursive inscription that composes other inscriptions by id; who deployed it and who minted editions is decided without opening it. This page is guidance for the gateways, wallets and explorers that draw a source or a mint.

## 1. What a recursive inscription is

An HTML, SVG, JavaScript or CSS inscription can reference other inscriptions by relative path, so one small inscription can compose big ones that are already on chain. A source built this way is a **composite asset**. Its children are ordinary inscriptions, each addressed by id.

Dogex serves these paths ([Dogex API](https://dogex.command.dog)):

| Path | Returns |
| --- | --- |
| `/content/{id}` | the inscription's raw bytes with its content type |
| `/api/doginals/r/inscription/{id}` | its metadata as JSON |
| `/api/doginals/r/children/{id}` | its children |

Other gateways may differ. Use the ones your target indexer documents.

## 2. Ids

Reference children by canonical id only: 64 lowercase hex, `i`, an index with no leading zero (`^[0-9a-f]{64}i(0|[1-9][0-9]{0,9})$`). A malformed or uppercase id is a different string and MUST NOT be resolved by normalizing it.

## 3. Gateway limits (RECOMMENDED)

A recursive source is code written by whoever inscribed it. A gateway SHOULD:

| Limit | Value |
| --- | --- |
| Depth (root = 0) | at most 8; a deeper reference returns 404 |
| Total inscriptions fetched for one render | at most 256 |
| Cycles | an id that is already in the current call path aborts the branch |
| Bytes fetched for one render | a fixed cap the gateway chooses |
| Time for one render | a fixed cap the gateway chooses |

These are **not** protocol rules. Two gateways with different limits show different pictures of the same asset, and that is allowed. The edition list and the state root do not change.

**There is no "forward reference" rule.** A child either exists in the indexer when the render happens or it does not (404). A 404 MUST NOT be cached permanently: a child can appear later, and a reorg can remove one that was there.

## 4. Safety

- Render HTML and SVG in a sandboxed frame with no network access beyond the gateway and no access to the wallet. Disable external `http(s)` loads and `file:` URLs. `data:` URIs are not a way around the limits above.
- Never run a source's script with the user's wallet in the same origin.
- Show "verified by indexer" only for editions the DRC-420 index lists. A fake inscription with a mint body is not a mint.

## 5. Rendering a mint

A mint body is a small JSON object. A DRC-420-aware viewer renders a mint like this:

1. Look it up: `GET /api/drc420/mint/{mint_id}` returns the source, the edition, and the deploy.
2. Draw the source with the rules above.
3. Show `edition / max`, the collection `name` if the deploy has one, the price and the recipient.

A viewer that does not know DRC-420 sees the mint body as text. That is the cost of an exact mint payload ([BRC-420.md](BRC-420.md)).

## 6. Composite assets and royalties

Deploy the composite itself, not its children. A creator who wants royalties on a character made of a body, a hat and a background deploys the composite source; the children can be anyone's inscriptions and can themselves be deployed collections. DRC-420 does not split a mint's payment between them. A creator who wants to share a royalty gives output 0 to a shared script (a multisig P2SH).

## 7. Resource formats

BRC-420's metaverse resource format (XML `<metaverse>`, `<appdata>`, `<metaversepreview>` blocks) is a content format, not a protocol rule. A DRC-420 source MAY use it. DRC-420 does not read it.
