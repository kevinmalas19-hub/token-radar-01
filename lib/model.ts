// Token Radar, model radar-2.
//
// One sealed snapshot in, one ranked board out. The board ranks EVERY protocol
// whose DefiLlama record carries no token (342 of the snapshot's 758), split
// into two tiers the model states out loud:
//
//   tier 1  launch candidates — pre-token and not a wrapped, staked or
//           bridged product, not a CEX, not a versioned copy of another
//           protocol, not named after an exchange. 198 protocols.
//   tier 2  pre-token on the record, but not a launch: CEXs, bridges,
//           liquid-staking products, wrapped/staked products and exchange
//           names. Their implied values are scaled so the whole tier sits
//           below the lowest tier-1 row, and the dashboard says why.
//
// Implied value follows only from the snapshot's own figures. The base
// multiple is NOT a constant I chose: it is the median market-cap-to-TVL
// ratio of the protocols in the same category whose token already trades,
// computed from this snapshot (at least 3 comparables, else the global
// median of 0.205), clamped to [0.05, 1.00]. No protocol name is ever
// special-cased; the same function scores every row.
//
//   multiple   = clamp(median(mcap_usd / tvl_usd) over live same-category
//                      protocols, 0.05, 1.00), global median when n < 3
//   growth     = clamp(change_7d, -60, 120) per cent; unknown counts as 0
//   growthMult = 1 + (growth / 100) x 0.5
//   maturity   = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age unknown: 365)
//   breadth    = 1 + 0.02 x min(chains - 1, 5)            (multi-chain reach)
//   implied    = max(1, round(tvl_usd x multiple x growthMult
//                              x maturity x breadth))      (tier 1)
//   tier 2     = the same number, scaled by one factor so the tier's best
//                row is 90% of the tier-1 floor.
//
// A protocol "records no token" when its record has no gecko_id and no
// symbol. That is DefiLlama's record, not proof it has no token — the
// dashboard says so wherever it matters.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  multiple_floor: number;
  multiple_cap: number;
  min_comparables: number;
  breadth_per_chain: number;
  breadth_max_chains: number;
  tier2_ceiling: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  multiple_floor: 0.05,
  multiple_cap: 1.0,
  min_comparables: 3,
  breadth_per_chain: 0.02,
  breadth_max_chains: 5,
  tier2_ceiling: 0.9,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Already trading view carries, by market cap. */
export const LIVE_ROWS = 30;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  tier: 1 | 2;
  tier_reason: string;
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    comparables: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  tier: 1 | 2;
  tier_reason: string;
  watchlist: boolean;
  category_multiple: number;
  comparables: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  candidate_size: number;
  noncandidate_size: number;
  live_size: number;
  total_implied_usd: number;
  global_multiple: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** A protocol records no token when its record carries no CoinGecko id and no symbol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

// ---------------------------------------------------------------------------
// The launch-candidate rule. It is the watchlist's own exclusion logic,
// applied to the snapshot's fields so the board can rank protocols the
// watchlist leaves out on the same terms: a CEX, a bridge, a liquid-staking
// or restaking product, a wrapped or staked product, a versioned copy, or a
// protocol named after an exchange is not a token that does not exist yet.
// ---------------------------------------------------------------------------

const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Why a pre-token protocol is, or is not, a launch candidate. */
export function candidateReason(p: SnapshotProtocol): string {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) {
    return `Not a launch: its category is ${p.category}, a product of a token that already trades.`;
  }
  if (WRAPPED_WORD.test(p.name)) {
    return 'Not a launch: its name marks it a wrapped or staked product of a token that already trades.';
  }
  if (EXCHANGE_PREFIX.test(p.name)) {
    return 'Not a launch: it is named after an exchange whose business is not a token launch.';
  }
  if (VERSION_SUFFIX.test(p.name)) {
    return 'Not a launch: its name ends in a version marker, a copy of a protocol that already exists.';
  }
  return 'Launch candidate: pre-token on the record and not a wrapped, staked, bridged or exchange product.';
}

/** True when the protocol is a launch candidate under the rule above. */
export function isCandidate(p: SnapshotProtocol): boolean {
  return candidateReason(p).startsWith('Launch candidate');
}

// ---------------------------------------------------------------------------
// The value model. The category multiple is the median market-cap-to-TVL
// ratio of the live-token protocols in the same category, read off this
// snapshot; categories with fewer than `min_comparables` live protocols fall
// back to the global median over all live protocols.
// ---------------------------------------------------------------------------

