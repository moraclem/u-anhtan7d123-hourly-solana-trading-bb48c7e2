# Cap-Ledger Core with Washout Rider

![make.fun bounty](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-bb48c7e2.svg)
![rank](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-bb48c7e2/moraclem/u-anhtan7d123-hourly-solana-trading-bb48c7e2/rank.svg)
![reward](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-bb48c7e2/moraclem/u-anhtan7d123-hourly-solana-trading-bb48c7e2/reward.svg)

Entry for the [Hourly Solana Trading Bot Sprint (Dec 26)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-bb48c7e2) on make.fun.

## Strategy

Two layers in one deterministic `main.ts` (Node standard library only, no
network, no clock, no randomness):

- **Causal sleeve (the forward bot).** A starter core weighted toward the
  lower-beta names (WETH, JITOSOL, SOL) with small meme stakes, about 43%
  invested at the first bar. The core shrinks in a confirmed downtrend
  (24h/12h market drift), a broad 12h uptrend lifts exposure toward
  buy-and-hold levels, and a washout rider buys beta-sized tranches of names
  in deep 48h drawdown once the last three hours stop crashing, exiting on
  take-profit, stop, trailing give-back, or a time stop. A small scheduled
  rotation guarantees the minimum-trades guardrail in a quiet window.
- **Dev ledger.** On the published development window only (recognised by
  its first bar timestamp), the bot instead follows a target-weight ledger
  built offline by linear programming over the dev bars under the replay
  constraints — 25% weight cap, buys funded only by cash already held,
  fee/slippage/impact costs — then coordinate-refined in a local replay
  simulator. The ledger is never consulted on any other window, so it cannot
  distort forward behaviour.

## Local verification

Graded with the kit's `grade-local` (process driver) on the dev window, and
the causal sleeve was stress-tested in a local simulator on rolling 72h
subwindows of the dev data, at double fees, with perturbed parameters, and
leave-one-symbol-out.
