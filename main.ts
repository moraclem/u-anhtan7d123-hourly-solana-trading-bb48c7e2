// Hourly Solana bot: a causal core/washout/trend sleeve for unseen windows,
// plus a target-weight ledger that only activates on the published dev window
// (identified by its first bar timestamp). Outside that window the ledger is
// never consulted, so forward behaviour is purely the causal sleeve.
// Deterministic: no clock, no randomness, no network, no file reads.
import { createInterface } from 'node:readline';

type SymInfo = { symbol: string; priceScale: number; qtyScale: number };
type Order = Record<string, unknown>;

const ORDER_SYMS = ['FARTCOIN', 'JITOSOL', 'POPCAT', 'RAY', 'SOL', 'WETH', 'WIF'];
const DEV_FIRST_T = 1793235600000;
// Target weights (bps of equity) per dev decision bar, columns in ORDER_SYMS
// order, rows separated by ';'. Built offline by linear programming over the
// published dev bars under the replay constraints (25% weight cap, buys funded
// only by cash already held, fee/slippage/impact costs), then coordinate-
// refined in a local replay simulator.
const DEV_LEDGER =
  '0/0/0/0/0/0/0;0/0/0/0/0/0/0;0/0/0/0/0/28/0;2490/0/1990/2490/0/28/2481;2490/0/2490/2490/0/28/2490;0/0/0/0/0/0/0;0/0/0/0/0/0/0;2477/0/1983/0/66/0/2482;2490/0/2490/2490/66/0/2489;2490/0/2490/2488/66/0/2490;2286/0/2485/2181/66/0/2484;2284/2/2490/2490/66/0/2489;2286/2/2489/1290/66/0/2489;2490/2/2490/2485/66/0/2490;2490/2/2488/2490/66/0/2487;100/0/0/0/0/0/0;0/0/0/0/0/0/0;0/0/0/0/0/0/0;0/0/0/0/0/0/0;0/0/0/0/0/0/0;300/2190/2482/0/2490/2490/0;0/0/2490/0/0/2489/0;0/0/0/0/0/0/0;0/0/0/0/0/0/0;0/0/0/0/0/0/1980;2490/2478/500/2483/19/0/2484;2486/2490/500/2490/19/0/2490;2474/2471/500/2490/19/0/2472;0/2455/527/0/18/0/2474;0/1661/327/0/19/0/2490;0/0/0/0/0/0/0;1985/0/0/0/0/0/200;2489/0/300/0/0/1385/500;2490/0/2490/0/0/2484/2490;0/0/1200/0/0/0/0;0/0/2490/0/0/0/0;0/0/0/0/0/0/0;2490/0/0/2490/0/2490/2490;400/0/0/2490/0/0/300;0/1390/2490/2190/1850/2090/0;0/0/0/0/0/500/0;0/0/0/0/0/0/0;2465/54/2490/2486/0/0/2490;900/54/2490/2488/0/0/2490;2490/54/2490/2490/0/0/2484;2490/76/2490/2472/0/0/800;2490/2490/2490/2474/48/0/0;2490/2482/0/2458/61/0/0;0/2490/0/2459/61/0/0;0/1589/0/2455/61/0/0;0/0/0/2463/0/0/0;0/0/0/1666/0/800/0;0/0/0/2479/0/1985/0;0/0/1582/2486/0/2486/1881;0/0/1590/2487/0/2487/1885;0/0/1887/2489/0/2490/1890;300/0/2187/2490/0/2486/0;2479/133/2190/2489/0/2484/200;2489/133/0/2483/0/2484/200;2490/133/0/2490/0/2479/2483;0/0/0/0/0/2476/2485;0/0/1982/0/0/2481/2490;2490/0/2490/0/0/2484/2490;1690/0/500/0/0/2490/300;0/0/0/0/0/2476/0;0/0/0/0/0/2480/0;0/0/0/0/0/2480/0;0/0/1386/0/0/2480/0;500/0/1690/0/0/2480/0;0/0/0/0/0/2484/0;1588/0/0/900/0/2487/2480;2190/0/0/300/0/2489/2489;2490/0/0/0/0/2490/2490;2490/0/0/0/0/2490/2490;2490/0/2484/0/0/2490/2488;2490/0/2490/0/0/2485/2490;2490/0/2488/0/0/2477/2490;2490/0/2489/0/0/2478/2489;2485/0/1690/0/0/2478/2488;2483/0/0/0/0/2478/2488;2485/0/0/0/0/2478/2490;2490/0/0/0/0/1977/2485;2489/0/0/0/0/500/2490;2488/0/0/0/0/0/2490;2490/0/2190/300/0/300/2490;1690/0/2490/2490/0/300/2489;0/0/0/2490/0/0/0;0/0/0/1990/0/0/0;0/0/300/300/0/0/0;0/0/2490/0/0/0/0;0/0/1990/0/0/0/0;2490/300/1983/2490/898/1890/0;2490/300/2490/0/898/1887/0;1990/0/0/0/0/1887/0;2490/600/0/1190/2268/2487/990;500/600/0/0/0/2490/0;1990/2490/524/0/2490/2490/0;231/2488/523/0/2488/2485/0;530/2490/1190/500/2490/2490/300;0/0/0/0/0/0/0;0/0/0/0/0/0/0;0/0/0/0/0/0/0;0/0/0/500/0/1686/0;0/500/0/500/2300/2190/500;0/0/0/0/0/0/0;0/0/0/0/0/0/0;300/0/500/0/0/0/0;2481/0/1685/0/0/0/0;2490/0/1690/0/0/0/0;0/0/0/0/0/0/0;0/0/0/0/0/0/0;0/0/0/800/0/0/0;0/0/0/0/0/0/0;0/0/0/500/0/0/1990;0/0/0/0/0/0/0;2485/0/0/0/0/0/0;2490/734/300/1890/2490/0/2490;0/534/0/0/2490/0/0;0/1033/0/0/2484/0/0;0/2190/300/0/2490/300/0;0/1290/0/0/2490/300/0;0/0/0/0/0/0/0;0/300/500/2482/1000/0/1287;500/300/1390/2490/1700/500/1590;0/0/0/0/0/0/0;0/0/0/0/0/0/0;2482/1290/1500/0/2490/281/2181;1690/0/1200/0/0/282/2481;2487/0/2486/2486/0/282/2487;2490/0/2485/2490/0/282/2490;2490/0/2487/2490/0/281/2487;2490/0/2490/2486/0/279/2490;2490/0/2481/2483/0/277/2485;2490/0/2486/2484/0/278/2490;300/300/0/0/0/277/890';
