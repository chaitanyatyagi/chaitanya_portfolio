// Data Science pack 09 — DataDrill Originals, Extreme tier. Written for this
// platform: merging streamed moments, always-valid sequential tests, exact
// Bayesian A/B, cluster-robust inference, survival curves with censoring,
// Markov-chain attribution, point-in-time feature joins without leakage,
// staleness-limited forward fill, diff-in-diff with a pre-trend check and
// percentiles from mismatched histograms. Each hides a trap.
import { datasci, frame, md, code, ex, hid } from './define.js';

const X = { difficulty: 'Extreme', original: true, roles: ['Data Scientist'] };

export default {
  problems: [
    datasci({
      ...X,
      id: 'xds-merge-moments',
      title: 'Merge Streamed Moments Without the Raw Data',
      topics: ['Descriptive Statistics', 'Probability'],
      patterns: ['Chan’s parallel update for means, M2 and co-moments'],
      domains: ['Data platforms'],
      summary: 'Combine per-shard (n, means, M2s, co-moment) summaries into global variance and correlation — stably.',
      description: md(
        'Each shard reports `[n, mean_x, mean_y, M2_x, M2_y, C_xy]` where M2 = Σ(x − x̄)² and C = Σ(x − x̄)(y − ȳ) over that shard. You never see the raw rows.',
        '',
        'Return `[n, mean_x, mean_y, var_x, var_y, corr]` for all shards combined (sample variances, ddof=1), rounded to 6. Empty shards (`n = 0`) must be ignored; if total n < 2 the variances and corr are `null`; if either variance is 0, corr is `null`.',
        '',
        'Means can be ~1e9 with tiny spreads — expanding to Σx² and Σx and subtracting loses every significant digit.',
      ),
      hints: ['Merging A and B: δ = mean_B − mean_A; mean = mean_A + δ·n_B/n; M2 = M2_A + M2_B + δ²·n_A·n_B/n; C = C_A + C_B + δx·δy·n_A·n_B/n.'],
      signature: 'merge_moments(shards: list[list[float]]) -> list',
      solution: code`def merge_moments(shards):
    n = mx = my = m2x = m2y = cxy = 0.0
    for nb, bx, by, bm2x, bm2y, bc in shards:
        if nb == 0:
            continue
        if n == 0:
            n, mx, my, m2x, m2y, cxy = nb, bx, by, bm2x, bm2y, bc
            continue
        tot = n + nb
        dx, dy = bx - mx, by - my
        f = n * nb / tot
        m2x += bm2x + dx * dx * f
        m2y += bm2y + dy * dy * f
        cxy += bc + dx * dy * f
        mx += dx * nb / tot
        my += dy * nb / tot
        n = tot
    r = lambda v: None if v is None else round(v, 6)
    if n < 2:
        return [int(n), r(mx) if n else None, r(my) if n else None, None, None, None]
    vx, vy = m2x / (n - 1), m2y / (n - 1)
    corr = None if vx == 0 or vy == 0 else cxy / (m2x * m2y) ** 0.5
    return [int(n), r(mx), r(my), r(vx), r(vy), r(corr)]
`,
      explanation: md('Chan et al.’s pairwise formulas combine summaries exactly in arbitrary order, so map-reduce jobs and streaming systems can compute variance and correlation shard by shard. The naive Σx² − n·x̄² formula cancels catastrophically when the mean dwarfs the spread.'),
      tests: [
        ex('Example', [[3, 2, 4, 2, 6.5, 3.5], [2, 4.5, 8.75, 0.5, 1.125, 0.75], [3, 7, 14.166667, 2, 12.166667, 4.5]]),
        hid('Empty and singleton shards', [[0, 0, 0, 0, 0, 0], [1, 10, 1, 0, 0, 0], [2, 13, 2.5, 2, 0.5, -1]]),
        hid('Huge offset', [[2, 1000000001.5, 5.5, 0.5, 0.5, 0.5], [2, 1000000003.5, 7.5, 0.5, 0.5, -0.5], [1, 1000000005, 11, 0, 0, 0]]),
        hid('Zero variance', [[1, 3, 3, 0, 0, 0], [1, 3, 3, 0, 0, 0]]),
        hid('Single row overall', [[0, 0, 0, 0, 0, 0], [1, 4, 2, 0, 0, 0]]),
      ],
    }),

    datasci({
      ...X,
      id: 'xds-msprt-always-valid',
      title: 'Always-Valid p-values (mSPRT) — Peek as Often as You Like',
      topics: ['A/B Testing & Experiments', 'Hypothesis Testing'],
      patterns: ['Mixture likelihood ratio, running minimum of 1/Λ'],
      domains: ['Experimentation'],
      summary: 'Sequential test on a stream of differences with a normal mixture prior; stop the first time p ≤ α.',
      description: md(
        '`x` is a stream of per-pair differences (treatment − control), i.i.d. N(θ, σ²) with known σ. Test H₀: θ = θ₀ using the normal-mixture SPRT with mixing variance τ². After n observations with mean x̄ₙ:',
        '',
        'Λₙ = √(σ² / (σ² + nτ²)) · exp( n²τ²(x̄ₙ − θ₀)² / (2σ²(σ² + nτ²)) ),  pₙ = min(pₙ₋₁, 1/Λₙ), p₀ = 1.',
        '',
        'Return `[stop_n, final_p]`: the first n with pₙ ≤ α (or `null`), and p after the whole stream (6 decimals). Compute in log space — Λ overflows a float for long streams with a real effect.',
      ),
      hints: ['log Λ = ½·log(σ²/(σ²+nτ²)) + n²τ²(x̄−θ₀)²/(2σ²(σ²+nτ²)); 1/Λ = exp(−log Λ), and clamp at 1.'],
      signature: 'msprt(x: list[float], sigma: float, tau: float, theta0: float, alpha: float) -> list',
      solution: code`import math

def msprt(x, sigma, tau, theta0, alpha):
    s2, t2 = sigma * sigma, tau * tau
    p, total, stop = 1.0, 0.0, None
    for n, v in enumerate(x, start=1):
        total += v
        d = total / n - theta0
        log_lam = 0.5 * math.log(s2 / (s2 + n * t2)) + n * n * t2 * d * d / (2 * s2 * (s2 + n * t2))
        p = min(p, math.exp(-log_lam) if log_lam > -700 else 1.0)
        if stop is None and p <= alpha:
            stop = n
    return [stop, round(p, 6)]
`,
      explanation: md('Classic p-values are valid at one pre-chosen sample size; peeking inflates false positives (see `ds-peeking-false-positives`). The mixture SPRT gives a p-value process that is valid at every n simultaneously, because 1/Λₙ is a test martingale — so the running minimum can be watched continuously.'),
      tests: [
        ex('Example', [0.9, 1.4, 0.2, 1.1, 0.8, 1.6, 0.4, 1.2, 1.0, 0.7, 1.3, 0.9], 1, 1, 0, 0.05),
        hid('Null stream never stops', [0.1, -0.2, 0.05, -0.1, 0.15, -0.05, 0, 0.1], 1, 0.5, 0, 0.05),
        hid('Overflow guard', Array.from({ length: 400 }, (_, i) => 2 + ((i * 7) % 5) / 10), 1, 1, 0, 0.01),
        hid('Shifted null', [5.1, 4.9, 5.2, 4.8, 5.0, 5.05], 0.5, 1, 5, 0.05),
      ],
    }),

    datasci({
      ...X,
      id: 'xds-exact-prob-b-beats-a',
      title: 'Exact P(B > A) for Beta Posteriors at Any Scale',
      topics: ['A/B Testing & Experiments', 'Probability'],
      patterns: ['Closed-form sum with log-Beta functions'],
      domains: ['Experimentation'],
      summary: 'Bayesian A/B: probability treatment beats control, exactly, without simulation or overflow.',
      description: md(
        'With uniform Beta(1, 1) priors, conversions give posteriors A ~ Beta(αA, βA), B ~ Beta(αB, βB). Compute',
        '',
        'P(pB > pA) = Σ_{i=0}^{αB−1} exp( lnB(αA+i, βA+βB) − ln(βB+i) − lnB(1+i, βB) − lnB(αA, βA) )',
        '',
        'For each case `[conv_a, n_a, conv_b, n_b]` return the probability rounded to 6. Sum in an order that stays accurate when αB is in the tens of thousands, and use the symmetry P(B > A) = 1 − P(A > B) to keep the loop over the *smaller* α.',
      ),
      hints: ['`math.lgamma`; lnB(a, b) = lgamma(a) + lgamma(b) − lgamma(a + b).', 'When αA < αB compute P(A > B) with the roles swapped and return 1 − it.'],
      signature: 'prob_b_beats_a(cases: list[list[int]]) -> list[float]',
      solution: code`import math

def _lbeta(a, b):
    return math.lgamma(a) + math.lgamma(b) - math.lgamma(a + b)

def _p_second_beats_first(a1, b1, a2, b2):
    # P(X2 > X1), X1 ~ Beta(a1, b1), X2 ~ Beta(a2, b2); loops over a2
    base = _lbeta(a1, b1)
    terms = [_lbeta(a1 + i, b1 + b2) - math.log(b2 + i) - _lbeta(1 + i, b2) - base for i in range(int(a2))]
    m = max(terms)
    return math.exp(m) * math.fsum(math.exp(t - m) for t in terms)

def prob_b_beats_a(cases):
    out = []
    for ca, na, cb, nb in cases:
        aA, bA, aB, bB = 1 + ca, 1 + na - ca, 1 + cb, 1 + nb - cb
        if aB <= aA:
            p = _p_second_beats_first(aA, bA, aB, bB)
        else:
            p = 1 - _p_second_beats_first(aB, bB, aA, bA)
        out.append(round(min(1.0, max(0.0, p)), 6))
    return out
`,
      explanation: md('Evan Miller’s closed form makes the Bayesian "chance to beat control" exact; working in log space with a log-sum-exp keeps each term finite, and looping over the smaller α makes it O(min(αA, αB)). Monte Carlo would need millions of draws for six correct digits.'),
      tests: [
        ex('Example', [[20, 100, 30, 100], [5, 50, 5, 50]]),
        hid('Large traffic', [[4000, 100000, 4150, 100000]]),
        hid('Control larger alpha', [[300, 1000, 10, 50]]),
        hid('Zero conversions', [[0, 30, 0, 10], [0, 1000, 3, 1000]]),
      ],
    }),

    datasci({
      ...X,
      id: 'xds-cluster-robust-se',
      title: 'Randomised by City, Analysed by User: Cluster-Robust SEs',
      topics: ['A/B Testing & Experiments', 'Regression Analysis'],
      patterns: ['OLS sandwich estimator with CR1 correction'],
      domains: ['Marketplaces'],
      summary: 'Treatment assigned per cluster: compare the naive OLS SE with the cluster-robust one.',
      description: md(
        'Observations are `[cluster, treated, y]`; treatment was assigned per cluster. Fit OLS y = β₀ + β₁·treated. Return `[beta1, se_naive, se_cluster, t_cluster]` rounded to 6:',
        '',
        '- `se_naive`: homoskedastic OLS SE with σ² = RSS/(N − 2).',
        '- `se_cluster`: CR1 sandwich — V = c·(XᵀX)⁻¹ (Σ_g X_gᵀu_g u_gᵀX_g) (XᵀX)⁻¹ with c = G/(G − 1) · (N − 1)/(N − K), K = 2, G clusters.',
        '',
        'If any cluster contains both treated and untreated rows, return `["invalid", cluster_id]` for the first such cluster (input order).',
      ),
      hints: ['Score per cluster: s_g = X_gᵀ u_g (a 2-vector); meat = Σ s_g s_gᵀ.'],
      signature: 'cluster_se(rows: list[list]) -> list',
      solution: code`import numpy as np

def cluster_se(rows):
    seen = {}
    for g, t, _ in rows:
        if seen.setdefault(g, t) != t:
            return ["invalid", g]
    gs = [r[0] for r in rows]
    X = np.column_stack([np.ones(len(rows)), [float(r[1]) for r in rows]])
    y = np.array([float(r[2]) for r in rows])
    N, K = X.shape
    inv = np.linalg.inv(X.T @ X)
    beta = inv @ X.T @ y
    u = y - X @ beta
    se_naive = np.sqrt(inv[1, 1] * (u @ u) / (N - K))
    meat = np.zeros((K, K))
    order = list(dict.fromkeys(gs))
    for g in order:
        idx = [i for i, v in enumerate(gs) if v == g]
        s = X[idx].T @ u[idx]
        meat += np.outer(s, s)
    G = len(order)
    c = G / (G - 1) * (N - 1) / (N - K)
    V = c * inv @ meat @ inv
    se_c = np.sqrt(V[1, 1])
    r = lambda v: round(float(v), 6)
    return [r(beta[1]), r(se_naive), r(se_c), r(beta[1] / se_c)]
`,
      explanation: md('Users in one city share weather, supply and marketing, so their outcomes are correlated; treating them as independent overstates the information by roughly the design effect 1 + (m − 1)ρ. The sandwich estimator sums residual scores per cluster, which is honest about having only G independent units.'),
      tests: [
        ex('Example', [['a', 1, 5.1], ['a', 1, 5.4], ['a', 1, 5.2], ['b', 0, 4.0], ['b', 0, 4.3], ['c', 1, 6.8], ['c', 1, 6.5], ['d', 0, 4.9], ['d', 0, 5.2], ['d', 0, 5.0]]),
        hid('Mixed cluster', [['x', 1, 1], ['y', 0, 2], ['x', 0, 3]]),
        hid('Highly correlated clusters', [['p', 1, 10], ['p', 1, 10.1], ['p', 1, 9.9], ['q', 1, 2], ['q', 1, 2.1], ['r', 0, 6], ['r', 0, 6.1], ['s', 0, 1], ['s', 0, 1.2]]),
        hid('Singleton clusters', [['1', 1, 3], ['2', 1, 4], ['3', 0, 1], ['4', 0, 2], ['5', 1, 5]]),
      ],
    }),

    frame({
      ...X,
      id: 'xds-kaplan-meier',
      title: 'Kaplan–Meier Retention with Censoring and Ties',
      topics: ['Probability', 'Product Analytics', 'GroupBy & Aggregation'],
      patterns: ['Product-limit estimator; censored at t are at risk at t'],
      domains: ['SaaS'],
      ordered: true,
      summary: 'Subscription survival curve where still-active users are censored, with ties handled correctly.',
      description: md(
        '`subs(user_id, start, end)` — `end` is null for users still subscribed on `as_of` (a one-row table). Duration = days from start to end (or to as_of when null). Churned users have an event at their duration; active users are censored there.',
        '',
        'Return a row for every distinct duration with columns `day, at_risk, churned, censored, survival` sorted by day, where survival is the KM estimate S(t) = Π (1 − dᵢ/nᵢ) after that day (6 decimals). At a tied time, censored users are still **at risk** (they left after the events). Rows with start after as_of, or end before start, are dropped.',
      ),
      hints: ['at_risk at t = number of users with duration ≥ t; S multiplies only at times with events.'],
      schema: {
        subs: 'user_id INTEGER User, start DATE Start, end DATE Churn date (nullable)',
        as_of: 'day DATE Observation date',
      },
      solution: `def solve(subs, as_of):
    cut = as_of.day.iloc[0]
    s = subs[(subs.start <= cut) & (subs.end.isna() | (subs.end >= subs.start))].copy()
    s["event"] = s.end.notna() & (s.end <= cut)
    s["dur"] = (s.end.where(s.event, cut) - s.start).dt.days
    rows, surv = [], 1.0
    for t in sorted(s.dur.unique()):
        at = int((s.dur >= t).sum())
        d = int(((s.dur == t) & s.event).sum())
        c = int(((s.dur == t) & ~s.event).sum())
        if d:
            surv *= 1 - d / at
        rows.append((int(t), at, d, c, round(surv, 6)))
    return pd.DataFrame(rows, columns=["day", "at_risk", "churned", "censored", "survival"])
`,
      explanation: md('Dropping active users biases retention down; treating them as retained forever biases it up. KM uses each user for exactly as long as they were observed. A churn date after as_of hasn’t happened yet from the analyst’s point of view, so it is censored at as_of.'),
      tests: [
        { name: 'Example', tables: {
          subs: [[1, '2024-01-01', '2024-01-11'], [2, '2024-01-01', null], [3, '2024-01-05', '2024-01-15'], [4, '2024-01-10', '2024-02-09'], [5, '2024-01-20', null], [6, '2024-01-01', '2024-01-31']],
          as_of: [['2024-02-09']],
        } },
        { name: 'Censored tie at an event time', hidden: true, tables: {
          subs: [[1, '2024-01-01', '2024-01-06'], [2, '2024-03-01', null], [3, '2024-01-01', '2024-01-11']],
          as_of: [['2024-03-06']],
        } },
        { name: 'Future churn is censored', hidden: true, tables: {
          subs: [[1, '2024-01-01', '2024-05-01'], [2, '2024-01-01', '2024-01-03']],
          as_of: [['2024-01-10']],
        } },
        { name: 'Bad rows dropped', hidden: true, tables: {
          subs: [[1, '2024-02-01', '2024-01-01'], [2, '2025-01-01', null], [3, '2024-01-01', '2024-01-02']],
          as_of: [['2024-06-01']],
        } },
      ],
    }),

    datasci({
      ...X,
      id: 'xds-markov-attribution',
      title: 'Multi-Touch Attribution with Markov Removal Effects',
      topics: ['Product Analytics', 'Probability', 'Linear Algebra'],
      patterns: ['Absorbing Markov chain; remove a state, re-solve'],
      domains: ['Marketing'],
      summary: 'Credit conversions to channels by how much the conversion probability drops when each channel disappears.',
      description: md(
        'Each journey is `[path, conversions, non_conversions]`, path like `"search > email > search"`. Build a first-order chain with states `start`, each channel, `conv` and `null`: every journey contributes transitions start → c₁ → … → c_k → conv (×conversions) and → null (×non_conversions). Transition probabilities are row-normalised counts.',
        '',
        'P(conv) is the absorption probability into `conv` from `start`. The removal effect of channel c is 1 − P_without_c(conv)/P(conv), where removing c redirects every transition **into** c to `null`. Attribute total conversions proportionally to removal effects. Return `{channel: credit}` (4 decimals) with channels sorted alphabetically.',
        '',
        'Self-loops (`a > a`) are real transitions; solve absorption with linear algebra, not by walking paths (loops would never terminate).',
      ),
      hints: ['With transient matrix Q and transient→conv vector r, absorption = (I − Q)⁻¹ r.'],
      signature: 'markov_attribution(journeys: list[list]) -> dict',
      solution: code`import numpy as np
from collections import defaultdict

def _p_conv(counts, channels, removed=None):
    states = ["start"] + [c for c in channels if c != removed]
    idx = {s: i for i, s in enumerate(states)}
    Q = np.zeros((len(states), len(states)))
    r = np.zeros(len(states))
    for (a, b), w in counts.items():
        if a == removed:
            continue
        tot = sum(v for (x, _), v in counts.items() if x == a)
        p = w / tot
        if b == "conv":
            r[idx[a]] += p
        elif b == "null" or b == removed:
            pass
        else:
            Q[idx[a], idx[b]] += p
    return float(np.linalg.solve(np.eye(len(states)) - Q, r)[0])

def markov_attribution(journeys):
    counts = defaultdict(float)
    total_conv = 0
    channels = set()
    for path, conv, nconv in journeys:
        steps = [s.strip() for s in path.split(">") if s.strip()]
        channels.update(steps)
        seq = ["start"] + steps
        for a, b in zip(seq, seq[1:]):
            counts[(a, b)] += conv + nconv
        if conv:
            counts[(seq[-1], "conv")] += conv
        if nconv:
            counts[(seq[-1], "null")] += nconv
        total_conv += conv
    channels = sorted(channels)
    base = _p_conv(counts, channels)
    effects = {c: 1 - _p_conv(counts, channels, c) / base for c in channels}
    s = sum(effects.values())
    return {c: round(total_conv * effects[c] / s, 4) for c in channels}
`,
      explanation: md('Last-touch gives everything to the closer; Markov removal effects ask "how many conversions would we lose without this channel?", crediting assists. Normalising removal effects makes credits sum to observed conversions. The absorbing-chain solve handles loops that a path walk would get stuck in.'),
      tests: [
        ex('Example', [['search > email', 3, 2], ['social > search', 2, 3], ['email', 1, 4], ['social', 0, 5]]),
        hid('Self loops', [['a > a > b', 4, 1], ['b', 1, 3], ['a', 0, 2]]),
        hid('Single channel', [['tv', 7, 3]]),
        hid('Whitespace and long path', [['ads>  seo >ads > email', 2, 0], ['seo', 1, 1], ['email > ads', 0, 2]]),
      ],
    }),

    frame({
      ...X,
      id: 'xds-point-in-time-features',
      title: 'Point-in-Time Correct Feature Join (No Leakage)',
      topics: ['Merge & Join', 'Datetime', 'Reshaping (Pivot / Melt)'],
      patterns: ['Bitemporal as-of: valid time ≤ t and known time ≤ t'],
      domains: ['ML platforms'],
      ordered: true,
      summary: 'Build training rows using only feature values that were both valid and known at label time.',
      description: md(
        '`features(user_id, feature, value, valid_from, recorded_at)` is bitemporal: a late correction can be *recorded* after the fact with an earlier `valid_from`. Feature names are `spend_30d` and `tickets`. For each label `(user_id, label_time)` and each feature name, pick the value whose `valid_from ≤ label_time` **and** `recorded_at ≤ label_time`, preferring the latest `valid_from`, then the latest `recorded_at`.',
        '',
        'Return one row per label: `user_id, label_time (YYYY-MM-DD HH:MM:SS)`, then `spend_30d, tickets` (null when nothing qualifies — both columns are always present). Keep label order as given (labels may repeat).',
      ),
      hints: ['Cross-join labels with candidate rows per user, filter both timestamps, sort, and keep the last per (label, feature); then pivot.', 'Give each label a row number first so duplicates survive the pivot.'],
      schema: {
        labels: 'user_id INTEGER User, label_time TIMESTAMP Prediction time',
        features: 'user_id INTEGER User, feature VARCHAR Feature, value DOUBLE Value, valid_from TIMESTAMP Valid from, recorded_at TIMESTAMP Recorded at',
      },
      solution: `def solve(labels, features):
    names = ["spend_30d", "tickets"]
    l = labels.reset_index(drop=True).assign(row=lambda d: range(len(d)))
    m = l.merge(features, on="user_id", how="inner")
    m = m[(m.valid_from <= m.label_time) & (m.recorded_at <= m.label_time)]
    m = m.sort_values(["row", "feature", "valid_from", "recorded_at"]).drop_duplicates(["row", "feature"], keep="last")
    wide = m.pivot(index="row", columns="feature", values="value").reindex(index=l.row, columns=names)
    out = l[["user_id", "label_time"]].copy()
    out["label_time"] = out.label_time.dt.strftime("%Y-%m-%d %H:%M:%S")
    for n in names:
        out[n] = wide[n].values
    return out
`,
      explanation: md('Filtering only on valid time leaks corrections that were unknown at prediction time, so offline metrics beat production. Feature stores enforce both clocks; this is that logic in a dozen lines of pandas.'),
      tests: [
        { name: 'Example', tables: {
          labels: [[1, '2024-03-01 00:00:00'], [2, '2024-03-01 00:00:00'], [1, '2024-04-01 00:00:00']],
          features: [
            [1, 'spend_30d', 120, '2024-02-01 00:00:00', '2024-02-01 01:00:00'],
            [1, 'spend_30d', 150, '2024-02-01 00:00:00', '2024-03-15 00:00:00'],
            [1, 'tickets', 2, '2024-02-20 00:00:00', '2024-02-20 00:00:00'],
            [1, 'tickets', 5, '2024-03-10 00:00:00', '2024-03-10 00:00:00'],
            [2, 'spend_30d', 40, '2024-03-02 00:00:00', '2024-03-02 00:00:00'],
          ],
        } },
        { name: 'Duplicate labels', hidden: true, tables: {
          labels: [[3, '2024-01-05 00:00:00'], [3, '2024-01-05 00:00:00']],
          features: [[3, 'tickets', 1, '2024-01-01 00:00:00', '2024-01-01 00:00:00']],
        } },
        { name: 'Same valid_from, later record wins', hidden: true, tables: {
          labels: [[4, '2024-06-01 12:00:00']],
          features: [[4, 'spend_30d', 1, '2024-05-01 00:00:00', '2024-05-01 00:00:00'], [4, 'spend_30d', 2, '2024-05-01 00:00:00', '2024-05-20 00:00:00'], [4, 'spend_30d', 3, '2024-05-25 00:00:00', '2024-06-02 00:00:00']],
        } },
        { name: 'User without features', hidden: true, tables: {
          labels: [[9, '2024-01-01 00:00:00'], [5, '2024-01-01 00:00:00']],
          features: [[5, 'spend_30d', 7, '2023-12-31 00:00:00', '2023-12-31 00:00:00'], [5, 'tickets', 8, '2024-01-01 00:00:00', '2024-01-01 00:00:01']],
        } },
      ],
    }),

    frame({
      ...X,
      id: 'xds-ffill-staleness',
      title: 'Minute Grid with Forward Fill — but Never Stale Data',
      topics: ['Time Series', 'Missing Data', 'Window & Rolling'],
      patterns: ['Resample per group; staleness by time, not by row count'],
      domains: ['IoT'],
      ordered: true,
      summary: 'Regularise irregular sensor readings to minutes, carrying values forward at most 3 minutes.',
      description: md(
        'For each sensor build a 1-minute grid from the floor-minute of its first reading to the floor-minute of its last. A minute’s value is the **last reading at or before the end of that minute** (several readings in one minute → the latest); carry it forward while it is at most 3 minutes old (age = grid minute − floor-minute of the reading used), otherwise null.',
        '',
        'Return `sensor, minute (HH:MM), value, age` sorted by sensor then minute (age null when value is null). Readings with a null value are ignored entirely. `ffill(limit=3)` counts rows, not minutes, and does not reset when a new reading arrives — don’t trust it blindly.',
      ),
      hints: ['Per sensor: `floor("min")`, keep the last reading per minute, reindex to the full grid, and forward-fill *both* value and the source minute; then null out where age > 3.'],
      schema: { readings: 'sensor VARCHAR Sensor, ts TIMESTAMP Reading time, value DOUBLE Value (nullable)' },
      solution: `def solve(readings):
    r = readings.dropna(subset=["value"]).assign(minute=lambda d: d.ts.dt.floor("min"))
    r = r.sort_values(["sensor", "ts"]).drop_duplicates(["sensor", "minute"], keep="last")
    parts = []
    for sensor, g in r.groupby("sensor"):
        g = g.set_index("minute")
        grid = pd.date_range(g.index.min(), g.index.max(), freq="min")
        src = pd.Series(g.index, index=g.index).reindex(grid).ffill()
        val = g["value"].reindex(grid).ffill()
        age = ((grid - pd.DatetimeIndex(src)).total_seconds() // 60).astype(int)
        ok = age <= 3
        parts.append(pd.DataFrame({"sensor": sensor, "minute": grid.strftime("%H:%M"),
                                   "value": val.where(ok).values, "age": pd.array(np.where(ok, age, None), dtype="Int64")}))
    return pd.concat(parts, ignore_index=True)
`,
      explanation: md('Downstream models treat a forward-filled reading as current. Tracking the age explicitly — per series, in time units — is the only way to bound staleness; row-count limits silently change meaning when the grid or sampling rate changes.'),
      tests: [
        { name: 'Example', tables: { readings: [['t1', '2024-01-01 10:00:20', 20.5], ['t1', '2024-01-01 10:00:50', 20.7], ['t1', '2024-01-01 10:06:05', 21.0], ['t2', '2024-01-01 10:01:00', 5], ['t2', '2024-01-01 10:02:30', null], ['t2', '2024-01-01 10:03:10', 6]] } },
        { name: 'Exactly three minutes', hidden: true, tables: { readings: [['s', '2024-01-01 00:00:59', 1], ['s', '2024-01-01 00:04:00', 2]] } },
        { name: 'Single reading', hidden: true, tables: { readings: [['z', '2024-01-01 23:59:59', 9]] } },
        { name: 'Null-only sensor ignored', hidden: true, tables: { readings: [['n', '2024-01-01 00:00:00', null], ['m', '2024-01-01 00:00:00', 3], ['m', '2024-01-01 00:05:00', 4]] } },
      ],
    }),

    frame({
      ...X,
      id: 'xds-diff-in-diff',
      title: 'Difference-in-Differences with a Pre-Trend Check',
      topics: ['A/B Testing & Experiments', 'Regression Analysis', 'GroupBy & Aggregation'],
      patterns: ['Unit-period means → group means → DiD; pre-period trend slope'],
      domains: ['Policy / pricing'],
      summary: 'Estimate a launch effect from an unbalanced panel and flag non-parallel pre-trends.',
      description: md(
        '`panel(unit, period, treated, launch_period, y)`: `treated` is fixed per unit; `launch_period` is the same on every row. Post = period ≥ launch_period. Steps:',
        '',
        '1. Average y within (unit, period) — units may have several rows per period.',
        '2. For each group × post, average those unit-period means across units (each unit-period counts once).',
        '3. did = (T_post − T_pre) − (C_post − C_pre).',
        '4. Pre-trend: for each pre period compute gap = mean treated − mean control (unit-period means); `pre_slope` = slope of gap on period by least squares (null with fewer than 2 pre periods having both groups).',
        '5. `verdict`: `"parallel"` if pre_slope is null or |pre_slope| ≤ 0.1·|did|, else `"violated"`.',
        '',
        'Return one row `did, pre_slope, verdict` (numbers rounded to 4).',
      ),
      hints: ['Averaging raw rows lets a unit with many rows dominate — collapse to unit-period first.', '`np.polyfit(periods, gaps, 1)[0]`.'],
      schema: { panel: 'unit VARCHAR Unit, period INTEGER Period, treated INTEGER 1 = treated unit, launch_period INTEGER Launch period, y DOUBLE Outcome' },
      solution: `def solve(panel):
    launch = panel.launch_period.iloc[0]
    up = panel.groupby(["unit", "period", "treated"], as_index=False)["y"].mean()
    up["post"] = up.period >= launch
    cell = up.groupby(["treated", "post"])["y"].mean()
    did = (cell[(1, True)] - cell[(1, False)]) - (cell[(0, True)] - cell[(0, False)])
    pre = up[~up.post].groupby(["period", "treated"])["y"].mean().unstack().dropna()
    slope = None
    if len(pre) >= 2:
        slope = float(np.polyfit(pre.index.values.astype(float), (pre[1] - pre[0]).values, 1)[0])
    verdict = "parallel" if slope is None or abs(slope) <= 0.1 * abs(did) else "violated"
    return pd.DataFrame([{"did": round(float(did), 4), "pre_slope": None if slope is None else round(slope, 4), "verdict": verdict}])
`,
      explanation: md('DiD removes fixed group differences and common shocks, but only if the groups were trending together before launch. A widening pre-period gap means the "effect" may be a pre-existing trend; always plot and test it.'),
      tests: [
        { name: 'Example', tables: { panel: [
          ['a', 1, 1, 3, 10], ['a', 2, 1, 3, 11], ['a', 3, 1, 3, 15], ['a', 4, 1, 3, 16],
          ['b', 1, 1, 3, 12], ['b', 2, 1, 3, 13], ['b', 3, 1, 3, 17], ['b', 3, 1, 3, 19], ['b', 4, 1, 3, 18],
          ['c', 1, 0, 3, 8], ['c', 2, 0, 3, 9], ['c', 3, 0, 3, 10], ['c', 4, 0, 3, 11],
        ] } },
        { name: 'Diverging pre-trend', hidden: true, tables: { panel: [
          ['t', 1, 1, 4, 1], ['t', 2, 1, 4, 3], ['t', 3, 1, 4, 5], ['t', 4, 1, 4, 8],
          ['c', 1, 0, 4, 1], ['c', 2, 0, 4, 1], ['c', 3, 0, 4, 1], ['c', 4, 0, 4, 2],
        ] } },
        { name: 'Single pre period', hidden: true, tables: { panel: [['t', 1, 1, 2, 5], ['t', 2, 1, 2, 9], ['c', 1, 0, 2, 4], ['c', 2, 0, 2, 5]] } },
        { name: 'Many rows for one unit', hidden: true, tables: { panel: [
          ['t', 1, 1, 2, 10], ['t', 1, 1, 2, 10], ['t', 1, 1, 2, 10], ['t', 2, 1, 2, 20],
          ['u', 1, 1, 2, 0], ['u', 2, 1, 2, 0],
          ['c', 1, 0, 2, 5], ['c', 2, 0, 2, 5],
        ] } },
      ],
    }),

    datasci({
      ...X,
      id: 'xds-merged-histogram-quantiles',
      title: 'Fleet-Wide p50/p95/p99 from Mismatched Histograms',
      topics: ['Descriptive Statistics', 'NumPy Arrays & Broadcasting'],
      patterns: ['Re-bin onto the union of edges assuming uniform density, then interpolate the CDF'],
      domains: ['Observability'],
      summary: 'Servers report latency histograms with different bucket edges; estimate global percentiles.',
      description: md(
        'Each server reports `{"edges": [e0, e1, …, ek], "counts": [c1, …, ck]}` (bucket i covers [e_{i−1}, e_i)). Edges differ between servers. Assume counts are spread uniformly inside each bucket.',
        '',
        '1. Build the sorted union of all edges.',
        '2. Split every server’s bucket counts onto the union buckets proportionally to overlap length.',
        '3. Sum across servers, then for each q in `qs` find the value where the cumulative count reaches q·total, interpolating linearly inside the bucket.',
        '',
        'Return the percentiles rounded to 3. If total is 0 return nulls. Zero-width buckets in the input never occur.',
      ),
      hints: ['Overlap of [a, b) with [u, v) is max(0, min(b, v) − max(a, u)).', 'Use `np.searchsorted` on the cumulative counts to find the bucket.'],
      signature: 'fleet_quantiles(servers: list[dict], qs: list[float]) -> list',
      solution: code`import numpy as np

def fleet_quantiles(servers, qs):
    edges = np.array(sorted({e for s in servers for e in s["edges"]}), float)
    counts = np.zeros(len(edges) - 1)
    for s in servers:
        e, c = s["edges"], s["counts"]
        for i, n in enumerate(c):
            a, b = e[i], e[i + 1]
            overlap = np.clip(np.minimum(b, edges[1:]) - np.maximum(a, edges[:-1]), 0, None)
            counts += n * overlap / (b - a)
    total = counts.sum()
    if total == 0:
        return [None] * len(qs)
    cum = np.concatenate([[0.0], np.cumsum(counts)])
    out = []
    for q in qs:
        target = q * total
        j = int(np.searchsorted(cum, target, side="left"))
        j = min(max(j, 1), len(cum) - 1)
        lo, hi = cum[j - 1], cum[j]
        frac = 0.0 if hi == lo else (target - lo) / (hi - lo)
        out.append(round(float(edges[j - 1] + frac * (edges[j] - edges[j - 1])), 3))
    return out
`,
      explanation: md('Averaging per-server p99s is wrong: percentiles don’t compose. Merging the distributions does — and when bucket layouts disagree, re-binning onto the union of edges under a uniform-within-bucket assumption is the standard approximation (what Prometheus’ histogram_quantile does within one layout).'),
      tests: [
        ex('Example', [{ edges: [0, 10, 20, 50], counts: [50, 30, 20] }, { edges: [0, 25, 100], counts: [80, 20] }], [0.5, 0.95, 0.99]),
        hid('Single server', [{ edges: [0, 1, 2, 4, 8], counts: [10, 20, 30, 40] }], [0.25, 0.5, 0.9]),
        hid('Disjoint ranges', [{ edges: [0, 5], counts: [10] }, { edges: [100, 200], counts: [10] }], [0.5, 0.75]),
        hid('All zero', [{ edges: [0, 1], counts: [0] }], [0.5]),
      ],
    }),
  ],
};
