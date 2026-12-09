# Building DRC-420 transactions on Dogecoin

Informative. The rules are in [../spec.md](../spec.md) and [INDEXING.md](INDEXING.md); this page is what a wallet or tool needs to produce transactions that indexers accept, with the Dogecoin facts that bite. Dogecoin Core numbers below were read from the Core source (v1.14.7 branch, `policy/policy.h`, `script/script.h`); node operators can override the dust limits.

## 1. Dogecoin facts that shape the design

| Fact | Consequence for DRC-420 |
| --- | --- |
| No SegWit or Taproot. The envelope lives in `vin[0].scriptSig`, pushed under a P2SH redeem. | Every op is a commit (pay to P2SH) then a reveal (spend it). The reveal is the mint. |
| One inscription per transaction (Doginals reads input 0). | No batch mints; one payment pays for one mint. |
| A single script push is at most 520 bytes; a standard scriptSig is at most 1650 bytes. | A committed single-transaction reveal carries about 1,270 payload bytes. DRC-420 bodies are capped at 1,024. |
| Legacy signatures never cover the scriptSig pushes. | That is why ops must use the committed lock ([committed-envelope.md](committed-envelope.md)). |
| Dust: outputs under 1,000,000 koinu (0.01 DOGE) each add a 0.01 DOGE fee; outputs under 100,000 koinu (0.001 DOGE) are non-standard and not relayed. | Royalty outputs should be at least 1,000,000 koinu. See §4. |
| Blocks come about once a minute and short reorgs happen. | Wait several confirmations before treating an edition as final. |
| Amounts are 64-bit koinu (1 DOGE = 100,000,000 koinu). | Sum payments as 64-bit or larger integers. Never use floating point DOGE. |

## 2. Transaction shapes

### Deploy

```text
vin[0]   spends the commit output           <ord> <parts> <mime> (<countdown> <chunk>)+ <sig> <redeem>   (committed lock)
vin[1]   spends the UTXO that holds the SOURCE inscription
vin[2+]  funding, if needed
vout[0]  the ROYALTY RECIPIENT script       (this is the recipient forever; the deploy inscription lands here)
vout[1]  the source goes back to its holder
vout[2+] change
```

- The deploy body is `{"p":"drc-420","op":"deploy","id":"<source>","max":…,"price":…}`.
- **Do not send the source to the recipient by accident.** With ord-style sat flow (Dogex) an inscription lands in the output that contains its first sat. The source's first sat comes after `vin[0]`'s value, so keep `vout[0].value` no larger than `vin[0].value`, then `vout[1]` receives the source. Preview the result in an indexer before broadcasting.
- If the source must keep its exact UTXO value, size `vout[1]` to match.
- The source is only *spent*, not consumed. It can return to the holder in the same transaction.
- Choose `vout[0]` deliberately. It is the royalty address for the life of the collection and cannot be changed. A multisig P2SH or a cold wallet is a good choice. Do not use an exchange address.

### Mint

```text
vin[0]   spends the commit output           (committed lock; the mint body is {"p":"drc-420","op":"mint","id":"<source>"})
vin[1]   (gated deploys only) spends the UTXO that holds a ÐMaps title
vin[2+]  funding, if needed
vout[0]  the minter: the mint inscription lands here
vout[1]  the ROYALTY PAYMENT: the recipient script, value ≥ price
vout[2]  the title goes back to its holder (gated deploys)
vout[3+] change
```

- The payment is an **output of the reveal transaction**. Funding it from the commit output is fine (the commit simply pays `price + fees + postage` to the P2SH). Putting the payment in the commit transaction does **not** count.
- Any outputs paying the recipient script count and are summed, so a payment can be split, but there is no reason to.
- `vout[0].value` must be at least the relay dust limit, like any output.
- Mint of a free collection (`price` 0) needs no payment output.

## 3. Wallet rules

1. **Sign `vin[0]` with `SIGHASH_ALL`.** Indexers do not check the signature type (the block was valid, so the signature was); with `SIGHASH_NONE` or `SINGLE` a relayer could remove or redirect the payment output without breaking the signature. All other inputs: `SIGHASH_ALL` too.
2. **Use a fresh reveal key per op.** Short bodies are pushed as literals, so a reused key would let an observer test guesses against the P2SH hash.
3. **Pre-flight against an indexer, right before signing.** Read the collection: `price`, `recipient`, `gate`, `max`, `minted`. Refuse (or warn loudly) if `minted ≥ max`. Check the recipient script you are about to pay equals the one the index returned, byte for byte.
4. **Say it plainly.** A paid mint that loses a race or underpays is not refunded. Show the remaining supply and the exact payment before the user signs.
5. **Check mempool pressure on the last editions.** Two mints for the last edition: chain order decides. The loser paid.
6. **A mint is not "minted" until an indexer lists it** with its edition. Before that it is just an inscription.
7. **Wait for confirmations** before showing an edition as final. Wait one confirmation of the commit before broadcasting a reveal if you want to be sure the commit is not replaced.
8. **Dust.** Give the royalty output at least 1,000,000 koinu if `price` allows it; otherwise pay `price` exactly in an output no smaller than the relay dust limit (100,000 koinu) and expect an extra fee for outputs under 1,000,000 koinu. A `price` under 100,000 koinu works only because a payment can be larger than `price`.
9. **Never use floating point for DOGE.** Parse a decimal DOGE string into integer koinu with string arithmetic (`"1.5"` → `150000000`) once at the edge, and keep every amount as an integer after that.

## 4. Choosing a price

`price` is whole koinu: `100000000` is 1 DOGE. The JSON profile caps it at `9007199254740991` (about 90 million DOGE). A reasonable floor is `1000000` (0.01 DOGE) so the payment output is not dust.

## 5. A deploy for an existing collection

Any inscription you hold can be a source, including one you bought. If it was already deployed, yours is `already_deployed` and nothing changes; check first with `GET /api/drc420/source/{id}`. Buying a source also buys its existing deploy: its price, supply and recipient are fixed ([spec §7](../spec.md#7-what-can-go-wrong-known-properties)).