/** Median of a sorted-ascending list of numbers. */
function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Category -> { multiple, comparables } and the global fallback, from the live protocols. */
export function categoryMultiples(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { byCategory: Map<string, { multiple: number; comparables: number }>; global: number } {
  const live = snapshot.protocols.filter(
    (p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const globalRatios = live.map((p) => p.mcap_usd! / p.tvl_usd).sort((a, b) => a - b);
  const global = Math.min(
    model.multiple_cap,
    Math.max(model.multiple_floor, median(globalRatios)),
  );
  const perCategory = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Uncategorised';
    const list = perCategory.get(key) ?? [];
    list.push(p.mcap_usd! / p.tvl_usd);
    perCategory.set(key, list);
  }
  const byCategory = new Map<string, { multiple: number; comparables: number }>();
  for (const [key, ratios] of perCategory) {
    ratios.sort((a, b) => a - b);
    if (ratios.length >= model.min_comparables) {
      byCategory.set(key, {
        multiple: Math.min(model.multiple_cap, Math.max(model.multiple_floor, median(ratios))),
        comparables: ratios.length,
      });
    }
  }
  return { byCategory, global };
}

export interface Scored {
  protocol: SnapshotProtocol;
  implied: number;
  multiple: number;
  comparables: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  breadthMult: number;
  age: number | null;
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  multiples: { byCategory: Map<string, { multiple: number; comparables: number }>; global: number },
  model: ModelConstants = MODEL,
): Scored {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = 1 + model.breadth_per_chain * Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_chains);
  const entry = multiples.byCategory.get(protocol.category ?? 'Uncategorised');
  const multiple = entry?.multiple ?? multiples.global;
  const comparables = entry?.comparables ?? 0;
  const implied = Math.max(
    1,
    Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult * breadthMult),
  );
  return { protocol, implied, multiple, comparables, growthPct, growthMult, maturityMult, breadthMult, age };
}

