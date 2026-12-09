# Changelog

## 0.1.0 — 2026-12-09

First public draft of DRC-420 (`drc420-state/1`).

| Item | Decision | Why |
| --- | --- | --- |
| Marker | `p: "drc-420"`, exact | Matches the `brc-420` and `drc-20` convention; no case folding |
| Deploy authorization | The deploy transaction **spends the source** | A spend cannot be copied from the mempool and needs no address matching. Same test as ÐLand |
| Royalty recipient | `scriptPubKey` of output 0 of the deploy transaction, fixed | BRC-420's "original deployer" without address decoding; no holder tracking, no snapshots |
| Mint payload | `{"p":"drc-420","op":"mint","id":<source>}` | A one-line JSON op can be checked exactly; BRC-420's prefix-and-MIME rule can be read two ways |
| Payment | Outputs of the mint's own (reveal) transaction, summed | The reveal is the mint; one inscription per Dogecoin transaction means no reuse |
| Carrier | Committed single-transaction `i0` for both ops | A relayer cannot rewrite a deploy or mint in flight |
| Price | Integer koinu, `0 … 2^53 − 1` | The JSON profile admits nothing larger; no floating point |
| Supply | `max` is `1 … 2^32 − 1` | Edition numbers stay u32 |
| Payload cap | 1024 bytes | A committed single-transaction reveal carries about 1,270 payload bytes |
| Gate | Optional `"dogemap"`: the transaction spends a canonical ÐMaps title | One well-defined connection to land; anything else is a ÐLand scene |
| Scenes | ÐLand `pack` + `build`, non-consensus | No change to ÐLand |
| State | Records `D/M`, root `drc420-state/1`, snapshot `drc420-checkpoint/1` | Same construction as `dmaps-state/3` |
| Recursion limits | Non-consensus guidance | The source's bytes never change who minted what |

Considered and left out: see [spec §11](spec.md#11-considered-and-left-out).
