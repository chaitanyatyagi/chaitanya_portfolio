// PySpark pack 10 — DataDrill Originals, Extreme tier. Set-based tricks that
// replace loops (interval overlap FIFO, reflected running sums, sweep lines,
// exact medians), iterative DataFrame algorithms driven from Python (label
// propagation, level-by-level explosion, entity resolution) and batch SCD2
// merges with several changes per key. Every solution is written to be
// correct on real Spark and in the sqlframe sandbox (see ARCHITECTURE §13.2).
import { pyspark, md, code } from './define.js';

const X = { difficulty: 'Extreme', original: true, roles: ['Data Engineer'] };
const CUM = 'Window.unboundedPreceding, Window.currentRow';

export default {
  problems: [
    pyspark({
      ...X,
      id: 'xs-fifo-allocation',
      title: 'FIFO Stock Allocation as an Interval Join',
      topics: ['Window Functions', 'Joins', 'Aggregation'],
      patterns: ['Cumulative ranges + interval overlap'],
      domains: ['Inventory / Supply chain'],
      summary: 'Cost every sale against the oldest stock without iterating row by row.',
      description: md(
        'Purchase lots are consumed **first in, first out** per SKU (lots ordered by `bought_at`, `lot_id`; sales by `sold_at`, `sale_id`). A sale may draw from several lots. Units beyond all purchased stock are `unfilled`.',
        '',
        'Return `sale_id`, `cogs` (units × `unit_cost` summed over the lots it drew from, rounded to 2) and `unfilled`.',
      ),
      hints: ['Give lots and sales half-open ranges on the cumulative-units axis, join where ranges overlap, and the overlap length is the units moved.', 'Aggregate the matches first, then left-join back to sales so unmatched sales keep their full quantity unfilled.'],
      schema: {
        purchases: 'lot_id INTEGER Lot, sku VARCHAR SKU, bought_at INTEGER Time, qty INTEGER Units, unit_cost DOUBLE Cost per unit',
        sales: 'sale_id INTEGER Sale, sku VARCHAR SKU, sold_at INTEGER Time, qty INTEGER Units',
      },
      solution: code`def solve(spark, purchases, sales):
    wp = Window.partitionBy("sku").orderBy("bought_at", "lot_id").rowsBetween(${CUM})
    ws = Window.partitionBy("sku").orderBy("sold_at", "sale_id").rowsBetween(${CUM})
    p = (purchases.withColumn("p_hi", F.sum("qty").over(wp))
         .select(F.col("sku").alias("p_sku"), "unit_cost", (F.col("p_hi") - F.col("qty")).alias("p_lo"), "p_hi"))
    s = (sales.withColumn("s_hi", F.sum("qty").over(ws))
         .select("sale_id", "sku", "qty", (F.col("s_hi") - F.col("qty")).alias("s_lo"), "s_hi"))
    m = (s.join(p, (s.sku == p.p_sku) & (p.p_lo < s.s_hi) & (p.p_hi > s.s_lo))
         .withColumn("units", F.least("s_hi", "p_hi") - F.greatest("s_lo", "p_lo"))
         .groupBy(F.col("sale_id").alias("m_id"))
         .agg(F.sum("units").alias("filled"), F.sum(F.col("units") * F.col("unit_cost")).alias("cost")))
    out = s.join(m, s.sale_id == m.m_id, "left")
    out = out.withColumn("cogs", F.round(F.coalesce(F.col("cost"), F.lit(0.0)), 2))
    out = out.withColumn("unfilled", F.col("qty") - F.coalesce(F.col("filled"), F.lit(0)))
    return out.select("sale_id", "cogs", "unfilled")
`,
      explanation: md('FIFO is "match the k-th unit sold with the k-th unit bought", so both sides become intervals on one axis and matching becomes a range join — fully parallel, no driver-side loop. Aggregating before the left join keeps unmatched sales and avoids the sandbox’s column-resolution quirk after aggregate + left join.'),
      tests: [
        { name: 'Example', tables: {
          purchases: [[1, 'A', 1, 10, 2.0], [2, 'A', 2, 5, 3.0], [3, 'B', 1, 4, 10.0]],
          sales: [[100, 'A', 5, 8], [101, 'A', 6, 6], [102, 'B', 3, 6]],
        } },
        { name: 'Spans three lots', hidden: true, tables: { purchases: [[1, 'X', 1, 2, 1.5], [2, 'X', 2, 2, 2.5], [3, 'X', 3, 2, 4.0]], sales: [[1, 'X', 9, 5]] } },
        { name: 'Time order beats id order', hidden: true, tables: { purchases: [[7, 'Q', 2, 3, 9.0], [8, 'Q', 1, 3, 1.0]], sales: [[50, 'Q', 4, 2], [40, 'Q', 5, 3]] } },
        { name: 'No stock for the SKU', hidden: true, tables: { purchases: [[1, 'A', 1, 1, 5.0]], sales: [[1, 'Z', 1, 3], [2, 'A', 2, 1]] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-floored-balance',
      title: 'Balances That Can’t Go Below Zero — Without a Loop',
      topics: ['Window Functions', 'Aggregation'],
      patterns: ['Reflected running sum'],
      domains: ['Fintech / Payments'],
      summary: 'Partially decline overdrafts and compute balances with two window functions.',
      description: md(
        'Each account starts at 0. Withdrawals (negative amounts) apply only as far as the balance allows; the remainder is declined. Return `account`, `ts`, `amount`, `applied` and `balance` for every transaction — using window functions only (no collect, no Python loop).',
      ),
      hints: ['balance = running_sum − min(0, running minimum of running_sum).'],
      schema: { wallet_tx: 'account VARCHAR Account, ts INTEGER Time (unique per account), amount INTEGER Signed amount' },
      solution: code`def solve(spark, wallet_tx):
    cum = Window.partitionBy("account").orderBy("ts").rowsBetween(${CUM})
    seq = Window.partitionBy("account").orderBy("ts")
    df = wallet_tx.withColumn("raw", F.sum("amount").over(cum))
    df = df.withColumn("low", F.least(F.lit(0), F.min("raw").over(cum)))
    df = df.withColumn("balance", F.col("raw") - F.col("low"))
    df = df.withColumn("prev", F.coalesce(F.lag("balance").over(seq), F.lit(0)))
    return df.select("account", "ts", "amount", (F.col("balance") - F.col("prev")).alias("applied"), "balance")
`,
      explanation: md('The floored balance is the free running sum reflected at zero: whatever pushed the free sum to a new low below 0 was exactly the declined amount. Two windows replace what looks like an inherently sequential state machine — and they parallelise across accounts.'),
      tests: [
        { name: 'Example', tables: { wallet_tx: [['a', 1, 10], ['a', 2, -30], ['a', 3, 5], ['a', 4, -3], ['a', 5, -10]] } },
        { name: 'Opens with a withdrawal', hidden: true, tables: { wallet_tx: [['z', 1, -5], ['z', 2, 7], ['z', 3, -7], ['z', 4, -1]] } },
        { name: 'Two accounts', hidden: true, tables: { wallet_tx: [['p', 1, 100], ['q', 1, -1], ['p', 2, -40], ['q', 2, 20], ['p', 3, -70], ['q', 3, -5], ['p', 4, 15]] } },
        { name: 'Never declined', hidden: true, tables: { wallet_tx: [['m', 1, 50], ['m', 2, -10], ['m', 3, -10]] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-connected-components',
      title: 'Connected Components by Label Propagation',
      topics: ['Joins', 'Aggregation', 'DataFrame Basics'],
      patterns: ['Iterate joins to a fixed point'],
      domains: ['Social network'],
      summary: 'Give every node the smallest node id in its component, iterating DataFrame joins until nothing changes.',
      description: md(
        'Undirected `edges` connect nodes listed in `nodes` (some nodes are isolated; edges may repeat or be self-loops). Return `node_id` and `component` — the smallest `node_id` reachable from it.',
        '',
        'Drive the iteration from Python: each round, every node takes the minimum label among itself and its neighbours; stop when no label changes. Re-materialise the labels each round so the query plan doesn’t grow without bound.',
      ),
      hints: ['Make the edge list symmetric once (a→b and b→a).', 'Round: join edges to labels on src, take min(label) per dst together with the current labels, count how many changed.', 'Rebuild the labels DataFrame from collected rows each round (the sandbox’s stand-in for `checkpoint()`).'],
      schema: { nodes: 'node_id INTEGER Node', edges: 'a INTEGER Node, b INTEGER Node' },
      solution: code`def _fresh(spark, df, schema):
    return spark.createDataFrame([tuple(r) for r in df.collect()], schema)

def solve(spark, nodes, edges):
    both = edges.select(F.col("a").alias("src"), F.col("b").alias("dst")).union(
        edges.select(F.col("b").alias("src"), F.col("a").alias("dst")))
    both = _fresh(spark, both.distinct(), "src int, dst int")
    labels = _fresh(spark, nodes.select(F.col("node_id").alias("node"), F.col("node_id").alias("label")), "node int, label int")
    while True:
        cand = both.join(labels, both.src == labels.node).select(F.col("dst").alias("node"), F.col("label"))
        new = _fresh(spark, labels.union(cand).groupBy("node").agg(F.min("label").alias("label")), "node int, label int")
        old = labels.select(F.col("node").alias("o_node"), F.col("label").alias("o_label"))
        changed = new.join(old, new.node == old.o_node).filter(F.col("label") != F.col("o_label")).count()
        labels = new
        if changed == 0:
            break
    return labels.select(F.col("node").alias("node_id"), F.col("label").alias("component"))
`,
      explanation: md('Graph algorithms on DataFrames are fixed-point iterations: each round is a join + aggregate, and the number of rounds is bounded by the graph diameter. The engineering detail is lineage: without checkpointing (here, re-materialising) every round nests the previous plan and the job slows down quadratically.'),
      tests: [
        { name: 'Example', tables: { nodes: [[1], [2], [3], [4], [5], [6], [7]], edges: [[1, 2], [2, 3], [5, 4], [6, 6]] } },
        { name: 'Long chain needs many rounds', hidden: true, tables: { nodes: [[9], [8], [7], [6], [5], [4], [3], [2], [1]], edges: [[9, 8], [8, 7], [7, 6], [6, 5], [5, 4], [4, 3], [3, 2], [2, 1]] } },
        { name: 'Duplicates and a cycle', hidden: true, tables: { nodes: [[10], [20], [30], [40]], edges: [[30, 20], [20, 30], [20, 10], [10, 30], [40, 40]] } },
        { name: 'No edges', hidden: true, tables: { nodes: [[3], [1]], edges: [] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-bom-levels',
      title: 'Explode a Bill of Materials Level by Level',
      topics: ['Joins', 'Aggregation', 'Set Operations'],
      patterns: ['Breadth-first expansion with an anti join'],
      domains: ['Manufacturing'],
      summary: 'No recursive CTEs in the DataFrame API — expand one level per iteration.',
      description: md(
        '`bom(parent, child, qty)` is a DAG (shared sub-assemblies allowed); items that are never a parent are raw materials. From `orders(product, units)`, compute total raw `units` per `material`, counting every path. Expand one BOM level per iteration until nothing is left to expand.',
      ),
      hints: ['Each round: rows whose item is not a parent (left_anti) are finished; rows whose item is a parent join the BOM to produce the next level.', 'Accumulate finished rows across rounds, then group at the end.'],
      schema: {
        bom: 'parent VARCHAR Assembly, child VARCHAR Component, qty INTEGER Units per parent',
        orders: 'product VARCHAR Item, units INTEGER Units ordered',
      },
      solution: code`def solve(spark, bom, orders):
    parents = bom.select(F.col("parent").alias("p")).distinct()
    level = orders.select(F.col("product").alias("item"), F.col("units").cast("long").alias("units"))
    done = []
    for _ in range(64):
        rows = level.collect()
        if not rows:
            break
        level = spark.createDataFrame([tuple(r) for r in rows], "item string, units long")
        done += [tuple(r) for r in level.join(parents, level.item == parents.p, "left_anti").collect()]
        level = (level.join(bom, level.item == bom.parent)
                 .select(F.col("child").alias("item"), (F.col("units") * F.col("qty")).alias("units")))
    raw = spark.createDataFrame(done, "item string, units long")
    return raw.groupBy(F.col("item").alias("material")).agg(F.sum("units").alias("units"))
`,
      explanation: md('A recursive CTE is breadth-first expansion; in the DataFrame API you write the loop yourself. The anti join separates leaves from items to expand, and the bounded loop doubles as cycle protection. Materialising each level keeps the plan small.'),
      tests: [
        { name: 'Example', tables: { bom: [['bike', 'wheel', 2], ['bike', 'frame', 1], ['wheel', 'spoke', 32], ['wheel', 'rim', 1], ['frame', 'tube', 3]], orders: [['bike', 10]] } },
        { name: 'Diamond counts both paths', hidden: true, tables: { bom: [['kit', 'a', 2], ['kit', 'b', 3], ['a', 'screw', 4], ['b', 'screw', 5], ['b', 'plate', 1]], orders: [['kit', 1], ['a', 2]] } },
        { name: 'Raw items ordered directly', hidden: true, tables: { bom: [['x', 'y', 2]], orders: [['y', 3], ['x', 1], ['z', 4]] } },
        { name: 'Deep chain', hidden: true, tables: { bom: [['l1', 'l2', 2], ['l2', 'l3', 2], ['l3', 'l4', 2], ['l4', 'ore', 3]], orders: [['l1', 5], ['l3', 1]] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-asof-valid-quote',
      title: 'As-Of Join to the Last Valid Quote',
      topics: ['Joins', 'Window Functions', 'Data Quality'],
      patterns: ['As-of join with validity filter'],
      domains: ['Trading / Markets'],
      summary: 'Latest non-crossed quote at or before each trade; stale after 5 seconds.',
      description: md(
        'For each trade, use the latest quote for its symbol at or before the trade time, skipping crossed quotes (`bid > ask`); ties on time go to the higher `quote_id`. Return `trade_id`, `quote_ts`, `mid` (`(bid + ask) / 2` rounded to 4, only if the quote is ≤ 5 s old) and `status` (`ok` / `stale` / `no_quote`).',
      ),
      hints: ['Filter crossed quotes before the join, left-join on symbol and time, then keep row_number() = 1 per trade.'],
      schema: {
        trades: 'trade_id INTEGER Trade, sym VARCHAR Symbol, ts INTEGER Seconds',
        quotes: 'quote_id INTEGER Quote, sym VARCHAR Symbol, ts INTEGER Seconds, bid DOUBLE Bid, ask DOUBLE Ask',
      },
      solution: code`def solve(spark, trades, quotes):
    q = (quotes.filter(F.col("bid") <= F.col("ask"))
         .select("quote_id", F.col("sym").alias("q_sym"), F.col("ts").alias("q_ts"),
                 ((F.col("bid") + F.col("ask")) / 2).alias("mid_raw")))
    m = trades.join(q, (trades.sym == q.q_sym) & (q.q_ts <= trades.ts), "left")
    w = Window.partitionBy("trade_id").orderBy(F.col("q_ts").desc(), F.col("quote_id").desc())
    m = m.withColumn("rn", F.row_number().over(w)).filter(F.col("rn") == 1)
    m = m.withColumn("age", F.col("ts") - F.col("q_ts"))
    return m.select(
        "trade_id",
        F.col("q_ts").alias("quote_ts"),
        F.when(F.col("q_ts").isNotNull() & (F.col("age") <= 5), F.round("mid_raw", 4)).alias("mid"),
        F.when(F.col("q_ts").isNull(), "no_quote").when(F.col("age") > 5, "stale").otherwise("ok").alias("status"),
    )
`,
      explanation: md('Spark has no native as-of join, so it is "range join + latest per key". Filtering invalid quotes *before* ranking is what lets a trade fall back to an older valid quote instead of losing its match.'),
      tests: [
        { name: 'Example', tables: { trades: [[1, 'AAA', 10], [2, 'AAA', 20], [3, 'BBB', 5]], quotes: [[1, 'AAA', 8, 99.0, 101.0], [2, 'AAA', 9, 102.0, 101.0], [3, 'AAA', 12, 100.0, 100.5]] } },
        { name: 'Same-second quotes', hidden: true, tables: { trades: [[1, 'X', 100]], quotes: [[5, 'X', 100, 10.0, 10.2], [9, 'X', 100, 10.1, 10.3], [7, 'X', 100, 10.0, 10.1]] } },
        { name: 'Only crossed quotes', hidden: true, tables: { trades: [[1, 'Y', 50], [2, 'Y', 60]], quotes: [[1, 'Y', 49, 5.0, 4.0], [2, 'Y', 52, 3.0, 3.5]] } },
        { name: 'Five seconds is still fresh', hidden: true, tables: { trades: [[1, 'Z', 15], [2, 'Z', 16]], quotes: [[1, 'Z', 10, 1.0, 1.5]] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-scd2-batch-merge',
      title: 'Merge a Batch with Several Changes per Key into SCD2',
      topics: ['SCD & Incremental Loads', 'Window Functions', 'Set Operations'],
      patterns: ['Sequence current + changes, drop no-ops, chain with lead'],
      domains: ['Data warehousing'],
      summary: 'A day’s batch can change a key twice, repeat the current value, or introduce a new key.',
      description: md(
        '`dim` is an SCD2 table (`valid_to` NULL and `is_current` true for the open version). `changes` holds the batch: possibly several rows per key on different dates, possibly repeating the current tier (a no-op), possibly for brand-new keys.',
        '',
        'Return the full new dimension (`customer_id`, `tier`, `valid_from`, `valid_to`, `is_current`): history rows untouched; for each key, order its current version followed by its changes by date, drop rows whose tier equals the previous row’s, close each surviving version at the next one’s date, and leave the last one open.',
      ),
      hints: ['Union the current versions (marked src 0) with the changes (src 1), lag over (key, date, src) to drop no-ops, then lead over the survivors.'],
      schema: {
        dim: 'customer_id INTEGER Customer, tier VARCHAR Tier, valid_from DATE From, valid_to DATE To (NULL = open), is_current BOOLEAN Current',
        changes: 'customer_id INTEGER Customer, tier VARCHAR New tier, changed_on DATE Effective date',
      },
      solution: code`def solve(spark, dim, changes):
    history = dim.filter(~F.col("is_current"))
    cur = dim.filter(F.col("is_current")).select("customer_id", "tier", F.col("valid_from").alias("d"), F.lit(0).alias("src"))
    chg = changes.select("customer_id", "tier", F.col("changed_on").alias("d"), F.lit(1).alias("src"))
    seq = cur.union(chg)
    w = Window.partitionBy("customer_id").orderBy("d", "src")
    seq = seq.withColumn("prev", F.lag("tier").over(w))
    kept = seq.filter((F.col("src") == 0) | F.col("prev").isNull() | (F.col("tier") != F.col("prev")))
    kept = kept.withColumn("next_d", F.lead("d").over(w))
    versions = kept.select(
        "customer_id", "tier",
        F.col("d").alias("valid_from"),
        F.col("next_d").alias("valid_to"),
        F.col("next_d").isNull().alias("is_current"),
    )
    return history.select("customer_id", "tier", "valid_from", "valid_to", "is_current").union(versions)
`,
      explanation: md('Treating the current version as the first element of each key’s change sequence makes "close the old version" and "chain several new versions" the same `lead` operation. Dropping rows equal to their predecessor removes no-op updates — including a change that merely repeats an earlier change in the same batch.'),
      tests: [
        { name: 'Example', tables: {
          dim: [[1, 'basic', '2023-01-01', '2024-01-01', false], [1, 'plus', '2024-01-01', null, true], [2, 'gold', '2024-02-01', null, true]],
          changes: [[1, 'gold', '2024-06-01'], [1, 'gold', '2024-06-03'], [1, 'basic', '2024-06-05'], [2, 'gold', '2024-06-02'], [3, 'basic', '2024-06-04']],
        } },
        { name: 'Empty batch', hidden: true, tables: { dim: [[5, 'x', '2024-01-01', null, true]], changes: [] } },
        { name: 'Change back and forth', hidden: true, tables: {
          dim: [[7, 'a', '2024-01-01', null, true]],
          changes: [[7, 'b', '2024-03-01'], [7, 'a', '2024-03-02'], [7, 'b', '2024-03-03']],
        } },
        { name: 'New key with a no-op repeat', hidden: true, tables: { dim: [], changes: [[9, 'p', '2024-05-01'], [9, 'p', '2024-05-02'], [9, 'q', '2024-05-03']] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-golden-records',
      title: 'Resolve Duplicate Customers into Golden Records',
      topics: ['Joins', 'Aggregation', 'Data Quality'],
      patterns: ['Link by shared keys → components → latest non-null per field'],
      domains: ['Customer data / CRM'],
      summary: 'Records sharing an email or a phone (transitively) are one customer; build its best record.',
      description: md(
        'Two records belong to the same customer if they share a non-null `email` or a non-null `phone` — transitively (A shares an email with B, B a phone with C ⇒ A, B, C are one customer).',
        '',
        'Return one row per customer: `cluster_id` (smallest `rec_id`), `records` (count), and `name`, `email`, `phone` — each the **latest non-null** value of that field by `updated_at` (ties: higher `rec_id`).',
      ),
      hints: ['Link every record to the smallest rec_id sharing its email, and likewise for phone; then run label propagation over those links.', 'Latest non-null per field: max_by(field, key) where key is NULL whenever the field is NULL — max_by ignores rows with a NULL key.'],
      schema: { customers: 'rec_id INTEGER Record, name VARCHAR Name, email VARCHAR Email, phone VARCHAR Phone, updated_at INTEGER Last update' },
      solution: code`def _fresh(spark, df, schema):
    return spark.createDataFrame([tuple(r) for r in df.collect()], schema)

def solve(spark, customers):
    links = None
    for key in ("email", "phone"):
        g = (customers.filter(F.col(key).isNotNull())
             .groupBy(F.col(key).alias("k")).agg(F.min("rec_id").alias("hub"))
             .select(F.col("k").alias("g_key"), "hub"))
        part = customers.join(g, customers[key] == g.g_key).select(F.col("rec_id").alias("a"), F.col("hub").alias("b"))
        links = part if links is None else links.union(part)
    edges = _fresh(spark, links.union(links.select(F.col("b").alias("a"), F.col("a").alias("b"))).distinct(), "src int, dst int")
    labels = _fresh(spark, customers.select(F.col("rec_id").alias("node"), F.col("rec_id").alias("label")), "node int, label int")
    while True:
        cand = edges.join(labels, edges.src == labels.node).select(F.col("dst").alias("node"), "label")
        new = _fresh(spark, labels.union(cand).groupBy("node").agg(F.min("label").alias("label")), "node int, label int")
        old = labels.select(F.col("node").alias("o_node"), F.col("label").alias("o_label"))
        changed = new.join(old, new.node == old.o_node).filter(F.col("label") != F.col("o_label")).count()
        labels = new
        if changed == 0:
            break
    df = customers.join(labels, customers.rec_id == labels.node)
    # Ordering key is NULL when the field is NULL, so max_by skips those rows.
    order = lambda c: F.when(F.col(c).isNotNull(), F.col("updated_at").cast("long") * 1000000 + F.col("rec_id"))
    return df.groupBy(F.col("label").alias("cluster_id")).agg(
        F.count("*").alias("records"),
        F.max_by("name", order("name")).alias("name"),
        F.max_by("email", order("email")).alias("email"),
        F.max_by("phone", order("phone")).alias("phone"),
    )
`,
      explanation: md('Entity resolution is a connected-components problem over "shares an identifier" links; linking each record to a hub per key keeps the edge count linear instead of quadratic. Survivorship ("latest non-null wins") is one `max_by` per field whose ordering key is NULL exactly when the field is NULL — such rows are ignored, so the newest *non-null* value wins. (Comparing structs with NULL fields is engine-specific — DuckDB sorts them high — so avoid relying on it.)'),
      tests: [
        { name: 'Example', tables: { customers: [
          [1, 'Ann', 'ann@x.io', null, 10], [2, 'Ann B', null, '555-1', 20], [3, null, 'ann@x.io', '555-1', 30],
          [4, 'Bob', 'bob@y.io', '555-9', 5], [5, 'Rob', 'rob@z.io', null, 50],
        ] } },
        { name: 'Transitive chain', hidden: true, tables: { customers: [
          [10, 'a', 'e1', null, 1], [11, 'b', 'e1', 'p1', 2], [12, 'c', 'e2', 'p1', 3], [13, null, 'e2', 'p2', 4], [14, 'z', null, 'p2', 0],
        ] } },
        { name: 'All nulls stay apart', hidden: true, tables: { customers: [[1, 'x', null, null, 1], [2, 'y', null, null, 2]] } },
        { name: 'Tie on update time', hidden: true, tables: { customers: [[1, 'first', 'm@m', null, 7], [2, 'second', 'm@m', null, 7]] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-grace-streak',
      title: 'Longest Streak with One Forgiven Day',
      topics: ['Gaps & Islands', 'Window Functions', 'Date & Time'],
      patterns: ['Islands with a tolerance'],
      domains: ['Consumer apps'],
      summary: 'Gaps of up to two days keep a streak alive; return each user’s longest.',
      description: md('Deduplicate logins to days. A streak continues while consecutive login days are at most 2 days apart. Its `length` is calendar days from first to last login, inclusive. Return `user_id`, `start_day`, `length` of each user’s longest streak (earliest on ties).'),
      hints: ['Flag a break when datediff to the previous day is > 2 or there is none; island id = running sum of flags.'],
      schema: { logins: 'user_id INTEGER User, day DATE Login day' },
      solution: code`def solve(spark, logins):
    d = logins.select("user_id", "day").distinct()
    w = Window.partitionBy("user_id").orderBy("day")
    d = d.withColumn("gap", F.datediff(F.col("day"), F.lag("day").over(w)))
    d = d.withColumn("brk", F.when(F.col("gap") <= 2, 0).otherwise(1))
    d = d.withColumn("grp", F.sum("brk").over(w.rowsBetween(${CUM})))
    runs = d.groupBy("user_id", "grp").agg(F.min("day").alias("start_day"), F.max("day").alias("end_day"))
    runs = runs.withColumn("length", F.datediff(F.col("end_day"), F.col("start_day")) + 1)
    r = Window.partitionBy("user_id").orderBy(F.col("length").desc(), F.col("start_day"))
    return runs.withColumn("rn", F.row_number().over(r)).filter(F.col("rn") == 1).select("user_id", "start_day", "length")
`,
      explanation: md('With tolerance, the "date minus row_number" trick no longer works; explicit break flags plus a running sum give island ids for any break rule.'),
      tests: [
        { name: 'Example', tables: { logins: [[1, '2024-01-01'], [1, '2024-01-02'], [1, '2024-01-04'], [1, '2024-01-08'], [1, '2024-01-09'], [2, '2024-03-10'], [2, '2024-03-10']] } },
        { name: 'Two missed days break it', hidden: true, tables: { logins: [[7, '2024-05-01'], [7, '2024-05-04'], [7, '2024-05-05'], [7, '2024-05-07']] } },
        { name: 'Earliest on ties', hidden: true, tables: { logins: [[3, '2024-01-01'], [3, '2024-01-03'], [3, '2024-02-01'], [3, '2024-02-03']] } },
        { name: 'Leap-year boundary', hidden: true, tables: { logins: [[4, '2024-02-27'], [4, '2024-02-29'], [4, '2024-03-02'], [4, '2024-03-03']] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-windowed-funnel',
      title: 'Best-Attempt Funnel Within a Day of Each View',
      topics: ['Funnels & Retention', 'Joins', 'Aggregation'],
      patterns: ['Earliest next step per attempt'],
      domains: ['E-commerce / Sales'],
      summary: 'Each view is an attempt; cart and buy must follow in order within 1440 minutes of it.',
      description: md('Every `view` starts an attempt. It reaches `cart` with a cart strictly after the view within 1440 minutes, and `buy` with a buy strictly after that cart, still within 1440 minutes of the view. A user’s level is their best attempt. Return `step` and `users` reaching at least that step, for `view`, `cart`, `buy`.'),
      hints: ['Earliest qualifying cart per view, then earliest qualifying buy after it — taking the earliest cart can only help.'],
      schema: { events: 'user_id INTEGER User, ts INTEGER Minutes, step VARCHAR view / cart / buy' },
      solution: code`def solve(spark, events):
    v = events.filter(F.col("step") == "view").select(F.col("user_id").alias("u"), F.col("ts").alias("vts"))
    carts = events.filter(F.col("step") == "cart").select(F.col("user_id").alias("cu"), F.col("ts").alias("ct"))
    buys = events.filter(F.col("step") == "buy").select(F.col("user_id").alias("bu"), F.col("ts").alias("bt"))
    c = (v.join(carts, (carts.cu == v.u) & (carts.ct > v.vts) & (carts.ct <= v.vts + 1440), "left")
         .groupBy("u", "vts").agg(F.min("ct").alias("cts")))
    b = (c.join(buys, (buys.bu == c.u) & c.cts.isNotNull() & (buys.bt > c.cts) & (buys.bt <= c.vts + 1440), "left")
         .groupBy("u", "vts", "cts").agg(F.min("bt").alias("bts")))
    lvl = b.groupBy("u").agg(F.max(1 + F.col("cts").isNotNull().cast("int") + F.col("bts").isNotNull().cast("int")).alias("level"))
    counts = {r["level"]: r["n"] for r in lvl.groupBy("level").agg(F.count("*").alias("n")).collect()}
    rows = [(i, s, sum(n for l, n in counts.items() if l >= i)) for i, s in ((1, "view"), (2, "cart"), (3, "buy"))]
    return spark.createDataFrame(rows, "pos int, step string, users int").select("step", "users")
`,
      explanation: md('An ordered pattern with a deadline reduces to two "earliest next event" joins because the deadline is anchored at the view: any buy valid after a later cart is also valid after the earliest one.'),
      tests: [
        { name: 'Example', tables: { events: [[1, 0, 'view'], [1, 100, 'cart'], [1, 200, 'buy'], [2, 0, 'view'], [2, 2000, 'cart'], [3, 50, 'cart'], [3, 60, 'view'], [3, 70, 'buy']] } },
        { name: 'Second attempt succeeds', hidden: true, tables: { events: [[1, 0, 'view'], [1, 10, 'cart'], [1, 1500, 'view'], [1, 1600, 'cart'], [1, 1700, 'buy']] } },
        { name: 'Deadline is anchored at the view', hidden: true, tables: { events: [[1, 0, 'view'], [1, 1000, 'cart'], [1, 1441, 'buy'], [2, 0, 'view'], [2, 0, 'cart'], [2, 1, 'cart'], [2, 1440, 'buy']] } },
        { name: 'No views at all', hidden: true, tables: { events: [[1, 0, 'cart'], [1, 1, 'buy']] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-exact-median',
      title: 'Exact Medians Without percentile Functions',
      topics: ['Statistics', 'Window Functions', 'Aggregation'],
      patterns: ['Middle ranks by count parity'],
      domains: ['Reporting'],
      summary: 'Average the one or two middle values per group — no percentile_approx allowed.',
      description: md('For each `grp` return `n` (non-null values), and the exact `median` of `x` (mean of the two middle values when `n` is even), rounded to 4. Nulls are ignored; a group with only nulls has `n = 0` and a null median. Do not use `percentile`, `percentile_approx` or `median`.'),
      hints: ['Rank non-null values with row_number and count them per group; the middle ranks are floor((n+1)/2) and floor(n/2)+1.', 'Groups made only of nulls must still appear.'],
      schema: { samples: 'grp VARCHAR Group, x DOUBLE Value (nullable)' },
      solution: code`def solve(spark, samples):
    vals = samples.filter(F.col("x").isNotNull())
    w = Window.partitionBy("grp").orderBy("x")
    ranked = vals.withColumn("rn", F.row_number().over(w)).withColumn("n", F.count("x").over(Window.partitionBy("grp")))
    mid = ranked.filter((F.col("rn") == F.floor((F.col("n") + 1) / 2)) | (F.col("rn") == F.floor(F.col("n") / 2) + 1))
    med = mid.groupBy(F.col("grp").alias("m_grp")).agg(F.round(F.avg("x"), 4).alias("median"), F.max("n").alias("cnt"))
    groups = samples.select("grp").distinct()
    out = groups.join(med, groups.grp == med.m_grp, "left")
    out = out.withColumn("n", F.coalesce(F.col("cnt"), F.lit(0)))
    return out.select("grp", "n", "median")
`,
      explanation: md('An exact median needs a total order within each group — a window sort — and the two middle ranks coincide when n is odd. Approximate quantiles exist because this sort is expensive on huge groups; knowing both and when each is acceptable is the point.'),
      tests: [
        { name: 'Example', tables: { samples: [['a', 3.0], ['a', 1.0], ['a', 2.0], ['b', 4.0], ['b', 1.0], ['b', 3.0], ['b', 10.0]] } },
        { name: 'Nulls and an all-null group', hidden: true, tables: { samples: [['c', null], ['c', 5.0], ['c', null], ['d', null]] } },
        { name: 'Duplicates', hidden: true, tables: { samples: [['e', 2.0], ['e', 2.0], ['e', 2.0], ['e', 9.0]] } },
        { name: 'Single values', hidden: true, tables: { samples: [['f', -1.5], ['g', 0.0], ['g', 0.25]] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-histogram-grid',
      title: 'Per-Sensor Histograms with Empty Buckets Filled',
      topics: ['Aggregation', 'Joins', 'Statistics'],
      patterns: ['Dense grid + left join'],
      domains: ['IoT / Telemetry'],
      summary: 'Five equal-width buckets per sensor, edges from each sensor’s own range, zeros included.',
      description: md(
        'For each sensor, split `[min, max]` of its readings into 5 equal-width buckets; bucket = `floor((value − min) / width) + 1`, with the maximum going into bucket 5. If all readings are equal, every reading is in bucket 1.',
        '',
        'Return `sensor`, `bucket` (1–5) and `readings` — every bucket for every sensor, including empty ones.',
      ),
      hints: ['Compute min/max per sensor, assign buckets with least(…, 5), then left-join a sensors × buckets grid and coalesce the counts.'],
      schema: { readings: 'sensor VARCHAR Sensor, value DOUBLE Reading' },
      solution: code`def solve(spark, readings):
    stats = readings.groupBy(F.col("sensor").alias("s")).agg(F.min("value").alias("lo"), F.max("value").alias("hi"))
    r = readings.join(stats, readings.sensor == stats.s)
    width = (F.col("hi") - F.col("lo")) / 5
    r = r.withColumn("bucket", F.when(F.col("hi") == F.col("lo"), 1).otherwise(
        F.least(F.floor((F.col("value") - F.col("lo")) / width) + 1, F.lit(5))).cast("int"))
    counts = r.groupBy(F.col("sensor").alias("c_sensor"), F.col("bucket").alias("c_bucket")).agg(F.count("*").alias("cnt"))
    grid = stats.select(F.col("s").alias("sensor"), F.explode(F.sequence(F.lit(1), F.lit(5))).alias("bucket"))
    out = grid.join(counts, (grid.sensor == counts.c_sensor) & (grid.bucket == counts.c_bucket), "left")
    out = out.withColumn("readings", F.coalesce(F.col("cnt"), F.lit(0)))
    return out.select("sensor", "bucket", "readings")
`,
      explanation: md('Aggregations only produce groups that exist; dashboards need the zeros too. A dense grid (entities × buckets) left-joined to the counts is the standard fix. The `least(…, 5)` clamp keeps the maximum out of a phantom sixth bucket, and the equal-range case avoids a division by zero.'),
      tests: [
        { name: 'Example', tables: { readings: [['t1', 0.0], ['t1', 1.0], ['t1', 9.0], ['t1', 10.0], ['t2', 5.0], ['t2', 5.0]] } },
        { name: 'Bucket edges', hidden: true, tables: { readings: [['e', 0.0], ['e', 2.0], ['e', 4.0], ['e', 6.0], ['e', 8.0], ['e', 10.0]] } },
        { name: 'Negative range', hidden: true, tables: { readings: [['n', -10.0], ['n', -9.9], ['n', 0.0]] } },
        { name: 'Single reading', hidden: true, tables: { readings: [['one', 3.3]] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-peak-concurrency',
      title: 'Peak Concurrent Sessions and When It First Happened',
      topics: ['Window Functions', 'Set Operations', 'Sessionization'],
      patterns: ['Sweep line with ordered deltas'],
      domains: ['Platform / Ops'],
      summary: 'Half-open sessions; an end at t frees capacity before a start at t.',
      description: md('Sessions are half-open `[start_ts, end_ts)`. For each user return `max_concurrent` and `first_at` — the earliest time at which that maximum is reached. A session ending at `t` does not overlap one starting at `t`.'),
      hints: ['Turn sessions into +1 / −1 events, order by (ts, delta) so −1 comes first, and take a running sum.'],
      schema: { sessions: 'user_id INTEGER User, start_ts INTEGER Start, end_ts INTEGER End (exclusive)' },
      solution: code`def solve(spark, sessions):
    ev = sessions.select("user_id", F.col("start_ts").alias("ts"), F.lit(1).alias("delta")).union(
        sessions.select("user_id", F.col("end_ts").alias("ts"), F.lit(-1).alias("delta")))
    w = Window.partitionBy("user_id").orderBy("ts", "delta").rowsBetween(${CUM})
    ev = ev.withColumn("live", F.sum("delta").over(w))
    peak = ev.groupBy(F.col("user_id").alias("p_user")).agg(F.max("live").alias("max_concurrent"))
    hit = ev.join(peak, (ev.user_id == peak.p_user) & (ev.live == peak.max_concurrent))
    return hit.groupBy("user_id", "max_concurrent").agg(F.min("ts").alias("first_at"))
`,
      explanation: md('A sweep line turns interval overlap into a running sum. Ordering −1 before +1 at equal timestamps encodes half-open intervals; getting it backwards reports phantom overlaps at every hand-off.'),
      tests: [
        { name: 'Example', tables: { sessions: [[1, 0, 10], [1, 5, 15], [1, 10, 20], [1, 12, 13], [2, 0, 5]] } },
        { name: 'Back-to-back never overlap', hidden: true, tables: { sessions: [[3, 0, 5], [3, 5, 10], [3, 10, 15]] } },
        { name: 'Peak reached twice', hidden: true, tables: { sessions: [[4, 0, 2], [4, 1, 3], [4, 10, 12], [4, 11, 13]] } },
        { name: 'Nested', hidden: true, tables: { sessions: [[5, 0, 100], [5, 10, 90], [5, 20, 80], [5, 30, 31]] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-friend-triangles',
      title: 'Triangles per User in a Messy Edge List',
      topics: ['Joins', 'Deduplication', 'Aggregation'],
      patterns: ['Canonical edges + ordered triple join'],
      domains: ['Social network'],
      summary: 'Undirected, duplicated, self-looped edges — count each user’s closed triangles.',
      description: md('`friendships` is undirected and may contain both directions, duplicates and self-loops. Return every user in `users` with `triangles` — the number of triples of distinct mutual friends they belong to (0 allowed).'),
      hints: ['Canonical edges (least, greatest), distinct, no self-loops; enumerate x < y < z once; credit all three corners.'],
      schema: { users: 'user_id INTEGER User', friendships: 'a INTEGER User, b INTEGER User' },
      solution: code`def solve(spark, users, friendships):
    e = (friendships.filter(F.col("a") != F.col("b"))
         .select(F.least("a", "b").alias("x"), F.greatest("a", "b").alias("y")).distinct())
    e1 = e.select(F.col("x").alias("u"), F.col("y").alias("v"))
    e2 = e.select(F.col("x").alias("v2"), F.col("y").alias("w"))
    e3 = e.select(F.col("x").alias("u3"), F.col("y").alias("w3"))
    t = (e1.join(e2, e1.v == e2.v2)
           .join(e3, (e3.u3 == e1.u) & (e3.w3 == e2.w))
           .select("u", "v", "w"))
    corners = t.select(F.col("u").alias("c")).union(t.select(F.col("v").alias("c"))).union(t.select(F.col("w").alias("c")))
    per = corners.groupBy("c").agg(F.count("*").alias("cnt"))
    out = users.join(per, users.user_id == per.c, "left")
    out = out.withColumn("triangles", F.coalesce(F.col("cnt"), F.lit(0)))
    return out.select("user_id", "triangles")
`,
      explanation: md('Fixing an order on the corners enumerates each triangle exactly once; canonicalising edges first removes direction and duplicates. At scale, joining the full edge list twice is the expensive part — real systems orient edges from low to high degree to bound it.'),
      tests: [
        { name: 'Example', tables: { users: [[1], [2], [3], [4], [5]], friendships: [[1, 2], [2, 3], [3, 1], [3, 4], [4, 1], [5, 5]] } },
        { name: 'Messy duplicates', hidden: true, tables: { users: [[1], [2], [3]], friendships: [[1, 2], [2, 1], [1, 2], [2, 3], [3, 2], [1, 3]] } },
        { name: 'Complete graph on four', hidden: true, tables: { users: [[1], [2], [3], [4]], friendships: [[1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]] } },
        { name: 'Square only', hidden: true, tables: { users: [[1], [2], [3], [4], [9]], friendships: [[1, 2], [2, 3], [3, 4], [4, 1]] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-pareto-cutoff',
      title: 'The Smallest Set of Customers Covering 80% of Revenue',
      topics: ['Window Functions', 'Statistics', 'Ranking & Top-N'],
      patterns: ['Smallest prefix reaching a share'],
      domains: ['E-commerce / Sales'],
      summary: 'Net refunds, drop non-positive spenders, and find the exact 80% cut-off per region.',
      description: md(
        'Net spend per (region, customer); customers with net spend ≤ 0 are excluded from the count and the total. Rank the rest by spend descending (ties: lower `customer_id` first) and return `region`, `customers`, `top_k` (smallest k whose top-k spend ≥ 80% of the total) and `pct_customers` (`100 · top_k / customers`, rounded to 1). Use exact integer comparison.',
      ),
      hints: ['Running sum in rank order; answer is the min rank with 5 · cum ≥ 4 · total.'],
      schema: { orders: 'customer_id INTEGER Customer, region VARCHAR Region, amount INTEGER Signed amount' },
      solution: code`def solve(spark, orders):
    c = orders.groupBy("region", "customer_id").agg(F.sum("amount").alias("spend")).filter(F.col("spend") > 0)
    order = Window.partitionBy("region").orderBy(F.col("spend").desc(), F.col("customer_id"))
    whole = Window.partitionBy("region")
    r = (c.withColumn("cum", F.sum("spend").over(order.rowsBetween(${CUM})))
          .withColumn("total", F.sum("spend").over(whole))
          .withColumn("n", F.count("*").over(whole))
          .withColumn("k", F.row_number().over(order)))
    hit = r.filter(F.col("cum") * 5 >= F.col("total") * 4)
    out = hit.groupBy("region").agg(F.max("n").alias("customers"), F.min("k").alias("top_k"))
    return out.withColumn("pct_customers", F.round(F.col("top_k") * 100.0 / F.col("customers"), 1))
`,
      explanation: md('"Smallest prefix meeting a threshold" = min rank among rows whose running total reaches it. Multiplying instead of comparing with `0.8 * total` keeps the boundary exact; netting refunds first stops a fully refunded whale from counting as a top customer.'),
      tests: [
        { name: 'Example', tables: { orders: [[1, 'EU', 500], [2, 'EU', 300], [3, 'EU', 100], [4, 'EU', 100], [5, 'US', 50], [6, 'US', 50]] } },
        { name: 'Exactly 80 percent', hidden: true, tables: { orders: [[1, 'X', 40], [2, 'X', 40], [3, 'X', 10], [4, 'X', 10]] } },
        { name: 'Refunds remove customers', hidden: true, tables: { orders: [[1, 'R', 1000], [1, 'R', -1000], [2, 'R', 30], [3, 'R', 70], [4, 'R', 5], [4, 'R', -10]] } },
        { name: 'Single customer', hidden: true, tables: { orders: [[8, 'S', 9]] } },
      ],
    }),

    pyspark({
      ...X,
      id: 'xs-leaderboard-movement',
      title: 'Leaderboard Movement Since the Previous Week',
      topics: ['Ranking & Top-N', 'Window Functions', 'Joins'],
      patterns: ['Dense rank per period + compare with previous period'],
      domains: ['Gaming'],
      summary: 'Rank the latest week and label each player +n / −n / = / new against the week before it.',
      description: md(
        'Points are summed per (week, player) and ranked per week with **dense** ranking (highest first). For the latest week only, return `player`, `rank` and `movement`: `"new"` if the player has no rank in the previous existing week (the greatest week below the latest — not necessarily latest − 1), `"="` if unchanged, `"+n"` if they climbed n places, `"-n"` if they dropped n.',
      ),
      hints: ['Find the latest and the previous existing week first (two scalars), then join the two weekly rankings.', 'Build the label with concat and a sign.'],
      schema: { scores: 'week INTEGER Week, player VARCHAR Player, points INTEGER Points' },
      solution: code`def solve(spark, scores):
    weekly = scores.groupBy("week", "player").agg(F.sum("points").alias("pts"))
    ranked = weekly.withColumn("rank", F.dense_rank().over(Window.partitionBy("week").orderBy(F.col("pts").desc())))
    weeks = sorted(r["week"] for r in weekly.select("week").distinct().collect())
    latest, prev = weeks[-1], (weeks[-2] if len(weeks) > 1 else None)
    cur = ranked.filter(F.col("week") == latest).select("player", "rank")
    before = ranked.filter(F.col("week") == (prev if prev is not None else -10 ** 9)).select(
        F.col("player").alias("p_player"), F.col("rank").alias("p_rank"))
    j = cur.join(before, cur.player == before.p_player, "left")
    diff = F.col("p_rank") - F.col("rank")
    j = j.withColumn("movement", F.when(F.col("p_rank").isNull(), F.lit("new"))
                     .when(diff == 0, F.lit("="))
                     .when(diff > 0, F.concat(F.lit("+"), diff.cast("string")))
                     .otherwise(diff.cast("string")))
    return j.select("player", "rank", "movement")
`,
      explanation: md('"Previous period" must be the previous *existing* period when data has gaps. Dense ranking makes ties share a place, so movement compares places, not positions in a sorted list.'),
      tests: [
        { name: 'Example', tables: { scores: [[1, 'ann', 10], [1, 'bob', 20], [1, 'cy', 5], [2, 'ann', 30], [2, 'bob', 15], [2, 'dee', 15], [2, 'cy', 1]] } },
        { name: 'Skipped week', hidden: true, tables: { scores: [[3, 'x', 1], [3, 'y', 2], [7, 'x', 9], [7, 'y', 2]] } },
        { name: 'Only one week', hidden: true, tables: { scores: [[5, 'solo', 3], [5, 'duo', 3]] } },
        { name: 'Points summed within a week', hidden: true, tables: { scores: [[1, 'a', 5], [1, 'b', 7], [2, 'a', 4], [2, 'a', 4], [2, 'b', 7]] } },
      ],
    }),
  ],
};