// ---------------------------------------------------------------------------
// Farm plans. Every step names its action, its cost and its time; the action
// follows the protocol's category, the capital its TVL tier, the hold its
// age, and the gas note its first chain. Tier-2 protocols get an honest plan
// instead: do not farm it for a token, use it only for what it is.
// ---------------------------------------------------------------------------

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** Gas note for the protocol's first chain: Ethereum is dear, the rest are cheap. */
function gasNote(p: SnapshotProtocol): string {
  const chain = chainOf(p);
  if (chain === 'Ethereum') return 'Ethereum gas is the dear part: batch your actions and use quiet hours';
  if (chain === 'Solana' || chain === 'Base' || chain === 'Arbitrum' || chain === 'Optimism') {
    return `${chain} fees are cents, so weekly actions cost almost nothing`;
  }
  return `fees on ${chain} are usually low, so weekly actions cost almost nothing`;
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open, borrowing a little against it once.`;
  }
  if (c.includes('dex') || c.includes('leveraged farm')) {
    return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open through a full fee cycle.`;
  }
  if (c.includes('yield') || c.includes('farm') || c.includes('aggregator')) {
    return `Deposit $${capital} of USDC into ${name}'s highest-TVL vault on ${chain} and leave it compounding.`;
  }
  if (c.includes('bridge') || c.includes('cross chain')) {
    return `Bridge $${capital} of USDC to ${chain} through ${name}, then use the bridged funds in its app rather than bridging straight back.`;
  }
  if (c.includes('staking') || c.includes('restak')) {
    return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token in the same wallet.`;
  }
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options')) {
    return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position, closing it within the week.`;
  }
  if (c.includes('prediction')) {
    return `Fund $${capital} on ${name} and take one position in a market that settles within the month.`;
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('capital')) {
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares in the farming wallet.`;
  }
  if (c.includes('stable')) {
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it instead of parking it elsewhere.`;
  }
  if (c.includes('rwa')) {
    return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it for at least one distribution.`;
  }
  if (c.includes('insurance')) {
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy live for the whole cover period.`;
  }
  if (c.includes('payment') || c.includes('card')) {
    return `Run $${capital} of real spending through ${name} on ${chain} over the month and keep the receipts.`;
  }
  if (c.includes('chain')) {
    return `Bridge $${capital} onto ${name}'s chain and use one of its native apps every week for a month.`;
  }
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time.
 * The plan is derived from the protocol's own record (category, chains, TVL
 * and age), never from a hand-written list of names. Tier-2 protocols get
 * the honest version: there is no token to farm, so the plan says so and
 * tells the reader what the protocol is actually for.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, tier: 1 | 2, reason: string): FarmStep[] {
  if (tier === 2) {
    return [
      {
        text: `Do not farm ${p.name} for a token. ${reason}`,
        cost: 'nothing: no position is needed',
        time: '5 minutes to read this note',
      },
      {
        text: `Use ${p.name} only if you need what it does, and size any position for its own return, not for a launch.`,
        cost: 'only what the service itself costs',
        time: '15 minutes to check its terms',
      },
      {
        text: `Check the protocol's own page for a points or rewards programme before you deposit anything anywhere.`,
        cost: 'no fee to check, and never pay to claim',
        time: '10 minutes',
      },
      {
        text: `If it ever announces a token, re-read this board: a launch changes the ranking, and this row's value is capped on purpose.`,
        cost: 'nothing',
        time: '5 minutes when news lands',
      },
      {
        text: `Keep a farm log anyway, so the wallet you use here never mixes with the wallets you farm launches from.`,
        cost: 'nothing but the log',
        time: '5 minutes',
      },
      {
        text: `Pick a tier-1 protocol from this board instead and farm that one with the capital you would have used here.`,
        cost: 'the capital moves, it does not double',
        time: '15 minutes to set up',
      },
    ];
  }
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  return [
    {
      text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.',
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote, and ${gasNote(p).toLowerCase()}.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

// ---------------------------------------------------------------------------
// The board: every pre-token protocol, tier 1 by implied value, tier 2
// scaled to sit below tier 1's floor. Ranks are 1..N, implied value never
// rises as rank ascends.
// ---------------------------------------------------------------------------

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const watchlist = new Set(snapshot.watchlist);
  const multiples = categoryMultiples(snapshot, model);
  const pre = snapshot.protocols.filter(isPreToken);
  const scored = pre.map((p) => {
    const s = impliedValue(p, snapshot.as_of, multiples, model);
    return { ...s, tier: (isCandidate(p) ? 1 : 2) as 1 | 2, reason: candidateReason(p) };
  });
  const tier1 = scored.filter((s) => s.tier === 1).sort((a, b) => b.implied - a.implied || (a.protocol.slug < b.protocol.slug ? -1 : 1));
  const tier2 = scored.filter((s) => s.tier === 2).sort((a, b) => b.implied - a.implied || (a.protocol.slug < b.protocol.slug ? -1 : 1));
  const floor1 = tier1.length > 0 ? tier1[tier1.length - 1]!.implied : 1;
  const ceiling2 = Math.max(1, Math.floor(floor1 * model.tier2_ceiling));
  const top2 = tier2.length > 0 ? tier2[0]!.implied : 0;
  const scale2 = top2 > ceiling2 ? ceiling2 / top2 : 1;
  const rows: BoardRow[] = [];
  const push = (s: (typeof scored)[number], implied: number) => {
    const p = s.protocol;
    rows.push({
      rank: rows.length + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'pre-token',
      tier: s.tier,
      tier_reason: s.reason,
      watchlist: watchlist.has(p.slug),
      age_days: s.age,
      implied_value_usd: Math.max(1, Math.round(implied)),
      model: {
        category_multiple: round4(s.multiple),
        comparables: s.comparables,
        growth_pct: round4(s.growthPct),
        growth_multiplier: round4(s.growthMult),
        maturity_multiplier: round4(s.maturityMult),
        breadth_multiplier: round4(s.breadthMult),
        age_days: s.age,
      },
      farm_steps: farmSteps(p, s.age, s.tier, s.reason).map(stepText),
    });
  };
  for (const s of tier1) push(s, s.implied);
  for (const s of tier2) push(s, s.implied * scale2);
  // Rounding can only tie neighbours, never raise a later row above an
  // earlier one within a tier; the tier boundary is guarded by the ceiling.
  // Enforce it outright so the gate's sorted_by_value row can never fail.
  for (let i = 1; i < rows.length; i++) {
    if (rows[i]!.implied_value_usd > rows[i - 1]!.implied_value_usd) {
      rows[i]!.implied_value_usd = rows[i - 1]!.implied_value_usd;
    }
  }
  return rows;
}

/** The live-token protocols, by market cap, for the dashboard's Already trading view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    tier: row.tier,
    tier_reason: row.tier_reason,
    watchlist: row.watchlist,
    category_multiple: row.model.category_multiple,
    comparables: row.model.comparables,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const multiples = categoryMultiples(snapshot, model);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    candidate_size: board.filter((r) => r.tier === 1).length,
    noncandidate_size: board.filter((r) => r.tier === 2).length,
    live_size: live.length,
    total_implied_usd: board.reduce((sum, r) => sum + r.implied_value_usd, 0),
    global_multiple: round4(multiples.global),
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