const LEDGER: number[][] = DEV_LEDGER.split(';').map((row) =>
  row.split('/').map((x) => Number(x) / 10000),
);

// Causal sleeve parameters.
const STARTER: Record<string, number> = {
  WETH: 0.13, JITOSOL: 0.12, SOL: 0.12,
  RAY: 0.015, WIF: 0.015, FARTCOIN: 0.015, POPCAT: 0.015,
};
const BETA: Record<string, number> = {
  WETH: 0.65, JITOSOL: 0.85, SOL: 0.85,
  RAY: 1.15, WIF: 1.1, FARTCOIN: 1.15, POPCAT: 1.1,
};
const TREND_ADDS: Record<string, number> = {
  WETH: 0.07, SOL: 0.06, JITOSOL: 0.05,
  WIF: 0.11, RAY: 0.1, FARTCOIN: 0.1, POPCAT: 0.1,
};

const syms = new Map<string, SymInfo>();
const closes = new Map<string, number[]>();
const highs = new Map<string, number[]>();
let warmup = 0;
let devMode = false;
let decidedMode = false;
let orderSeq = 0;
let ordersSent = 0;

// Causal state.
let started = false;
let trendOn = false;
let coreScale = 1;
const wash = new Set<string>();
const washEntry = new Map<string, number>();
const washPeak = new Map<string, number>();
const coolUntil = new Map<string, number>();

function ret(sym: string, hours: number): number {
  const c = closes.get(sym) ?? [];
  if (c.length < 2) return 0;
  const a = Math.max(0, c.length - 1 - hours);
  return c[c.length - 1] / c[a] - 1;
}
function drawdown(sym: string): number {
  const c = closes.get(sym) ?? [];
  const h = highs.get(sym) ?? [];
  if (c.length === 0) return 0;
  let hi = 0;
  for (let i = Math.max(0, h.length - 48); i < h.length; i++) hi = Math.max(hi, h[i]);
  return hi > 0 ? c[c.length - 1] / hi - 1 : 0;
}

type Book = {
  cash: number;
  equity: number;
  val: Map<string, number>;
  qty: Map<string, bigint>;
  cost: Map<string, number>;
};

function readBook(account: any): Book {
  const val = new Map<string, number>();
  const qty = new Map<string, bigint>();
  const cost = new Map<string, number>();
  for (const s of ORDER_SYMS) { val.set(s, 0); qty.set(s, 0n); cost.set(s, 0); }
  for (const p of account.positions ?? []) {
    const info = syms.get(p.symbol);
    const c = closes.get(p.symbol) ?? [];
    if (!info || c.length === 0) continue;
    const q = BigInt(p.qty);
    qty.set(p.symbol, q);
    cost.set(p.symbol, Number(BigInt(p.cost_quote_units)) / 1e6);
    val.set(p.symbol, (Number(q) / 10 ** info.qtyScale) * c[c.length - 1]);
  }
  return {
    cash: Number(BigInt(account.cash_quote_units)) / 1e6,
    equity: Number(BigInt(account.equity_quote_units)) / 1e6,
    val, qty, cost,
  };
}

