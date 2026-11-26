// Data Science pack 04 — descriptive statistics, hypothesis testing and
// confidence intervals: robust summaries, outliers, t / χ² / Mann-Whitney
// tests, permutation tests, bootstrap CIs, multiple-testing corrections and
// power. Function problems take plain lists; frame problems take DataFrames.
import { datasci, frame, md, code, ex, hid } from './define.js';

const DESC = ['Descriptive Statistics'];
const HT = ['Hypothesis Testing'];
const CI = ['Confidence Intervals & Bootstrap'];

export default {
  problems: [
    frame({
      id: 'ds-robust-summary',
      title: 'Robust Summary per Group (Median, IQR, MAD)',
      difficulty: 'Easy',
      topics: [...DESC, 'GroupBy & Aggregation'],
      patterns: ['Named aggregation with custom functions'],
      domains: ['E-commerce'],
      summary: 'Mean, median, IQR and MAD of order value per region — robust stats beside the mean.',
      description: md('Return `region, n, mean, median, iqr, mad` for `orders.value` per region, sorted by region, every statistic rounded to 2. IQR = Q3 − Q1 with pandas’ default linear quantiles; MAD = median of |x − median|.'),
      hints: ['`groupby().agg(n=("value","size"), …, iqr=("value", lambda s: s.quantile(.75) - s.quantile(.25)))`.'],
      schema: { orders: 'id INTEGER Order, region VARCHAR Region, value DOUBLE Order value' },
      ordered: true,
      solution: `def solve(orders):
    g = orders.groupby("region")["value"]
    out = g.agg(
        n="size",
        mean="mean",
        median="median",
        iqr=lambda s: s.quantile(0.75) - s.quantile(0.25),
        mad=lambda s: (s - s.median()).abs().median(),
    ).reset_index()
    return out.round(2)
`,
      explanation: md('One whale order drags the mean but barely moves the median, IQR or MAD — report robust statistics when distributions are skewed (revenue, latency, session length).'),
      tests: [
        { name: 'Example', tables: { orders: [[1, 'EU', 20], [2, 'EU', 25], [3, 'EU', 30], [4, 'EU', 900], [5, 'US', 10], [6, 'US', 12], [7, 'US', 14]] } },
        { name: 'Single order region', hidden: true, tables: { orders: [[1, 'A', 5], [2, 'B', 1], [3, 'B', 3]] } },
        { name: 'Constant values', hidden: true, tables: { orders: [[1, 'Z', 7], [2, 'Z', 7], [3, 'Z', 7], [4, 'Z', 7]] } },
      ],
    }),

    frame({
      id: 'ds-flag-outliers',
      title: 'Flag Outliers Two Ways (Tukey Fences and Robust z)',
      difficulty: 'Medium',
      topics: [...DESC, 'Data Cleaning', 'Window & Rolling'],
      patterns: ['groupby().transform for per-group thresholds'],
      domains: ['Observability'],
      summary: 'Per-service latency outliers by 1.5·IQR fences and by modified z-score > 3.5.',
      description: md('For each row of `latency` add `tukey` (outside [Q1 − 1.5·IQR, Q3 + 1.5·IQR] of its service) and `robust_z` (|0.6745·(x − median)/MAD| > 3.5, false when MAD is 0). Return `id, service, ms, tukey, robust_z` sorted by id.'),
      hints: ['`transform("median")` and `transform(lambda s: s.quantile(.25))` keep the original row shape.'],
      schema: { latency: 'id INTEGER Request, service VARCHAR Service, ms DOUBLE Latency' },
      ordered: true,
      solution: `def solve(latency):
    g = latency.groupby("service")["ms"]
    q1, q3 = g.transform(lambda s: s.quantile(0.25)), g.transform(lambda s: s.quantile(0.75))
    iqr = q3 - q1
    med = g.transform("median")
    mad = (latency["ms"] - med).abs().groupby(latency["service"]).transform("median")
    out = latency.copy()
    out["tukey"] = (out["ms"] < q1 - 1.5 * iqr) | (out["ms"] > q3 + 1.5 * iqr)
    z = (0.6745 * (out["ms"] - med) / mad.where(mad != 0)).abs()
    out["robust_z"] = z.gt(3.5).fillna(False).astype(bool)
    return out.sort_values("id")[["id", "service", "ms", "tukey", "robust_z"]]
`,
      explanation: md('Mean ± 3σ fails because the outlier inflates σ itself; quantile fences and the MAD-based z-score are robust. `transform` broadcasts each group’s threshold back to its rows.'),
      tests: [
        { name: 'Example', tables: { latency: [[1, 'api', 100], [2, 'api', 104], [3, 'api', 98], [4, 'api', 101], [5, 'api', 450], [6, 'db', 10], [7, 'db', 11], [8, 'db', 9], [9, 'db', 30]] } },
        { name: 'Zero MAD', hidden: true, tables: { latency: [[1, 's', 5], [2, 's', 5], [3, 's', 5], [4, 's', 9]] } },
        { name: 'No outliers', hidden: true, tables: { latency: [[1, 'q', 1], [2, 'q', 2], [3, 'q', 3], [4, 'q', 4]] } },
      ],
    }),

    datasci({
      id: 'ds-welch-t-test',
      title: 'Welch’s t-Test by Hand (Checked Against SciPy)',
      difficulty: 'Medium',
      topics: [...HT],
      patterns: ['Welch–Satterthwaite degrees of freedom'],
      domains: ['Experimentation'],
      summary: 'Compute t, df and the two-sided p-value for unequal variances.',
      description: md('For samples `a` and `b` return `[t, df, p]` rounded to 4: Welch’s t statistic (mean(a) − mean(b)) / √(sₐ²/nₐ + s_b²/n_b) with ddof=1, Welch–Satterthwaite df, and the two-sided p-value from the t distribution.'),
      hints: ['`scipy.stats.t.sf(abs(t), df) * 2`; compare with `ttest_ind(a, b, equal_var=False)`.'],
      signature: 'welch(a: list[float], b: list[float]) -> list[float]',
      solution: code`import numpy as np
from scipy.stats import t as tdist

def welch(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    va, vb = a.var(ddof=1) / len(a), b.var(ddof=1) / len(b)
    t = (a.mean() - b.mean()) / np.sqrt(va + vb)
    df = (va + vb) ** 2 / (va ** 2 / (len(a) - 1) + vb ** 2 / (len(b) - 1))
    p = 2 * tdist.sf(abs(t), df)
    return [round(float(t), 4), round(float(df), 4), round(float(p), 4)]
`,
      explanation: md('Student’s t assumes equal variances; Welch doesn’t and loses almost nothing when they are equal — the safe default. The df formula weights each group by its variance share.'),
      tests: [
        ex('Example', [12.1, 11.8, 12.6, 12.0, 12.4], [11.2, 11.9, 10.8, 11.5, 11.1, 11.4]),
        hid('Unequal spread', [1, 2, 3, 4, 50], [2, 2.1, 1.9, 2, 2.2]),
        hid('Identical means', [1, 2, 3], [3, 2, 1]),
      ],
    }),

    datasci({
      id: 'ds-paired-vs-unpaired',
      title: 'Paired or Unpaired? Same Data, Different Verdicts',
      difficulty: 'Medium',
      topics: [...HT],
      patterns: ['Paired t-test vs independent t-test'],
      domains: ['Experimentation'],
      summary: 'Before/after measurements on the same users: show why pairing matters.',
      description: md('`before[i]` and `after[i]` belong to the same user. Return `[p_paired, p_independent]` (two-sided, 4 decimals) from `scipy.stats.ttest_rel` and `ttest_ind(equal_var=False)`.'),
      hints: ['Pairing removes between-user variance; the paired test is a one-sample test on the differences.'],
      signature: 'paired_vs_unpaired(before: list[float], after: list[float]) -> list[float]',
      solution: code`from scipy.stats import ttest_rel, ttest_ind

def paired_vs_unpaired(before, after):
    return [round(float(ttest_rel(after, before).pvalue), 4), round(float(ttest_ind(after, before, equal_var=False).pvalue), 4)]
`,
      explanation: md('Users differ a lot from each other but each improves a little: the independent test drowns the effect in between-user noise, the paired test sees it clearly. Choosing the wrong test is a classic interview trap.'),
      tests: [
        ex('Example', [50, 80, 120, 65, 95, 140], [52, 83, 121, 68, 97, 143]),
        hid('No consistent change', [10, 20, 30, 40], [12, 18, 31, 39]),
        hid('Large consistent drop', [5, 6, 7, 8, 9], [3, 4, 5.5, 6, 7.2]),
      ],
    }),

    frame({
      id: 'ds-chi-square-independence',
      title: 'Does Plan Type Depend on Signup Channel? (χ² Test)',
      difficulty: 'Medium',
      topics: [...HT, 'Reshaping (Pivot / Melt)'],
      patterns: ['crosstab → chi2_contingency'],
      domains: ['SaaS'],
      summary: 'Build the contingency table from raw rows, then test independence.',
      description: md('From `users(channel, plan)` build the channel × plan contingency table and run `scipy.stats.chi2_contingency` (default Yates correction only applies to 2×2). Return one row: `chi2, dof, p_value, min_expected` (rounded to 4) where `min_expected` is the smallest expected cell count (flag for the validity rule of thumb ≥ 5).'),
      hints: ['`pd.crosstab(users.channel, users.plan)`.'],
      schema: { users: 'id INTEGER User, channel VARCHAR Signup channel, plan VARCHAR Plan' },
      solution: `from scipy.stats import chi2_contingency


def solve(users):
    table = pd.crosstab(users["channel"], users["plan"])
    chi2, p, dof, expected = chi2_contingency(table)
    return pd.DataFrame([{"chi2": round(float(chi2), 4), "dof": int(dof), "p_value": round(float(p), 4), "min_expected": round(float(expected.min()), 4)}])
`,
      explanation: md('The χ² test compares observed counts with those expected if the variables were independent (row total × column total / n). Small expected counts make it unreliable — check them, and use Fisher’s exact test for sparse 2×2 tables.'),
      tests: [
        { name: 'Example', tables: { users: [[1, 'ads', 'pro'], [2, 'ads', 'pro'], [3, 'ads', 'free'], [4, 'ads', 'pro'], [5, 'seo', 'free'], [6, 'seo', 'free'], [7, 'seo', 'free'], [8, 'seo', 'pro'], [9, 'ref', 'free'], [10, 'ref', 'pro'], [11, 'ref', 'free'], [12, 'ref', 'free']] } },
        { name: '2x2 uses Yates', hidden: true, tables: { users: [[1, 'a', 'x'], [2, 'a', 'x'], [3, 'a', 'x'], [4, 'a', 'y'], [5, 'b', 'y'], [6, 'b', 'y'], [7, 'b', 'y'], [8, 'b', 'x'], [9, 'a', 'x'], [10, 'b', 'y']] } },
        { name: 'Perfect independence', hidden: true, tables: { users: [[1, 'a', 'x'], [2, 'a', 'y'], [3, 'b', 'x'], [4, 'b', 'y'], [5, 'c', 'x'], [6, 'c', 'y']] } },
      ],
    }),

    datasci({
      id: 'ds-permutation-test',
      title: 'Permutation Test for a Difference in Means',
      difficulty: 'Medium',
      topics: [...HT, 'Simulation (Monte Carlo)'],
      patterns: ['Shuffle labels under H₀'],
      domains: ['Experimentation'],
      summary: 'Assumption-free p-value by reshuffling group labels with a seeded generator.',
      description: md('Return `[observed_diff, p_value]` (4 decimals) for mean(a) − mean(b). Pool the values; for each of `n_perm` iterations call `rng.permutation(pooled)` (with `rng = np.random.default_rng(seed)`) and split the first len(a) as group a. Two-sided p = (count(|diff_perm| ≥ |observed|) + 1) / (n_perm + 1).'),
      hints: ['The +1 in numerator and denominator counts the observed labelling itself and keeps p > 0.'],
      signature: 'perm_test(a: list[float], b: list[float], n_perm: int, seed: int) -> list[float]',
      solution: code`import numpy as np

def perm_test(a, b, n_perm, seed):
    a, b = np.asarray(a, float), np.asarray(b, float)
    obs = a.mean() - b.mean()
    pooled = np.concatenate([a, b])
    rng = np.random.default_rng(seed)
    hits = 0
    for _ in range(n_perm):
        s = rng.permutation(pooled)
        if abs(s[:len(a)].mean() - s[len(a):].mean()) >= abs(obs) - 1e-12:
            hits += 1
    return [round(float(obs), 4), round((hits + 1) / (n_perm + 1), 4)]
`,
      explanation: md('If the treatment did nothing, labels are exchangeable; the share of shuffles at least as extreme as reality is the p-value. Works for medians, ratios or any statistic where no formula exists.'),
      tests: [
        ex('Example', [12, 15, 14, 16, 18], [10, 11, 13, 12, 9], 2000, 0),
        hid('No difference', [1, 2, 3, 4], [4, 3, 2, 1], 1000, 1),
        hid('Unequal sizes', [5.5, 6.1, 7.2], [4.0, 4.4, 5.0, 4.8, 3.9, 5.1], 3000, 7),
      ],
    }),

    datasci({
      id: 'ds-bootstrap-median-ci',
      title: 'Bootstrap a Confidence Interval for the Median',
      difficulty: 'Medium',
      topics: [...CI, 'Simulation (Monte Carlo)'],
      patterns: ['Percentile bootstrap'],
      domains: ['Product analytics'],
      summary: 'Resample with replacement to get a 95% CI where no closed form exists.',
      description: md('Using `rng = np.random.default_rng(seed)` draw `rng.choice(x, size=(B, len(x)), replace=True)`, take each row’s median, and return `[median, low, high]` (4 decimals) where low/high are the 2.5th and 97.5th percentiles (`np.percentile`, linear) of the bootstrap medians.'),
      hints: ['Vectorise: one `(B, n)` draw, then `np.median(..., axis=1)`.'],
      signature: 'bootstrap_median(x: list[float], B: int, seed: int) -> list[float]',
      solution: code`import numpy as np

def bootstrap_median(x, B, seed):
    x = np.asarray(x, float)
    meds = np.median(np.random.default_rng(seed).choice(x, size=(B, len(x)), replace=True), axis=1)
    lo, hi = np.percentile(meds, [2.5, 97.5])
    return [round(float(np.median(x)), 4), round(float(lo), 4), round(float(hi), 4)]
`,
      explanation: md('The bootstrap treats the sample as the population and measures how much the statistic wobbles across resamples. Percentile intervals are simple; BCa corrects bias and skew when it matters.'),
      tests: [
        ex('Example', [3.1, 4.7, 2.2, 8.9, 5.0, 4.1, 6.3, 3.8, 12.5, 4.4], 4000, 0),
        hid('Small sample', [1, 2, 3, 4, 5], 3000, 2),
        hid('Heavy tail', [1, 1, 1, 2, 2, 3, 50, 80, 2, 1, 1, 2], 5000, 9),
      ],
    }),

    datasci({
      id: 'ds-proportion-ci-compare',
      title: 'Wald vs Wilson Intervals for a Conversion Rate',
      difficulty: 'Medium',
      topics: [...CI],
      patterns: ['Score interval'],
      domains: ['Experimentation'],
      summary: 'Why the Wald interval misbehaves near 0 and 1 — compute both.',
      description: md('For each `[successes, n]` return `[wald_low, wald_high, wilson_low, wilson_high]` at 95% (z = 1.959964), rounded to 4. Do not clip the Wald interval — showing it escape [0, 1] is the point.'),
      hints: ['Wilson: centre (p̂ + z²/2n)/(1 + z²/n), half-width z/(1 + z²/n)·√(p̂(1−p̂)/n + z²/4n²).'],
      signature: 'intervals(cases: list[list[int]]) -> list[list[float]]',
      solution: code`import math

def intervals(cases):
    z = 1.959964
    out = []
    for k, n in cases:
        p = k / n
        h = z * math.sqrt(p * (1 - p) / n)
        d = 1 + z * z / n
        c = (p + z * z / (2 * n)) / d
        w = z / d * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
        out.append([round(p - h, 4), round(p + h, 4), round(c - w, 4), round(c + w, 4)])
    return out
`,
      explanation: md('Wald collapses to [0, 0] at zero successes and can exceed 1 near the top; Wilson inverts the score test and stays inside [0, 1] with much better coverage for small n or extreme rates.'),
      tests: [
        ex('Example', [[45, 100], [1, 20]]),
        hid('Zero and all', [[0, 15], [15, 15]]),
        hid('Large n', [[5210, 10000]]),
      ],
    }),

    datasci({
      id: 'ds-multiple-testing',
      title: 'Twenty Metrics, One Experiment: Correct the p-values',
      difficulty: 'Medium',
      topics: [...HT, 'A/B Testing & Experiments'],
      patterns: ['Bonferroni, Holm, Benjamini–Hochberg'],
      domains: ['Experimentation'],
      summary: 'Implement three corrections and return which hypotheses each rejects.',
      description: md('Given p-values and α return `{"bonferroni": [...], "holm": [...], "bh": [...]}` — the indices (ascending) rejected by each method. Implement them yourself (no statsmodels): Bonferroni p ≤ α/m; Holm step-down on sorted p with α/(m − i); BH step-up: largest k with p₍ₖ₎ ≤ k·α/m, reject the k smallest.'),
      hints: ['Holm stops at the first failure; BH keeps the largest passing rank even if earlier ranks failed.'],
      signature: 'corrections(pvals: list[float], alpha: float) -> dict',
      solution: code`def corrections(pvals, alpha):
    m = len(pvals)
    order = sorted(range(m), key=lambda i: pvals[i])
    bonf = [i for i in range(m) if pvals[i] <= alpha / m]
    holm = []
    for rank, i in enumerate(order):
        if pvals[i] <= alpha / (m - rank):
            holm.append(i)
        else:
            break
    k = 0
    for rank, i in enumerate(order, start=1):
        if pvals[i] <= rank * alpha / m:
            k = rank
    return {"bonferroni": bonf, "holm": sorted(holm), "bh": sorted(order[:k])}
`,
      explanation: md('Test 20 metrics at α = 0.05 and you expect one false win by chance. Bonferroni and Holm control the family-wise error (Holm is uniformly more powerful); BH controls the false discovery rate — the usual choice for metric dashboards.'),
      tests: [
        ex('Example', [0.001, 0.008, 0.039, 0.041, 0.042, 0.06, 0.074, 0.205], 0.05),
        hid('Nothing significant', [0.2, 0.5, 0.9], 0.05),
        hid('BH rescues a middle rank', [0.01, 0.04, 0.03, 0.02], 0.05),
      ],
    }),

    datasci({
      id: 'ds-sample-size-power',
      title: 'How Many Users per Arm? (Power for Two Proportions)',
      difficulty: 'Medium',
      topics: ['A/B Testing & Experiments', ...HT],
      patterns: ['Normal-approximation sample size'],
      domains: ['Experimentation'],
      summary: 'Sample size per group to detect a relative lift at α and power.',
      description: md('For `[baseline, relative_lift, alpha, power]` (two-sided) return the required users per arm, rounded up: n = (z₁₋α/₂·√(2p̄(1−p̄)) + z₁₋β·√(p₁(1−p₁)+p₂(1−p₂)))² / (p₂ − p₁)², p₂ = baseline·(1 + lift), p̄ = (p₁+p₂)/2.'),
      hints: ['`scipy.stats.norm.ppf`; `math.ceil`.'],
      signature: 'sample_size(cases: list[list[float]]) -> list[int]',
      solution: code`import math
from scipy.stats import norm

def sample_size(cases):
    out = []
    for p1, lift, alpha, power in cases:
        p2 = p1 * (1 + lift)
        pb = (p1 + p2) / 2
        za, zb = norm.ppf(1 - alpha / 2), norm.ppf(power)
        n = (za * math.sqrt(2 * pb * (1 - pb)) + zb * math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p2 - p1) ** 2
        out.append(math.ceil(n))
    return out
`,
      explanation: md('Required n scales with 1/effect²: halving the detectable lift quadruples the experiment. Low baselines need far more traffic for the same relative lift — the conversation every PM has with their data scientist.'),
      tests: [
        ex('Example', [[0.10, 0.10, 0.05, 0.8]]),
        hid('Smaller lift', [[0.10, 0.05, 0.05, 0.8], [0.02, 0.10, 0.05, 0.8]]),
        hid('Higher power', [[0.3, 0.05, 0.01, 0.9]]),
      ],
    }),

    datasci({
      id: 'ds-nonparametric-choice',
      title: 'Pick the Right Test for Skewed Latency',
      difficulty: 'Hard',
      topics: [...HT, ...DESC],
      patterns: ['Normality check → t-test or Mann–Whitney'],
      domains: ['Observability'],
      summary: 'Shapiro–Wilk on each group, then Welch or Mann–Whitney; report the chosen test and effect size.',
      description: md('Return `[test, p_value, effect]`: if both groups pass Shapiro–Wilk at 0.05 use `"welch"` (effect = Cohen’s d with pooled SD, ddof=1); otherwise `"mannwhitney"` (two-sided, effect = rank-biserial r = 2U/(nₐn_b) − 1 with U for `a`, positive when `a` tends to be larger). Round to 4.'),
      hints: ['`scipy.stats.shapiro`, `ttest_ind(..., equal_var=False)`, `mannwhitneyu(a, b, alternative="two-sided")`.'],
      signature: 'compare_groups(a: list[float], b: list[float]) -> list',
      solution: code`import numpy as np
from scipy.stats import shapiro, ttest_ind, mannwhitneyu

def compare_groups(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    if shapiro(a).pvalue > 0.05 and shapiro(b).pvalue > 0.05:
        p = ttest_ind(a, b, equal_var=False).pvalue
        sp = np.sqrt(((len(a) - 1) * a.var(ddof=1) + (len(b) - 1) * b.var(ddof=1)) / (len(a) + len(b) - 2))
        return ["welch", round(float(p), 4), round(float((a.mean() - b.mean()) / sp), 4)]
    r = mannwhitneyu(a, b, alternative="two-sided")
    return ["mannwhitney", round(float(r.pvalue), 4), round(float(2 * r.statistic / (len(a) * len(b)) - 1), 4)]
`,
      explanation: md('A p-value without an effect size says nothing about how much things changed. Rank tests trade a little power for robustness to skew and outliers — ideal for latency and revenue.'),
      tests: [
        ex('Example', [120, 135, 128, 900, 140, 131, 125, 1500], [110, 118, 115, 121, 119, 112, 117, 116]),
        hid('Normal-looking groups', [5.1, 4.9, 5.3, 5.0, 5.2, 4.8, 5.1], [5.6, 5.4, 5.8, 5.5, 5.7, 5.3, 5.6]),
        hid('Identical groups', [1, 2, 3, 4, 5, 6, 100], [1, 2, 3, 4, 5, 6, 100]),
      ],
    }),

    frame({
      id: 'ds-simpsons-paradox',
      title: 'Spot Simpson’s Paradox in a Conversion Report',
      difficulty: 'Hard',
      topics: [...DESC, 'GroupBy & Aggregation', 'Product Analytics'],
      patterns: ['Aggregate vs stratified comparison'],
      domains: ['E-commerce'],
      summary: 'Variant B wins overall but loses in every segment (or vice versa) — detect it.',
      description: md('`visits(segment, variant, converted)` has variants `A` and `B`. Return one row per segment plus a final `ALL` row with columns `segment, rate_a, rate_b, winner` (rates rounded to 4; winner `A`, `B` or `tie`). Segments sorted alphabetically, `ALL` last, then a boolean column `paradox` on every row that is true when the overall winner differs from the winner in *every* segment.'),
      hints: ['`pivot_table(index="segment", columns="variant", values="converted", aggfunc="mean")`, then append the overall rates.'],
      schema: { visits: 'id INTEGER Visit, segment VARCHAR Segment, variant VARCHAR A/B, converted INTEGER 1 if converted' },
      ordered: true,
      solution: `def solve(visits):
    seg = visits.pivot_table(index="segment", columns="variant", values="converted", aggfunc="mean").sort_index()
    overall = visits.groupby("variant")["converted"].mean()
    seg.loc["ALL"] = overall
    out = pd.DataFrame({"segment": seg.index, "rate_a": seg["A"].round(4).values, "rate_b": seg["B"].round(4).values})
    out["winner"] = np.where(out.rate_a > out.rate_b, "A", np.where(out.rate_b > out.rate_a, "B", "tie"))
    overall_w = out["winner"].iloc[-1]
    parts = out["winner"].iloc[:-1]
    out["paradox"] = bool(overall_w != "tie" and (parts != overall_w).all() and (parts != "tie").all())
    return out.reset_index(drop=True)
`,
      explanation: md('When variants get very different segment mixes, the aggregate comparison reflects the mix, not the treatment. Always stratify by the confounder (device, country, new vs returning) before declaring a winner.'),
      tests: [
        { name: 'Example', tables: { visits: [
          [1, 'desktop', 'A', 1], [2, 'desktop', 'A', 1], [3, 'desktop', 'A', 1], [4, 'desktop', 'A', 0],
          [5, 'desktop', 'B', 1], [6, 'desktop', 'B', 1], [7, 'desktop', 'B', 1], [8, 'desktop', 'B', 1], [9, 'desktop', 'B', 1], [10, 'desktop', 'B', 1], [11, 'desktop', 'B', 1], [12, 'desktop', 'B', 1], [13, 'desktop', 'B', 0], [14, 'desktop', 'B', 0], [15, 'desktop', 'B', 0], [16, 'desktop', 'B', 0],
          [17, 'mobile', 'A', 1], [18, 'mobile', 'A', 0], [19, 'mobile', 'A', 0], [20, 'mobile', 'A', 0], [21, 'mobile', 'A', 0], [22, 'mobile', 'A', 0], [23, 'mobile', 'A', 0], [24, 'mobile', 'A', 0], [25, 'mobile', 'A', 0], [26, 'mobile', 'A', 0],
          [27, 'mobile', 'B', 0], [28, 'mobile', 'B', 0],
        ] } },
        { name: 'No paradox', hidden: true, tables: { visits: [[1, 'x', 'A', 1], [2, 'x', 'A', 0], [3, 'x', 'B', 1], [4, 'x', 'B', 1], [5, 'y', 'A', 0], [6, 'y', 'B', 1]] } },
        { name: 'Tie segment', hidden: true, tables: { visits: [[1, 'p', 'A', 1], [2, 'p', 'B', 1], [3, 'q', 'A', 0], [4, 'q', 'B', 1], [5, 'q', 'B', 0]] } },
      ],
    }),
  ],
};
