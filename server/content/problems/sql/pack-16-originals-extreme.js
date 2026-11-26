// SQL pack 16 — DataDrill Originals, Extreme tier. Problems written for this
// platform (not modelled on a reported interview question): each hides a
// non-obvious idea — interval overlap instead of row-by-row matching, the
// reflection formula for a floored running sum, effective-event state
// machines, chained throttling that needs recursion, and so on.
import { sql, md } from './define.js';

const X = { difficulty: 'Extreme', original: true, roles: ['Data Engineer', 'Analytics Engineer'] };

export default {
  problems: [
    sql({
      ...X,
      id: 'xt-fifo-cogs',
      title: 'FIFO Cost of Goods Sold Without a Loop',
      topics: ['Window Functions', 'Running Totals', 'Joins'],
      patterns: ['Cumulative ranges + interval overlap'],
      domains: ['Inventory / Supply chain'],
      summary: 'Every sale consumes the oldest stock first — price each sale in pure set-based SQL.',
      description: md(
        'Stock for a SKU is consumed **first in, first out**: purchase lots are used in order of `bought_at`, then `lot_id`; sales are applied in order of `sold_at`, then `sale_id`. A sale can draw from several lots, and a lot can feed several sales. Units sold beyond everything ever purchased are *unfilled*.',
        '',
        'Return `sale_id`, `cogs` (sum of units × lot `unit_cost` drawn by that sale, rounded to 2) and `unfilled`, ordered by `sale_id`. Purchase timing relative to sales is ignored (FIFO over all lots).',
      ),
      hints: ['Give every lot and every sale a half-open range on the SKU’s cumulative unit axis: [running total − qty, running total).', 'The units a sale takes from a lot are the length of the overlap of the two ranges.'],
      schema: {
        purchases: 'lot_id INTEGER Lot, sku VARCHAR SKU, bought_at INTEGER Purchase time, qty INTEGER Units, unit_cost DOUBLE Cost per unit',
        sales: 'sale_id INTEGER Sale, sku VARCHAR SKU, sold_at INTEGER Sale time, qty INTEGER Units sold',
      },
      solution: `WITH p AS (
  SELECT sku, unit_cost, SUM(qty) OVER w - qty AS lo, SUM(qty) OVER w AS hi
  FROM purchases
  WINDOW w AS (PARTITION BY sku ORDER BY bought_at, lot_id ROWS UNBOUNDED PRECEDING)
), s AS (
  SELECT sale_id, sku, qty, SUM(qty) OVER w - qty AS lo, SUM(qty) OVER w AS hi
  FROM sales
  WINDOW w AS (PARTITION BY sku ORDER BY sold_at, sale_id ROWS UNBOUNDED PRECEDING)
), m AS (
  SELECT s.sale_id, LEAST(s.hi, p.hi) - GREATEST(s.lo, p.lo) AS units, p.unit_cost
  FROM s JOIN p ON p.sku = s.sku AND p.lo < s.hi AND p.hi > s.lo
)
SELECT s.sale_id,
       ROUND(COALESCE(SUM(m.units * m.unit_cost), 0), 2) AS cogs,
       s.qty - COALESCE(SUM(m.units), 0) AS unfilled
FROM s
LEFT JOIN m ON m.sale_id = s.sale_id
GROUP BY s.sale_id, s.qty
ORDER BY s.sale_id;
`,
      explanation: md('FIFO feels procedural, but both sides are just positions on one axis: lot k covers units [Σprev, Σprev + qty) and so does each sale. Matching becomes an interval-overlap join, and the overlap length `min(ends) − max(starts)` is exactly the units moved. O(n log n) with windows, no cursor. Compute overlaps on an inner join first: DuckDB’s `LEAST`/`GREATEST` skip NULLs, so doing the arithmetic across a LEFT JOIN would count an unmatched sale as fully filled.'),
      tests: [
        { name: 'Example', tables: {
          purchases: [[1, 'A', 1, 10, 2.0], [2, 'A', 2, 5, 3.0], [3, 'B', 1, 4, 10.0]],
          sales: [[100, 'A', 5, 8], [101, 'A', 6, 6], [102, 'B', 3, 6]],
        } },
        { name: 'Sale spans three lots', hidden: true, tables: {
          purchases: [[1, 'X', 1, 2, 1.5], [2, 'X', 2, 2, 2.5], [3, 'X', 3, 2, 4.0]],
          sales: [[1, 'X', 9, 5]],
        } },
        { name: 'Order of processing is by time, not id', hidden: true, tables: {
          purchases: [[7, 'Q', 2, 3, 9.0], [8, 'Q', 1, 3, 1.0]],
          sales: [[50, 'Q', 4, 2], [40, 'Q', 5, 3]],
        } },
        { name: 'Nothing purchased', hidden: true, tables: {
          purchases: [[1, 'A', 1, 1, 5.0]],
          sales: [[1, 'Z', 1, 3], [2, 'A', 2, 1]],
        } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-floored-wallet',
      title: 'A Wallet That Can Never Go Negative',
      topics: ['Window Functions', 'Running Totals'],
      patterns: ['Reflected running sum'],
      domains: ['Fintech / Payments'],
      summary: 'Withdrawals beyond the balance are partially declined — compute the balance without recursion.',
      description: md(
        'Each account starts at 0. Deposits (positive `amount`) always apply. A withdrawal (negative) applies only as far as the current balance allows; the rest is declined, so the balance never drops below 0.',
        '',
        'For every transaction return `account`, `ts`, `amount`, `applied` (the part that actually moved) and `balance` after it, ordered by `account`, `ts`. Solve it with window functions only — no recursive CTE.',
      ),
      hints: ['Let S be the plain running sum. The floored balance is S minus the most negative prefix seen so far (if any).', 'balance_t = S_t − min(0, min_{k≤t} S_k); applied = balance_t − balance_{t−1}.'],
      schema: { wallet_tx: 'account VARCHAR Account, ts INTEGER Time (unique per account), amount INTEGER Signed amount' },
      solution: `WITH s AS (
  SELECT account, ts, amount,
         SUM(amount) OVER (PARTITION BY account ORDER BY ts ROWS UNBOUNDED PRECEDING) AS raw
  FROM wallet_tx
), b AS (
  SELECT *, raw - LEAST(0, MIN(raw) OVER (PARTITION BY account ORDER BY ts ROWS UNBOUNDED PRECEDING)) AS balance
  FROM s
)
SELECT account, ts, amount,
       balance - COALESCE(LAG(balance) OVER (PARTITION BY account ORDER BY ts), 0) AS applied,
       balance
FROM b
ORDER BY account, ts;
`,
      explanation: md('A running sum clamped at zero looks inherently sequential, but it is the *reflection* (Skorokhod) of the free sum: every time the free sum reaches a new minimum below 0, exactly that much was declined. Subtracting the running minimum turns a state machine into two window functions.'),
      tests: [
        { name: 'Example', tables: { wallet_tx: [['a', 1, 10], ['a', 2, -30], ['a', 3, 5], ['a', 4, -3], ['a', 5, -10]] } },
        { name: 'Starts with a withdrawal', hidden: true, tables: { wallet_tx: [['z', 1, -5], ['z', 2, 7], ['z', 3, -7], ['z', 4, -1]] } },
        { name: 'Two accounts interleaved', hidden: true, tables: { wallet_tx: [['p', 1, 100], ['q', 1, -1], ['p', 2, -40], ['q', 2, 20], ['p', 3, -70], ['q', 3, -5], ['p', 4, 15]] } },
        { name: 'Never touches zero', hidden: true, tables: { wallet_tx: [['m', 1, 50], ['m', 2, -10], ['m', 3, -10]] } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-bom-explosion',
      title: 'Explode a Bill of Materials Through Every Level',
      topics: ['Recursive CTEs', 'Hierarchies & Graphs', 'Aggregation'],
      patterns: ['Recursive multiplication along paths'],
      domains: ['Manufacturing'],
      summary: 'Orders for finished products → total raw-material units, through shared sub-assemblies.',
      description: md(
        '`bom` says one unit of `parent` needs `qty` units of `child`. An item that is never a parent is a raw material. Sub-assemblies can be shared (the graph is a DAG, not a tree), so the same raw material can be reached by several paths and each path counts.',
        '',
        'Given `orders`, return every raw material needed and its total `units`, ordered by `material`. An order for an item with no BOM is itself raw.',
      ),
      hints: ['Recurse from each order down the BOM, multiplying units by qty at every step.', 'Keep paths separate (UNION ALL) so diamonds add up instead of collapsing.'],
      schema: {
        bom: 'parent VARCHAR Assembly, child VARCHAR Component, qty INTEGER Units of child per parent',
        orders: 'product VARCHAR Item ordered, units INTEGER Units ordered',
      },
      solution: `WITH RECURSIVE need(item, units) AS (
  SELECT product, units FROM orders
  UNION ALL
  SELECT b.child, n.units * b.qty
  FROM need n
  JOIN bom b ON b.parent = n.item
)
SELECT item AS material, SUM(units) AS units
FROM need
WHERE item NOT IN (SELECT parent FROM bom)
GROUP BY item
ORDER BY material;
`,
      explanation: md('Requirement flows down every path with the product of the quantities on it. A diamond (bike → wheel → spoke and bike → frame → spoke) must contribute twice, which is why the recursion keeps duplicate rows with UNION ALL and only aggregates at the leaves.'),
      tests: [
        { name: 'Example', tables: {
          bom: [['bike', 'wheel', 2], ['bike', 'frame', 1], ['wheel', 'spoke', 32], ['wheel', 'rim', 1], ['frame', 'tube', 3]],
          orders: [['bike', 10]],
        } },
        { name: 'Diamond counts both paths', hidden: true, tables: {
          bom: [['kit', 'a', 2], ['kit', 'b', 3], ['a', 'screw', 4], ['b', 'screw', 5], ['b', 'plate', 1]],
          orders: [['kit', 1], ['a', 2]],
        } },
        { name: 'Raw item ordered directly', hidden: true, tables: {
          bom: [['x', 'y', 2]],
          orders: [['y', 3], ['x', 1], ['z', 4]],
        } },
        { name: 'Deep chain', hidden: true, tables: {
          bom: [['l1', 'l2', 2], ['l2', 'l3', 2], ['l3', 'l4', 2], ['l4', 'ore', 3]],
          orders: [['l1', 5], ['l3', 1]],
        } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-asof-valid-quote',
      title: 'Mark Trades to the Last Valid Quote',
      topics: ['Joins', 'Window Functions', 'Data Quality'],
      patterns: ['As-of join with validity filter'],
      domains: ['Trading / Markets'],
      summary: 'Point-in-time join that skips crossed quotes and flags stale ones.',
      description: md(
        'For each trade find the latest quote for the same symbol at or before the trade time. Quotes with `bid > ask` are **crossed** and must be skipped (fall back to an earlier valid one). Several quotes can share a timestamp: the one with the highest `quote_id` wins.',
        '',
        'Return `trade_id`, `quote_ts`, `mid` (`(bid + ask) / 2`, rounded to 4, only when the quote is at most 5 seconds old) and `status`: `ok`, `stale` (older than 5 s) or `no_quote`. Order by `trade_id`.',
      ),
      hints: ['Join each trade to all valid earlier quotes, then keep row_number() = 1 by (ts DESC, quote_id DESC).', 'Filtering crossed quotes must happen *before* picking the latest, not after.'],
      schema: {
        trades: 'trade_id INTEGER Trade, sym VARCHAR Symbol, ts INTEGER Seconds',
        quotes: 'quote_id INTEGER Quote, sym VARCHAR Symbol, ts INTEGER Seconds, bid DOUBLE Bid, ask DOUBLE Ask',
      },
      solution: `WITH m AS (
  SELECT t.trade_id, q.ts AS quote_ts, (q.bid + q.ask) / 2 AS mid, t.ts - q.ts AS age,
         ROW_NUMBER() OVER (PARTITION BY t.trade_id ORDER BY q.ts DESC NULLS LAST, q.quote_id DESC) AS rn
  FROM trades t
  LEFT JOIN quotes q ON q.sym = t.sym AND q.ts <= t.ts AND q.bid <= q.ask
)
SELECT trade_id, quote_ts,
       CASE WHEN quote_ts IS NOT NULL AND age <= 5 THEN ROUND(mid, 4) END AS mid,
       CASE WHEN quote_ts IS NULL THEN 'no_quote' WHEN age > 5 THEN 'stale' ELSE 'ok' END AS status
FROM m
WHERE rn = 1
ORDER BY trade_id;
`,
      explanation: md('An as-of join is "latest row on the other side not after me". Putting the validity rule into the join condition means a crossed quote is never a candidate; putting it in WHERE after ranking would wrongly turn a trade into `no_quote` instead of falling back.'),
      tests: [
        { name: 'Example', tables: {
          trades: [[1, 'AAA', 10], [2, 'AAA', 20], [3, 'BBB', 5]],
          quotes: [[1, 'AAA', 8, 99.0, 101.0], [2, 'AAA', 9, 102.0, 101.0], [3, 'AAA', 12, 100.0, 100.5]],
        } },
        { name: 'Same-second quotes', hidden: true, tables: {
          trades: [[1, 'X', 100]],
          quotes: [[5, 'X', 100, 10.0, 10.2], [9, 'X', 100, 10.1, 10.3], [7, 'X', 100, 10.0, 10.1]],
        } },
        { name: 'Only crossed quotes', hidden: true, tables: {
          trades: [[1, 'Y', 50], [2, 'Y', 60]],
          quotes: [[1, 'Y', 49, 5.0, 4.0], [2, 'Y', 52, 3.0, 3.5]],
        } },
        { name: 'Exactly five seconds is fresh', hidden: true, tables: {
          trades: [[1, 'Z', 15], [2, 'Z', 16]],
          quotes: [[1, 'Z', 10, 1.0, 1.5]],
        } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-friend-triangles',
      title: 'How Many Friend Triangles Is Each User In?',
      topics: ['Joins', 'Hierarchies & Graphs', 'Deduplication'],
      patterns: ['Canonical edges + ordered triple join'],
      domains: ['Social network'],
      summary: 'Count closed triangles per user from a messy undirected edge list.',
      description: md(
        '`friendships` is undirected but messy: an edge may appear in both directions, more than once, or as a self-loop. A triangle is three distinct users who are all friends with each other.',
        '',
        'Return every user from `users` with the number of triangles they belong to (`0` allowed), ordered by `triangles` descending, then `user_id`.',
      ),
      hints: ['Canonicalise edges as (least, greatest), distinct, no self-loops.', 'Enumerate each triangle once with x < y < z, then credit all three corners.'],
      schema: {
        users: 'user_id INTEGER User',
        friendships: 'a INTEGER User, b INTEGER User',
      },
      solution: `WITH e AS (
  SELECT DISTINCT LEAST(a, b) AS x, GREATEST(a, b) AS y FROM friendships WHERE a <> b
), t AS (
  SELECT e1.x AS u, e1.y AS v, e2.y AS w
  FROM e e1
  JOIN e e2 ON e2.x = e1.y
  JOIN e e3 ON e3.x = e1.x AND e3.y = e2.y
), corners AS (
  SELECT u AS user_id FROM t UNION ALL SELECT v FROM t UNION ALL SELECT w FROM t
)
SELECT u.user_id, COUNT(c.user_id) AS triangles
FROM users u
LEFT JOIN corners c ON c.user_id = u.user_id
GROUP BY u.user_id
ORDER BY triangles DESC, u.user_id;
`,
      explanation: md('Ordering the corners (x < y < z) makes each triangle appear exactly once, so no division by 6 and no double counting from reversed or duplicated edges. The final LEFT JOIN keeps users in no triangle.'),
      tests: [
        { name: 'Example', tables: {
          users: [[1], [2], [3], [4], [5]],
          friendships: [[1, 2], [2, 3], [3, 1], [3, 4], [4, 1], [5, 5]],
        } },
        { name: 'Duplicates and reversed edges', hidden: true, tables: {
          users: [[1], [2], [3]],
          friendships: [[1, 2], [2, 1], [1, 2], [2, 3], [3, 2], [1, 3]],
        } },
        { name: 'Complete graph on four', hidden: true, tables: {
          users: [[1], [2], [3], [4]],
          friendships: [[1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]],
        } },
        { name: 'A square has no triangle', hidden: true, tables: {
          users: [[1], [2], [3], [4], [9]],
          friendships: [[1, 2], [2, 3], [3, 4], [4, 1]],
        } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-cheapest-route-recursive',
      title: 'Cheapest Itinerary in at Most Three Legs',
      topics: ['Recursive CTEs', 'Hierarchies & Graphs', 'Arrays & Nested Data'],
      patterns: ['Bounded path search with visited lists'],
      domains: ['Travel'],
      summary: 'Search flight paths with a recursive CTE, no airport visited twice.',
      description: md(
        'Find the cheapest way from `trip.origin` to `trip.destination` using at most **3** flights and never revisiting an airport. Ties go to fewer legs, then to the alphabetically smaller route string.',
        '',
        'Return one row: `route` (airports joined by `>`), `cost` and `legs` — or no rows if it can’t be done.',
      ),
      hints: ['Carry the path as a list and refuse a flight whose destination is already in it.', 'Stop expanding at 3 legs; pick the best finished path with ORDER BY … LIMIT 1.'],
      schema: {
        flights: 'src VARCHAR From, dst VARCHAR To, cost INTEGER Price',
        trip: 'origin VARCHAR Start airport, destination VARCHAR End airport',
      },
      solution: `WITH RECURSIVE r(node, path, cost, legs) AS (
  SELECT origin, [origin], 0, 0 FROM trip
  UNION ALL
  SELECT f.dst, list_append(r.path, f.dst), r.cost + f.cost, r.legs + 1
  FROM r
  JOIN flights f ON f.src = r.node
  WHERE r.legs < 3 AND NOT list_contains(r.path, f.dst)
)
SELECT array_to_string(r.path, '>') AS route, r.cost, r.legs
FROM r, trip
WHERE r.node = trip.destination AND r.legs > 0
ORDER BY r.cost, r.legs, route
LIMIT 1;
`,
      explanation: md('A recursive CTE is breadth-first path enumeration; the visited list prevents cycles and the leg cap bounds the search. This is exponential in general — the point is knowing how to bound it and how to break ties deterministically.'),
      tests: [
        { name: 'Example', tables: {
          flights: [['A', 'B', 100], ['B', 'D', 100], ['A', 'C', 50], ['C', 'B', 20], ['A', 'D', 400], ['C', 'D', 200]],
          trip: [['A', 'D']],
        } },
        { name: 'Cheapest needs four legs (not allowed)', hidden: true, tables: {
          flights: [['A', 'B', 1], ['B', 'C', 1], ['C', 'D', 1], ['D', 'E', 1], ['A', 'E', 50]],
          trip: [['A', 'E']],
        } },
        { name: 'Unreachable', hidden: true, tables: {
          flights: [['A', 'B', 1], ['C', 'D', 1]],
          trip: [['A', 'D']],
        } },
        { name: 'Tie broken by legs then name', hidden: true, tables: {
          flights: [['S', 'T', 30], ['S', 'M', 10], ['M', 'T', 20], ['S', 'K', 10], ['K', 'T', 20]],
          trip: [['S', 'T']],
        } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-grace-day-streak',
      title: 'Longest Streak When One Missed Day Is Forgiven',
      topics: ['Gaps & Islands', 'Date & Time', 'Ranking'],
      patterns: ['Islands with a tolerance'],
      domains: ['Consumer apps'],
      summary: 'A streak survives a single skipped day; find each user’s longest.',
      description: md(
        'Logins can repeat within a day. A streak continues as long as the gap between consecutive login days is at most **2** (one missed day is forgiven). A streak’s `length` is the number of calendar days from its first to its last login day, inclusive.',
        '',
        'For each user return `user_id`, `start_day` and `length` of their longest streak (earliest on ties), ordered by `user_id`.',
      ),
      hints: ['Deduplicate to days first; a new island starts when the gap to the previous day exceeds 2.'],
      schema: { logins: 'user_id INTEGER User, day DATE Login day' },
      solution: `WITH d AS (
  SELECT DISTINCT user_id, day FROM logins
), g AS (
  SELECT user_id, day,
         CASE WHEN date_diff('day', LAG(day) OVER (PARTITION BY user_id ORDER BY day), day) <= 2 THEN 0 ELSE 1 END AS brk
  FROM d
), i AS (
  SELECT user_id, day, SUM(brk) OVER (PARTITION BY user_id ORDER BY day) AS grp FROM g
), s AS (
  SELECT user_id, MIN(day) AS start_day, date_diff('day', MIN(day), MAX(day)) + 1 AS length
  FROM i GROUP BY user_id, grp
)
SELECT user_id, start_day, length
FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY length DESC, start_day) AS rn FROM s)
WHERE rn = 1
ORDER BY user_id;
`,
      explanation: md('The classic "date minus row_number" trick needs exact consecutiveness; with a tolerance you must flag breaks explicitly (gap > 2) and number islands with a running sum of the flags.'),
      tests: [
        { name: 'Example', tables: { logins: [[1, '2024-01-01'], [1, '2024-01-02'], [1, '2024-01-04'], [1, '2024-01-08'], [1, '2024-01-09'], [2, '2024-03-10'], [2, '2024-03-10']] } },
        { name: 'Two missed days break it', hidden: true, tables: { logins: [[7, '2024-05-01'], [7, '2024-05-04'], [7, '2024-05-05'], [7, '2024-05-07']] } },
        { name: 'Tie keeps the earliest', hidden: true, tables: { logins: [[3, '2024-01-01'], [3, '2024-01-03'], [3, '2024-02-01'], [3, '2024-02-03']] } },
        { name: 'Across a month boundary', hidden: true, tables: { logins: [[4, '2024-02-27'], [4, '2024-02-29'], [4, '2024-03-02'], [4, '2024-03-03']] } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-layering-cycles',
      title: 'Spot Money Going Round in Three Hops',
      topics: ['Joins', 'Hierarchies & Graphs', 'Data Quality'],
      patterns: ['Temporal path self-join'],
      domains: ['Fraud / Risk'],
      summary: 'A→B→C→A transfers, each hop later, within an hour, and never growing.',
      description: md(
        'Flag transfer chains `t1: A→B`, `t2: B→C`, `t3: C→A` where A, B and C are three different accounts, each transfer happens strictly after the previous one and at most 60 minutes after it, and amounts never increase along the chain (`t2 ≤ t1`, `t3 ≤ t2`).',
        '',
        'Return `first_id`, `second_id`, `third_id` for every such chain, ordered by all three.',
      ),
      hints: ['Two self-joins, each carrying the time and amount constraints.', 'Distinctness: A ≠ B, B ≠ C, C ≠ A — the third is easy to forget.'],
      schema: { transfers: 'id INTEGER Transfer, src VARCHAR From, dst VARCHAR To, ts INTEGER Minutes, amount DOUBLE Amount' },
      solution: `SELECT t1.id AS first_id, t2.id AS second_id, t3.id AS third_id
FROM transfers t1
JOIN transfers t2
  ON t2.src = t1.dst AND t2.ts > t1.ts AND t2.ts - t1.ts <= 60 AND t2.amount <= t1.amount
JOIN transfers t3
  ON t3.src = t2.dst AND t3.dst = t1.src AND t3.ts > t2.ts AND t3.ts - t2.ts <= 60 AND t3.amount <= t2.amount
WHERE t1.src <> t1.dst AND t2.src <> t2.dst AND t2.dst <> t1.src
ORDER BY first_id, second_id, third_id;
`,
      explanation: md('Path patterns of fixed length are self-joins; every business rule becomes a join predicate so the search space is pruned early. Without C ≠ A a ping-pong A→B→A→A… sneaks in.'),
      tests: [
        { name: 'Example', tables: { transfers: [[1, 'A', 'B', 0, 1000], [2, 'B', 'C', 30, 990], [3, 'C', 'A', 80, 980], [4, 'C', 'A', 200, 900], [5, 'B', 'C', 20, 1200]] } },
        { name: 'Amount grows', hidden: true, tables: { transfers: [[1, 'X', 'Y', 0, 100], [2, 'Y', 'Z', 10, 100], [3, 'Z', 'X', 20, 101]] } },
        { name: 'Ping-pong is not a triangle', hidden: true, tables: { transfers: [[1, 'P', 'Q', 0, 10], [2, 'Q', 'P', 5, 9], [3, 'P', 'P', 6, 8], [4, 'P', 'P', 7, 8]] } },
        { name: 'Several chains share hops', hidden: true, tables: { transfers: [[1, 'A', 'B', 0, 50], [2, 'A', 'B', 10, 60], [3, 'B', 'C', 40, 50], [4, 'C', 'A', 90, 40], [5, 'C', 'A', 95, 55]] } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-scd2-from-snapshots',
      title: 'Build SCD Type 2 from Gappy Daily Snapshots',
      topics: ['Gaps & Islands', 'Window Functions', 'NULL Handling'],
      patterns: ['Dense state grid + change islands'],
      domains: ['Data warehousing'],
      summary: 'Absence from a snapshot means deleted; values can flip back — version it all.',
      description: md(
        'A full extract lands on each `snap_day`. A customer missing from a day’s extract (after first appearing) is **deleted** that day; reappearing starts a new version. A tier can change and later change back — that is three versions, not one.',
        '',
        'Return `customer_id`, `tier`, `valid_from`, `valid_to` (the first snapshot day the version no longer held — changed or deleted — or NULL if still current), ordered by `customer_id`, `valid_from`.',
      ),
      hints: ['Build the full grid: every customer × every snapshot day since their first appearance; missing rows give a NULL state.', 'Islands break when the state IS DISTINCT FROM the previous day’s; drop the NULL islands but use their start as the previous version’s valid_to.'],
      schema: { snapshots: 'snap_day DATE Extract day, customer_id INTEGER Customer, tier VARCHAR Tier' },
      solution: `WITH days AS (
  SELECT DISTINCT snap_day FROM snapshots
), firsts AS (
  SELECT customer_id, MIN(snap_day) AS first_day FROM snapshots GROUP BY customer_id
), grid AS (
  SELECT f.customer_id, d.snap_day, s.tier
  FROM firsts f
  JOIN days d ON d.snap_day >= f.first_day
  LEFT JOIN snapshots s ON s.customer_id = f.customer_id AND s.snap_day = d.snap_day
), ch AS (
  SELECT *, CASE WHEN tier IS NOT DISTINCT FROM LAG(tier) OVER w AND LAG(snap_day) OVER w IS NOT NULL THEN 0 ELSE 1 END AS brk
  FROM grid
  WINDOW w AS (PARTITION BY customer_id ORDER BY snap_day)
), isl AS (
  SELECT *, SUM(brk) OVER (PARTITION BY customer_id ORDER BY snap_day) AS grp FROM ch
), v AS (
  SELECT customer_id, grp, ANY_VALUE(tier) AS tier, MIN(snap_day) AS valid_from FROM isl GROUP BY customer_id, grp
)
SELECT customer_id, tier, valid_from, valid_to
FROM (SELECT *, LEAD(valid_from) OVER (PARTITION BY customer_id ORDER BY grp) AS valid_to FROM v)
WHERE tier IS NOT NULL
ORDER BY customer_id, valid_from;
`,
      explanation: md('Snapshots only list what exists, so deletions are *absences*. Densifying to a customer × day grid turns them into NULL states, and NULL-safe comparison (`IS DISTINCT FROM`) lets flip-flops and deletions start new islands like any other change.'),
      tests: [
        { name: 'Example', tables: { snapshots: [
          ['2024-01-01', 1, 'gold'], ['2024-01-01', 2, 'basic'],
          ['2024-01-02', 1, 'gold'], ['2024-01-02', 2, 'plus'],
          ['2024-01-03', 1, 'gold'],
          ['2024-01-04', 1, 'silver'], ['2024-01-04', 2, 'plus'],
        ] } },
        { name: 'Flip-flop', hidden: true, tables: { snapshots: [
          ['2024-06-01', 5, 'a'], ['2024-06-02', 5, 'b'], ['2024-06-03', 5, 'a'], ['2024-06-04', 5, 'a'],
        ] } },
        { name: 'Late arrival and permanent delete', hidden: true, tables: { snapshots: [
          ['2024-01-01', 1, 'x'], ['2024-01-02', 1, 'x'], ['2024-01-02', 9, 'y'], ['2024-01-03', 9, 'y'],
        ] } },
        { name: 'Single snapshot', hidden: true, tables: { snapshots: [['2024-02-02', 3, 'only']] } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-pareto-share',
      title: 'How Few Customers Make 80% of Revenue?',
      topics: ['Window Functions', 'Running Totals', 'Statistics'],
      patterns: ['Smallest prefix reaching a share'],
      domains: ['E-commerce / Sales'],
      summary: 'Per region, the smallest set of top customers covering 80% of net revenue.',
      description: md(
        'Net each customer’s spend per region (refunds are negative). Customers with net spend ≤ 0 are excluded entirely — from the count and from the total.',
        '',
        'Rank the rest by spend descending (ties: lower `customer_id` first). Return `region`, `customers` (positive spenders), `top_k` — the smallest k whose top-k spend is at least 80% of the region total — and `pct_customers` (`100 · top_k / customers`, rounded to 1). Order by `region`. Compare exactly, without floating-point error.',
      ),
      hints: ['Running sum in rank order; the answer is the first k where 5 · cumulative ≥ 4 · total (integer arithmetic).'],
      schema: { orders: 'customer_id INTEGER Customer, region VARCHAR Region, amount INTEGER Signed amount (refunds negative)' },
      solution: `WITH c AS (
  SELECT region, customer_id, SUM(amount) AS spend
  FROM orders GROUP BY region, customer_id HAVING SUM(amount) > 0
), r AS (
  SELECT *,
         SUM(spend) OVER (PARTITION BY region ORDER BY spend DESC, customer_id ROWS UNBOUNDED PRECEDING) AS cum,
         SUM(spend) OVER (PARTITION BY region) AS total,
         COUNT(*) OVER (PARTITION BY region) AS n,
         ROW_NUMBER() OVER (PARTITION BY region ORDER BY spend DESC, customer_id) AS k
  FROM c
)
SELECT region, ANY_VALUE(n) AS customers, MIN(k) AS top_k, ROUND(100.0 * MIN(k) / ANY_VALUE(n), 1) AS pct_customers
FROM r
WHERE 5 * cum >= 4 * total
GROUP BY region
ORDER BY region;
`,
      explanation: md('"Smallest prefix meeting a threshold" = MIN(rank) among rows whose running sum reaches it. `cum >= 0.8 * total` on floats can miss the exact boundary; scaling both sides keeps it in integers. Netting refunds first matters: a big buyer who returned everything is not a top customer.'),
      tests: [
        { name: 'Example', tables: { orders: [[1, 'EU', 500], [2, 'EU', 300], [3, 'EU', 100], [4, 'EU', 100], [5, 'US', 50], [6, 'US', 50]] } },
        { name: 'Exactly 80 percent', hidden: true, tables: { orders: [[1, 'X', 40], [2, 'X', 40], [3, 'X', 10], [4, 'X', 10]] } },
        { name: 'Refunds remove customers', hidden: true, tables: { orders: [[1, 'R', 1000], [1, 'R', -1000], [2, 'R', 30], [3, 'R', 70], [4, 'R', 5], [4, 'R', -10]] } },
        { name: 'One customer', hidden: true, tables: { orders: [[8, 'S', 9]] } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-effective-sessions',
      title: 'Sessions from Noisy Start/Stop Events',
      topics: ['Window Functions', 'Gaps & Islands', 'Data Quality'],
      patterns: ['Keep only state-changing events'],
      domains: ['IoT / Telemetry'],
      summary: 'Duplicate starts and orphan stops are noise — pair the real ones.',
      description: md(
        'A device sends `start`, `stop` and `ping` events. A `start` while a session is already open is a duplicate and ignored; a `stop` while no session is open is an orphan and ignored; pings never change state.',
        '',
        'Return each session: `user_id`, `start_ts`, `stop_ts` and `duration` (NULL for both if it never stopped), ordered by `user_id`, `start_ts`.',
      ),
      hints: ['Ignore pings. A start counts if the previous start/stop event was not a start; a stop counts if the previous one was a start.', 'The surviving events alternate start, stop, start… — pair each start with LEAD.'],
      schema: { events: 'user_id INTEGER Device, ts INTEGER Time (unique per device), kind VARCHAR start / stop / ping' },
      solution: `WITH e AS (
  SELECT user_id, ts, kind, LAG(kind) OVER (PARTITION BY user_id ORDER BY ts) AS prev
  FROM events WHERE kind IN ('start', 'stop')
), eff AS (
  SELECT * FROM e
  WHERE (kind = 'start' AND prev IS DISTINCT FROM 'start') OR (kind = 'stop' AND prev = 'start')
), p AS (
  SELECT user_id, ts, kind, LEAD(ts) OVER (PARTITION BY user_id ORDER BY ts) AS next_ts FROM eff
)
SELECT user_id, ts AS start_ts, next_ts AS stop_ts, next_ts - ts AS duration
FROM p
WHERE kind = 'start'
ORDER BY user_id, start_ts;
`,
      explanation: md('A two-state machine can be evaluated without recursion because whether an event changes state depends only on the previous *raw* start/stop event: after a start the state is open no matter how many starts repeat. Filtering to state changes yields a clean alternating sequence.'),
      tests: [
        { name: 'Example', tables: { events: [[1, 1, 'start'], [1, 2, 'ping'], [1, 3, 'start'], [1, 9, 'stop'], [1, 10, 'stop'], [1, 12, 'start'], [1, 20, 'stop'], [2, 5, 'stop'], [2, 6, 'start']] } },
        { name: 'Only noise', hidden: true, tables: { events: [[3, 1, 'stop'], [3, 2, 'ping'], [3, 3, 'stop']] } },
        { name: 'Starts pile up', hidden: true, tables: { events: [[4, 10, 'start'], [4, 11, 'start'], [4, 12, 'start'], [4, 40, 'stop'], [4, 41, 'start']] } },
        { name: 'Pings between sessions', hidden: true, tables: { events: [[5, 1, 'ping'], [5, 2, 'start'], [5, 3, 'stop'], [5, 4, 'ping'], [5, 5, 'start'], [5, 8, 'ping'], [5, 9, 'stop']] } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-alert-throttle',
      title: 'Throttle Alerts Relative to the Last One Kept',
      topics: ['Recursive CTEs', 'Window Functions'],
      patterns: ['Row-by-row state with a recursive CTE'],
      domains: ['Platform / Ops'],
      summary: 'Keep an alert only if 10 minutes passed since the last *kept* alert — windows can’t do it.',
      description: md(
        'For each alert `kind`, keep the first alert; afterwards keep an alert only if at least **10** minutes have passed since the last alert that was **kept** (suppressed alerts don’t reset the clock). Alerts are processed by `ts`, then `alert_id`.',
        '',
        'Return the kept alerts: `alert_id`, `kind`, `ts`, ordered by `kind`, `ts`, `alert_id`.',
      ),
      hints: ['Comparing with the previous row (LAG) is wrong: the reference point depends on earlier decisions.', 'Number alerts per kind and walk them with a recursive CTE that carries last_kept.'],
      schema: { alerts: 'alert_id INTEGER Alert, kind VARCHAR Alert type, ts INTEGER Minutes' },
      solution: `WITH RECURSIVE a AS (
  SELECT alert_id, kind, ts, ROW_NUMBER() OVER (PARTITION BY kind ORDER BY ts, alert_id) AS rn FROM alerts
), k(kind, rn, alert_id, ts, last_kept, kept) AS (
  SELECT kind, rn, alert_id, ts, ts, TRUE FROM a WHERE rn = 1
  UNION ALL
  SELECT a.kind, a.rn, a.alert_id, a.ts,
         CASE WHEN a.ts - k.last_kept >= 10 THEN a.ts ELSE k.last_kept END,
         a.ts - k.last_kept >= 10
  FROM k JOIN a ON a.kind = k.kind AND a.rn = k.rn + 1
)
SELECT alert_id, kind, ts FROM k WHERE kept ORDER BY kind, ts, alert_id;
`,
      explanation: md('Alerts at 0, 6, 12: comparing with the previous row suppresses 12 (only 6 minutes after the alert at 6), but 6 was itself suppressed — the reference is the kept alert at 0, so 12 is kept. Any rule that depends on previous *decisions* is a fold — in SQL, a recursive CTE.'),
      tests: [
        { name: 'Example', tables: { alerts: [[1, 'cpu', 0], [2, 'cpu', 6], [3, 'cpu', 12], [4, 'cpu', 18], [5, 'cpu', 22], [6, 'disk', 3]] } },
        { name: 'Dense burst', hidden: true, tables: { alerts: [[1, 'x', 0], [2, 'x', 1], [3, 'x', 2], [4, 'x', 9], [5, 'x', 10], [6, 'x', 11], [7, 'x', 19], [8, 'x', 20]] } },
        { name: 'Same minute', hidden: true, tables: { alerts: [[2, 'y', 5], [1, 'y', 5], [3, 'y', 15]] } },
        { name: 'Sparse', hidden: true, tables: { alerts: [[1, 'z', 0], [2, 'z', 100], [3, 'z', 200]] } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-rising-runs',
      title: 'Longest Rising Run per Ticker (Gaps Break It)',
      topics: ['Gaps & Islands', 'Window Functions', 'Date & Time'],
      patterns: ['Break flags from two conditions'],
      domains: ['Trading / Markets'],
      summary: 'Strictly increasing closes on consecutive trading rows, broken by long gaps.',
      description: md(
        'A rising run is a maximal sequence of rows (ordered by `day`) where each `close` is **strictly** greater than the previous one **and** the previous row is at most 3 calendar days earlier (weekends allowed, longer halts break the run). A single day is a run of length 1.',
        '',
        'For each ticker return `ticker`, `start_day`, `end_day`, `length` of its longest run (earliest on ties), ordered by `ticker`.',
      ),
      hints: ['Break when close ≤ previous close OR the gap is > 3 days (or there is no previous row).'],
      schema: { prices: 'ticker VARCHAR Ticker, day DATE Trading day, close DOUBLE Close' },
      solution: `WITH f AS (
  SELECT ticker, day, close,
         CASE WHEN close > LAG(close) OVER w AND date_diff('day', LAG(day) OVER w, day) <= 3 THEN 0 ELSE 1 END AS brk
  FROM prices
  WINDOW w AS (PARTITION BY ticker ORDER BY day)
), g AS (
  SELECT *, SUM(brk) OVER (PARTITION BY ticker ORDER BY day) AS grp FROM f
), runs AS (
  SELECT ticker, MIN(day) AS start_day, MAX(day) AS end_day, COUNT(*) AS length FROM g GROUP BY ticker, grp
)
SELECT ticker, start_day, end_day, length
FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY ticker ORDER BY length DESC, start_day) AS rn FROM runs)
WHERE rn = 1
ORDER BY ticker;
`,
      explanation: md('Two independent break conditions OR-ed into one flag, then the usual running-sum island id. Equal closes break a strictly rising run — easy to get wrong with ≥.'),
      tests: [
        { name: 'Example', tables: { prices: [['AB', '2024-01-01', 10], ['AB', '2024-01-02', 11], ['AB', '2024-01-03', 12], ['AB', '2024-01-04', 12], ['AB', '2024-01-05', 13], ['AB', '2024-01-08', 14], ['AB', '2024-01-09', 15]] } },
        { name: 'Long halt', hidden: true, tables: { prices: [['H', '2024-03-01', 1], ['H', '2024-03-02', 2], ['H', '2024-03-10', 3], ['H', '2024-03-11', 4], ['H', '2024-03-12', 5]] } },
        { name: 'Falling only', hidden: true, tables: { prices: [['F', '2024-01-01', 9], ['F', '2024-01-02', 8], ['F', '2024-01-03', 7]] } },
        { name: 'Two tickers', hidden: true, tables: { prices: [['A', '2024-01-01', 1], ['A', '2024-01-02', 2], ['B', '2024-01-01', 5], ['B', '2024-01-04', 6], ['B', '2024-01-05', 7]] } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-kv-log-metrics',
      title: 'Metrics from Free-Form key=value Log Lines',
      topics: ['Regular Expressions', 'String Functions', 'Statistics'],
      patterns: ['Regex extraction with quoted values'],
      domains: ['Web server logs'],
      summary: 'Keys in any order, some missing, values sometimes quoted with spaces.',
      description: md(
        'Each `line` holds `key=value` pairs separated by spaces, in any order. A value may be quoted (`path="/search results"`), in which case it can contain spaces. Lines without a `path` are ignored. `status` and `latency_ms` may be missing.',
        '',
        'Per path return `path`, `requests`, `errors` (status ≥ 500) and `p50_ms` — the lower median of the latencies present (`quantile_disc(…, 0.5)`, NULL if none). Order by `requests` descending, then `path`.',
      ),
      hints: ['One regex per key: `\\bkey=("([^"]*)"|(\\S+))` — take the quoted group if present, else the bare one.', 'Anchor on a word boundary or a leading space so `xpath=` doesn’t match `path=`.'],
      schema: { logs: 'id INTEGER Line, line VARCHAR Raw log line' },
      solution: `WITH f AS (
  SELECT
    COALESCE(NULLIF(regexp_extract(line, '(^| )path="([^"]*)"', 2), ''), NULLIF(regexp_extract(line, '(^| )path=([^" ]\\S*)', 2), '')) AS path,
    TRY_CAST(NULLIF(regexp_extract(line, '(^| )status=(\\d+)', 2), '') AS INTEGER) AS status,
    TRY_CAST(NULLIF(regexp_extract(line, '(^| )latency_ms=(\\d+)', 2), '') AS INTEGER) AS latency
  FROM logs
)
SELECT path, COUNT(*) AS requests, COUNT(*) FILTER (WHERE status >= 500) AS errors,
       quantile_disc(latency, 0.5) AS p50_ms
FROM f
WHERE path IS NOT NULL
GROUP BY path
ORDER BY requests DESC, path;
`,
      explanation: md('Semi-structured text is parsed key by key with anchored regexes; quoted and bare forms are separate alternatives. `TRY_CAST` and `NULLIF(…, \'\')` keep missing keys as NULL so aggregates skip them instead of failing.'),
      tests: [
        { name: 'Example', tables: { logs: [
          [1, 'ts=1 path=/home status=200 latency_ms=120'],
          [2, 'latency_ms=300 status=503 path=/home ts=2'],
          [3, 'ts=3 path="/search results" status=200 latency_ms=80'],
          [4, 'ts=4 status=200 latency_ms=10'],
          [5, 'ts=5 path=/home latency_ms=200'],
        ] } },
        { name: 'Lookalike keys', hidden: true, tables: { logs: [
          [1, 'xpath=/evil path=/ok status=500'],
          [2, 'path=/ok mystatus=500 status=200 latency_ms=5'],
        ] } },
        { name: 'Quoted value with equals sign', hidden: true, tables: { logs: [
          [1, 'path="/q?a=b c" latency_ms=7'], [2, 'path="/q?a=b c" latency_ms=3 status=502'], [3, 'path="/q?a=b c" latency_ms=9'], [4, 'path="/q?a=b c" latency_ms=1'],
        ] } },
        { name: 'No latency at all', hidden: true, tables: { logs: [[1, 'path=/x status=404'], [2, 'path=/x']] } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-org-rollup',
      title: 'Whole-Org Headcount, Payroll and Depth for Every Manager',
      topics: ['Recursive CTEs', 'Hierarchies & Graphs', 'Aggregation'],
      patterns: ['Ancestor closure table'],
      domains: ['HR / People'],
      summary: 'Transitive reports, their total salary and how many levels sit below each manager.',
      description: md(
        'For every employee with at least one report (direct or indirect), return `manager_id`, `reports` (everyone below them at any depth), `org_salary` (sum of those reports’ salaries, excluding the manager) and `depth` (number of levels below them). Order by `reports` descending, then `manager_id`.',
      ),
      hints: ['Build a closure table of (ancestor, employee, distance) with a recursive CTE walking up the manager chain.'],
      schema: { employees: 'id INTEGER Employee, manager_id INTEGER Manager (NULL at the top), salary INTEGER Salary' },
      solution: `WITH RECURSIVE up(ancestor, emp, dist) AS (
  SELECT manager_id, id, 1 FROM employees WHERE manager_id IS NOT NULL
  UNION ALL
  SELECT e.manager_id, up.emp, up.dist + 1
  FROM up JOIN employees e ON e.id = up.ancestor
  WHERE e.manager_id IS NOT NULL
)
SELECT up.ancestor AS manager_id, COUNT(*) AS reports, SUM(s.salary) AS org_salary, MAX(up.dist) AS depth
FROM up
JOIN employees s ON s.id = up.emp
GROUP BY up.ancestor
ORDER BY reports DESC, manager_id;
`,
      explanation: md('A closure table (every ancestor–descendant pair with its distance) answers all subtree questions with a plain GROUP BY. Building it bottom-up from each employee avoids recursing separately for every manager.'),
      tests: [
        { name: 'Example', tables: { employees: [[1, null, 300], [2, 1, 200], [3, 1, 150], [4, 2, 100], [5, 4, 80], [6, 3, 90]] } },
        { name: 'Two separate trees', hidden: true, tables: { employees: [[10, null, 5], [11, 10, 4], [20, null, 9], [21, 20, 3], [22, 20, 2], [23, 22, 1]] } },
        { name: 'Flat team', hidden: true, tables: { employees: [[1, null, 10], [2, 1, 1], [3, 1, 1], [4, 1, 1]] } },
        { name: 'Long chain', hidden: true, tables: { employees: [[1, null, 1], [2, 1, 2], [3, 2, 3], [4, 3, 4], [5, 4, 5]] } },
      ],
    }),

    sql({
      ...X,
      id: 'xt-windowed-funnel',
      title: 'Best-Attempt Funnel Within 24 Hours',
      topics: ['Funnels & Retention', 'Joins', 'Aggregation'],
      patterns: ['Earliest next step per attempt'],
      domains: ['E-commerce / Sales'],
      summary: 'Every view starts an attempt; count users by the furthest step any attempt reached.',
      description: md(
        'Each `view` starts an attempt. The attempt reaches `cart` if a cart event follows it (strictly later) within 1440 minutes of the view, and reaches `buy` if a buy follows that cart (strictly later) still within 1440 minutes of the **view**. A user’s level is the best over their attempts; events before any view never count.',
        '',
        'Return `step` and `users` (users whose level reached at least that step) for `view`, `cart`, `buy` in funnel order.',
      ),
      hints: ['For each view take the earliest qualifying cart — it can only help the buy step.', 'Then the earliest buy after that cart and before the view’s deadline.'],
      schema: { events: 'user_id INTEGER User, ts INTEGER Minutes, step VARCHAR view / cart / buy' },
      solution: `WITH v AS (
  SELECT user_id, ts AS vts FROM events WHERE step = 'view'
), c AS (
  SELECT v.user_id, v.vts, MIN(e.ts) AS cts
  FROM v LEFT JOIN events e
    ON e.user_id = v.user_id AND e.step = 'cart' AND e.ts > v.vts AND e.ts <= v.vts + 1440
  GROUP BY v.user_id, v.vts
), b AS (
  SELECT c.user_id, c.vts, c.cts, MIN(e.ts) AS bts
  FROM c LEFT JOIN events e
    ON e.user_id = c.user_id AND e.step = 'buy' AND c.cts IS NOT NULL AND e.ts > c.cts AND e.ts <= c.vts + 1440
  GROUP BY c.user_id, c.vts, c.cts
), lvl AS (
  SELECT user_id, MAX(1 + CAST(cts IS NOT NULL AS INTEGER) + CAST(bts IS NOT NULL AS INTEGER)) AS level
  FROM b GROUP BY user_id
)
SELECT s.step, COUNT(l.user_id) AS users
FROM (VALUES (1, 'view'), (2, 'cart'), (3, 'buy')) AS s(n, step)
LEFT JOIN lvl l ON l.level >= s.n
GROUP BY s.n, s.step
ORDER BY s.n;
`,
      explanation: md('Choosing the earliest cart per attempt is optimal (an exchange argument): any buy valid after a later cart is also after the earliest one, and the deadline is fixed by the view. That reduces an ordered pattern search to two MIN joins.'),
      tests: [
        { name: 'Example', tables: { events: [[1, 0, 'view'], [1, 100, 'cart'], [1, 200, 'buy'], [2, 0, 'view'], [2, 2000, 'cart'], [3, 50, 'cart'], [3, 60, 'view'], [3, 70, 'buy']] } },
        { name: 'Second attempt succeeds', hidden: true, tables: { events: [[1, 0, 'view'], [1, 10, 'cart'], [1, 1500, 'view'], [1, 1600, 'cart'], [1, 1700, 'buy']] } },
        { name: 'Buy after the deadline', hidden: true, tables: { events: [[1, 0, 'view'], [1, 1000, 'cart'], [1, 1441, 'buy'], [2, 0, 'view'], [2, 0, 'cart'], [2, 1, 'cart'], [2, 1440, 'buy']] } },
        { name: 'Nobody views', hidden: true, tables: { events: [[1, 0, 'cart'], [1, 1, 'buy'], [2, 5, 'view']] } },
      ],
    }),
  ],
};
