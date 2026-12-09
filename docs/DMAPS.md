# DRC-420 with ÐMaps and ÐLand

Informative, except where it restates a rule in [../spec.md](../spec.md) or [INDEXING.md](INDEXING.md).

[ÐMaps](https://github.com/jonheaven/dogemaps) says who holds each block. [ÐLand](https://github.com/jonheaven/dland) lets that holder attach typed content to the parcel. DRC-420 is a separate protocol with its own marker and its own state root; it needs nothing from either to run. Three optional connections:

## 1. Gated mints (consensus)

A deploy with `"gate": "dogemap"` can be minted only by a transaction that **spends a canonical ÐMaps title** (INDEXING §5, step 5):

- "Canonical title" means a title inscription as ÐMaps defines it: the first `<n>.dogemap` or JSON claim for some block height `n`.
- "Spends" is the same test ÐLand uses for holder authorization: the title inscription is carried by the transaction's inputs at the start of the transaction. A signature from the holder is not enough.
- Any title works. The gate does not name a parcel or a height range. One title can authorize any number of mints, one per transaction.
- The title is not consumed. Send it back to the holder in the same transaction.

This is a land-holders-only drop. It is not a limit of one mint per holder (nothing can enforce that on a UTXO chain); combine it with a `max` and a price.

An indexer that applies a gated deploy MUST know the ÐMaps titles. In Dogex, the ÐMaps and DRC-420 lanes read the same chain, so the gate is one lookup.

## 2. Scenes on a parcel (non-consensus)

An edition on a parcel is a ÐLand `build`. The build's `content` lists items; the viewer draws the ones whose editions the parcel's holder still holds. DRC-420 and ÐLand never see each other's rules.

### The scene pack

A ÐLand `pack` describes the content shape ([ÐLand §7](https://github.com/jonheaven/dland/blob/main/protocols/dland/spec.md)). A scene pack is a pack named `drc420-scene`:

[examples/dland-pack-scene.json](../examples/dland-pack-scene.json)

```json
{
  "p": "dland",
  "op": "pack",
  "name": "drc420-scene",
  "version": "1.0.0",
  "schema": {
    "type": "object",
    "required": ["items"],
    "properties": {
      "items": {
        "type": "array",
        "maxItems": 64,
        "items": {
          "type": "object",
          "required": ["mint"],
          "properties": {
            "mint": { "type": "string", "pattern": "^[0-9a-f]{64}i(0|[1-9][0-9]{0,9})$" },
            "x": { "type": "integer" },
            "y": { "type": "integer" },
            "z": { "type": "integer" },
            "ry": { "type": "integer", "minimum": 0, "maximum": 359 },
            "scale_bps": { "type": "integer", "minimum": 1 }
          }
        }
      }
    }
  },
  "note": "DRC-420 editions placed on a parcel. x, y, z in centimeters; ry in degrees; scale_bps 10000 = 1x."
}
```

A pack is written once; its id is the inscription id of whoever inscribes it. **Canonical scene pack id: not yet inscribed.** Once the author inscribes it, the id is recorded here and in `llms.txt`. Until then, a viewer MAY read the build content of any pack named `drc420-scene` that has this schema.

Everything in `content` is an integer or a string (the ÐLand JSON profile admits nothing else). The units are fixed by this page: positions in centimeters, `ry` in degrees, `scale_bps` in basis points.

### The build

[examples/dland-build-scene.json](../examples/dland-build-scene.json)

```json
{
  "p": "dland",
  "op": "build",
  "parcel": 6197585,
  "title": "<the parcel's title inscription id>",
  "pack": "<the scene pack id>",
  "content": {
    "items": [
      { "mint": "<mint inscription id>", "x": 0, "y": 0, "z": 0, "ry": 90, "scale_bps": 10000 }
    ]
  }
}
```

The build follows ÐLand's authorization: `i0` of a committed reveal that spends the title at the start of the transaction. `parcel` and `title` identify the land; `pack` is the scene pack's inscription id; the content is the list of editions.

### Viewer rule

For each item, a viewer SHOULD:

1. Look up `mint` with `GET /api/drc420/mint/{mint_id}`. Skip it if it is not a listed mint.
2. Skip it unless the mint inscription is held by the same address that holds the parcel's title. A title sold to someone else takes the scene with it; an edition sold away stops appearing on that parcel without any new transaction.
3. Draw the mint's source ([RECURSION.md](RECURSION.md)) at the item's position.

This is a display rule. Nothing about it is consensus, and it never touches the DRC-420 or ÐLand state roots.

## 3. The block picture

[ÐMaps' block picture](https://github.com/jonheaven/dogemaps/blob/main/docs/extensions/block-mondrian.md) is a different layer and needs nothing from here.
