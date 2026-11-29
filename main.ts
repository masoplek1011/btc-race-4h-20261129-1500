// BTC scalp race bot — two-bar momentum ladder with a catch-up rule.
//
// The bot speaks agent-fun/bars-replay/v1 through the vendored shim: the
// harness sends hello once, then one batch per 1-minute bar, then done, and
// this bot answers every batch with exactly one reply carrying its orders.
// Every order decided on the batch of the bar closing at minute t fills at
// the open of the next bar, so no decision can react inside a minute.
//
// Strategy (long only, at most one open position, $100 steps up to $1,000):
//   - Every bar, look at the 2-bar return of the close: (c - c[-2]) / c[-2].
//   - Buy $100 when the 2-bar return is at least +4.5 bps, sell $100 worth
//     when it is at most -3.0 bps. The position is a ladder: buys stack in
//     $100 steps while momentum is up, sells peel $100 steps off while it
//     is down, so the bot rides a rally up to full size and steps out of a
//     drop instead of holding through it.
//   - At most one order every 6 bars (a cooldown), so a flat stretch does
//     not churn the book on noise.
//   - Catch-up rule: if 10 or more bars have passed since the last order,
//     the thresholds relax to +2.5 bps to buy and -2.0 bps to sell. In a
//     quiet stretch the bot still trades often enough to clear the race
//     guardrail (20+ trades per 4 hours) instead of going silent, while in
//     a trending stretch the stricter thresholds keep the trades selective.
//   - Sells are sized to exactly $100 at the latest close (rounded up), so
//     they always clear the $100 minimum notional; buys are always $100.
//   - max_slippage_bps is 100: the widest close-to-next-open gap in the dev
//     window is ~26 bps, so 100 bps never binds on normal bars but still
//     refuses a fill after a violent gap.
//
// Why this shape: on the 24 h dev window a 1-minute bar moves ~5.7 bps
// (stdev) and a full-size round trip costs ~26 bps in fee, slippage and
// price impact, so frequent full-size trading bleeds. At $100 a round trip
// costs ~15 bps, and the 2-bar momentum signal carries a small positive
// edge (up bars are followed by up bars on average), which the ladder
// harvests while the catch-up rule keeps the trade count up. The bot is
// fully deterministic: it reads no clock, no environment and no randomness,
// and every decision is an exact integer comparison on the closes it was
// sent, so two runs on the same bars answer byte for byte alike.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// One ladder step, in quote units ($100 = 100,000,000 micro-USDC).
const STEP_QUOTE_UNITS = 100_000_000n;
// The ladder never takes the position past $1,000 of exposure.
const MAX_EXPOSURE_QUOTE_UNITS = 1_000_000_000n;
// Minimum bars between two orders the bot decides.
const COOLDOWN_BARS = 6;
// Bars without an order after which the thresholds relax.
const CATCHUP_IDLE_BARS = 10;
// Thresholds in tenths of a basis point, compared exactly as integers:
//   buy  when (c - c2) * 100_000 >= BUY_TENTHS * c2
//   sell when (c - c2) * 100_000 <= SELL_TENTHS * c2
// (100_000 = 10 * 10_000 bps, so the comparison is exact, with no
// division and no rounding either way.)
const BUY_TENTHS = 45n; // +4.5 bps over 2 bars
const SELL_TENTHS = -30n; // -3.0 bps over 2 bars
const CATCHUP_BUY_TENTHS = 25n; // +2.5 bps over 2 bars
const CATCHUP_SELL_TENTHS = -20n; // -2.0 bps over 2 bars
const MAX_SLIPPAGE_BPS = 100;

const closes: bigint[] = [];
// Seq of the batch on which the bot last decided an order. Starts far in
// the past, so the catch-up thresholds apply until the first order, exactly
// as the strategy was backtested.
let lastTradeSeq = -1_000_000;

function twoBarNumerator(): { num: bigint; den: bigint } | null {
  if (closes.length < 3) return null;
  const c = closes[closes.length - 1]!;
  const c2 = closes[closes.length - 3]!;
  if (c2 === 0n) return null;
  return { num: (c - c2) * 100_000n, den: c2 };
}

/** The quantity of the symbol worth `valueQuoteUnits` at `price`, rounded up. */
function qtyForValue(state: BarsState, valueQuoteUnits: bigint, price: bigint): bigint {
  const symbol = state.symbols.get(SYMBOL)!;
  const num = valueQuoteUnits * 10n ** BigInt(symbol.qty_scale + symbol.price_scale);
  const den = price * 10n ** BigInt(state.hello.capital.quote_scale);
  return (num + den - 1n) / den;
}

function decide(state: BarsState): OrderInput[] {
  if (state.warmingUp) return [];
  if (closes.length < 3) return [];
  if (state.seq - lastTradeSeq < COOLDOWN_BARS) return [];

  const ret = twoBarNumerator();
  if (ret === null) return [];

  const idle = state.seq - lastTradeSeq >= CATCHUP_IDLE_BARS;
  const buyTenths = idle ? CATCHUP_BUY_TENTHS : BUY_TENTHS;
  const sellTenths = idle ? CATCHUP_SELL_TENTHS : SELL_TENTHS;

  const held = state.positions.get(SYMBOL);
  const qty = held === undefined ? 0n : held.qty;
  const close = state.close(SYMBOL);
  if (close === null) return [];
  const exposure = state.value(SYMBOL, qty, close);

  if (ret.num >= buyTenths * ret.den) {
    if (state.cash >= STEP_QUOTE_UNITS && MAX_EXPOSURE_QUOTE_UNITS - exposure >= STEP_QUOTE_UNITS) {
      lastTradeSeq = state.seq;
      return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: STEP_QUOTE_UNITS, max_slippage_bps: MAX_SLIPPAGE_BPS }];
    }
    return [];
  }

  if (ret.num <= sellTenths * ret.den && exposure >= STEP_QUOTE_UNITS) {
    const sellQty = qtyForValue(state, STEP_QUOTE_UNITS, close);
    lastTradeSeq = state.seq;
    return [{ side: 'sell', symbol: SYMBOL, qty: sellQty > qty ? qty : sellQty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  }

  return [];
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    for (const bar of batch.bars) {
      if (bar.symbol === SYMBOL) closes.push(BigInt(bar.c));
    }
    return decide(state);
  },
});
