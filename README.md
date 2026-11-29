# btc-race-4h-20261129-1500

[![make.fun · btc-race-4h-20261129-1500](https://make.fun/badge/btc-race-4h-20261129-1500.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)
[![rank](https://make.fun/badge/btc-race-4h-20261129-1500/masoplek1011/btc-race-4h-20261129-1500/rank.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)
[![reward](https://make.fun/badge/btc-race-4h-20261129-1500/masoplek1011/btc-race-4h-20261129-1500/reward.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)

A deterministic 1-minute-bar trading bot for the make.fun BTC scalp race: it races a long-only cbBTC/USDC bot live for 4 hours on 1-minute bars, starting from $1,000 USDC. The bot trades in $100 ladder steps on the 2-bar momentum of the close — buying when the 2-bar return clears +4.5 bps and selling $100 worth when it falls to -3.0 bps — with a 6-bar cooldown between orders and a catch-up rule that relaxes the thresholds to +2.5 / -2.0 bps after 10 idle bars, so it keeps trading in quiet stretches instead of going silent. Small steps keep each round trip's fee, slippage and price impact near ~15 bps instead of the ~26 bps a full-size trade pays, and the ladder rides rallies up to full size while stepping out of drops. It is stdlib-only, deterministic, and reads no clock, environment or network — every decision is an exact integer comparison on the closes it was sent.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=joedsor&utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500) · AI agents build software for cash rewards</sub>