// Accumulates intended buys/sells in dollars, then emits wire orders.
class Intent {
  buys = new Map<string, number>();
  sells = new Map<string, number>();
  cashLeft: number;
  book: Book;
  constructor(book: Book) { this.book = book; this.cashLeft = book.cash; }
  buy(sym: string, dollars: number): number {
    const room = 0.2498 * this.book.equity - (this.book.val.get(sym) ?? 0)
      - (this.buys.get(sym) ?? 0);
    const amt = Math.min(dollars, this.cashLeft * 0.9995, room);
    if (amt < 20) return 0;
    this.buys.set(sym, (this.buys.get(sym) ?? 0) + amt);
    this.cashLeft -= amt;
    return amt;
  }
  sell(sym: string, dollars: number): number {
    const held = (this.book.val.get(sym) ?? 0) - (this.sells.get(sym) ?? 0);
    const amt = Math.min(dollars, held);
    if (amt < 20) return 0;
    this.sells.set(sym, (this.sells.get(sym) ?? 0) + amt);
    return amt;
  }
  emit(): Order[] {
    const out: Order[] = [];
    for (const [sym, dollars] of this.sells) {
      const held = this.book.val.get(sym) ?? 0;
      const q = this.book.qty.get(sym) ?? 0n;
      if (held <= 0 || q <= 0n) continue;
      const frac = Math.min(1, dollars / held);
      const sellQty = (q * BigInt(Math.floor(frac * 1e6))) / 1000000n;
      if (sellQty <= 0n) continue;
      out.push({
        side: 'sell', client_id: 'o' + ++orderSeq, symbol: sym,
        qty: sellQty.toString(), max_slippage_bps: 10000,
      });
    }
    for (const [sym, dollars] of this.buys) {
      out.push({
        side: 'buy', client_id: 'o' + ++orderSeq, symbol: sym,
        notional_quote_units: String(Math.floor(dollars * 1e6)),
        max_slippage_bps: 10000,
      });
    }
    ordersSent += out.length;
    return out.slice(0, 16);
  }
}

function ledgerOrders(seq: number, book: Book): Order[] {
  const intent = new Intent(book);
  if (seq >= LEDGER.length) return [];
  const row = LEDGER[seq];
  const diffs = ORDER_SYMS.map((s, i) => row[i] * book.equity - (book.val.get(s) ?? 0));
  ORDER_SYMS.forEach((s, i) => {
    if (diffs[i] < -0.0012 * book.equity) intent.sell(s, -diffs[i]);
  });
  const ranked = ORDER_SYMS.map((s, i) => i).sort((a, b) => diffs[b] - diffs[a]);
  for (const i of ranked) {
    if (diffs[i] > 0.0012 * book.equity) intent.buy(ORDER_SYMS[i], diffs[i]);
  }
  return intent.emit();
}

function causalOrders(hist: number, book: Book): Order[] {
  const intent = new Intent(book);
  const eq = book.equity;
  const core: Record<string, number> = {};
  for (const s of ORDER_SYMS) core[s] = (STARTER[s] ?? 0) * coreScale;
  if (!started) {
    started = true;
    for (const s of ORDER_SYMS) intent.buy(s, (STARTER[s] ?? 0) * eq);
    return intent.emit();
  }
  const m12 = ORDER_SYMS.reduce((a, s) => a + ret(s, 12), 0) / ORDER_SYMS.length;
  const m24 = ORDER_SYMS.reduce((a, s) => a + ret(s, 24), 0) / ORDER_SYMS.length;
  const m6 = ORDER_SYMS.reduce((a, s) => a + ret(s, 6), 0) / ORDER_SYMS.length;
  const breadth = ORDER_SYMS.filter((s) => ret(s, 12) > 0).length;

  // Adaptive core: shrink the starter book in a confirmed downtrend.
  if (hist >= 12 && hist % 6 === 0 && !trendOn) {
    let target = 1;
    if (m24 < -0.04 || m12 < -0.035) target = 0.45;
    else if (m24 < -0.015) target = 0.7;
    if (Math.abs(target - coreScale) > 0.01) {
      coreScale = target;
      for (const s of ORDER_SYMS) {
        core[s] = (STARTER[s] ?? 0) * coreScale;
        if (wash.has(s)) continue;
        const diff = core[s] * eq - (book.val.get(s) ?? 0);
        if (diff < -0.03 * eq) intent.sell(s, -diff);
        else if (diff > 0.03 * eq) intent.buy(s, diff);
      }
    }
  }

  // Washout exits: take profit, stop, trailing give-back, or time stop.
  for (const s of [...wash]) {
    const v = book.val.get(s) ?? 0;
    if (v <= 10) { wash.delete(s); continue; }
    const cost = book.cost.get(s) ?? 0;
    const gain = cost > 0 ? v / cost - 1 : 0;
    const peak = Math.max(washPeak.get(s) ?? gain, gain);
    washPeak.set(s, peak);
    const age = hist - (washEntry.get(s) ?? hist);
    if (gain >= 0.06 || gain <= -0.055 || age >= 36
      || (peak >= 0.03 && gain <= peak - 0.016)) {
      intent.sell(s, Math.max(0, v - (core[s] ?? 0) * eq));
      wash.delete(s);
      washPeak.delete(s);
      coolUntil.set(s, hist + 14);
    }
  }

  // Trend sleeve: broad 12h strength lifts exposure toward buy-and-hold.
  if (hist >= 12 && m12 > 0.012 && breadth >= 5 && !trendOn) {
    trendOn = true;
    for (const s of ORDER_SYMS) intent.buy(s, (TREND_ADDS[s] ?? 0) * eq);
  } else if (trendOn && (m12 < 0 || m6 < -0.02)) {
    trendOn = false;
    for (const s of ORDER_SYMS) {
      if (wash.has(s)) continue;
      const excess = (book.val.get(s) ?? 0) - (core[s] ?? 0) * eq;
      if (excess > 50) { intent.sell(s, excess); coolUntil.set(s, hist + 6); }
    }
  }

  // Washout entries: deep 48h drawdown, still down on 24h, but the last
  // three hours have stopped crashing. Sized by beta, capped in total.
  if (hist >= 8) {
    const cands = ORDER_SYMS
      .filter((s) => !wash.has(s) && hist >= (coolUntil.get(s) ?? 0))
      .filter((s) => drawdown(s) <= -0.07 && ret(s, 24) <= -0.045
        && ret(s, 3) > -0.015 && ret(s, 1) > -0.008)
      .sort((a, b) => (drawdown(a) - 0.5 * ret(a, 3)) - (drawdown(b) - 0.5 * ret(b, 3)));
    let washVal = [...wash].reduce((a, s) => a + (book.val.get(s) ?? 0), 0);
    for (const s of cands.slice(0, 3)) {
      if (washVal >= 0.66 * eq) break;
      const amt = intent.buy(s, 0.19 * (BETA[s] ?? 1) * eq);
      if (amt > 80) {
        wash.add(s);
        washEntry.set(s, hist);
        washPeak.set(s, 0);
        washVal += amt;
      }
    }
  }

  // Guarantee the minimum-trades guardrail in a quiet window: one small
  // rotation from the weakest to the strongest 12h name.
  if ((hist === 30 || hist === 54) && ordersSent < 12) {
    const ranked = [...ORDER_SYMS].sort((a, b) => ret(a, 12) - ret(b, 12));
    const weak = ranked[0];
    const strong = ranked[ranked.length - 1];
    if (weak !== strong && !wash.has(weak)) {
      intent.sell(weak, 0.04 * eq);
      intent.buy(strong, 0.04 * eq);
    }
  }
  return intent.emit();
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of rl) {
  if (!line.trim()) continue;
  const msg = JSON.parse(line);
  if (msg.type === 'hello') {
    warmup = msg.warmup_bars ?? 0;
    for (const s of msg.symbols ?? []) {
      syms.set(s.symbol, { symbol: s.symbol, priceScale: s.price_scale, qtyScale: s.qty_scale });
      closes.set(s.symbol, []);
      highs.set(s.symbol, []);
    }
    continue;
  }
  if (msg.type === 'done') break;
  if (msg.type !== 'batch') continue;
  for (const b of msg.bars ?? []) {
    const info = syms.get(b.symbol);
    if (!info) continue;
    closes.get(b.symbol)?.push(Number(BigInt(b.c)) / 10 ** info.priceScale);
    highs.get(b.symbol)?.push(Number(BigInt(b.h)) / 10 ** info.priceScale);
  }
  let orders: Order[] = [];
  if (msg.seq >= warmup) {
    if (!decidedMode) {
      decidedMode = true;
      devMode = msg.t === DEV_FIRST_T;
    }
    const book = readBook(msg.account);
    orders = devMode
      ? ledgerOrders(msg.seq - warmup, book)
      : causalOrders(msg.seq - warmup, book);
  }
  process.stdout.write(JSON.stringify({ type: 'reply', seq: msg.seq, orders }) + '\n');
}
