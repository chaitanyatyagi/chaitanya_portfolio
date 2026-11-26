// Data Science pack 05 — A/B testing and product analytics: the metrics
// (CTR, CPC, retention, funnels, stickiness) and the experiment hygiene
// (z-tests, sample-ratio mismatch, CUPED, delta method, peeking, guardrails)
// that product data-science loops test. DATE/TIMESTAMP columns arrive as
// pandas datetimes.
import { datasci, frame, md, code, ex, hid } from './define.js';
import { lds, tag } from './sources.js';

const AB = ['A/B Testing & Experiments'];
const PA = ['Product Analytics'];

export default {
  problems: [
    frame({
      id: 'ds-ctr-by-variant',
      title: 'Click-Through Rate by Creative Variant',
      difficulty: 'Easy',
      topics: [...AB, 'GroupBy & Aggregation'],
      patterns: ['Conditional counts per group'],
      domains: ['Ads'],
      ...tag(lds('Google', 'google', 'Creative Type A/B Test: CTR by Variant')),
      ordered: true,
      summary: 'Impressions, clicks and CTR per variant from a raw event log.',
      description: md('`events(user_id, variant, event)` has `event` in `impression` / `click`. Return `variant, impressions, clicks, ctr` (ctr = clicks / impressions, 4 decimals, 0 when no impressions), sorted by variant. Duplicate rows (same user, variant and event) are logged twice by a buggy client — count each user’s impression and click at most once.'),
      hints: ['`drop_duplicates()` first, then `pivot_table(..., aggfunc="size", fill_value=0)` or two boolean sums.'],
      schema: { events: 'user_id INTEGER User, variant VARCHAR Variant, event VARCHAR impression / click' },
      solution: `def solve(events):
    e = events.drop_duplicates()
    g = e.assign(imp=e.event.eq("impression"), clk=e.event.eq("click")).groupby("variant")
    out = g.agg(impressions=("imp", "sum"), clicks=("clk", "sum")).reset_index()
    out["ctr"] = np.where(out.impressions > 0, out.clicks / out.impressions.where(out.impressions > 0, 1), 0).round(4)
    return out.sort_values("variant").reset_index(drop=True)
`,
      explanation: md('Deduplicate before computing a rate: double-logged clicks inflate CTR and can even push it above 1. Counting distinct users per event turns the log into a per-user experiment unit.'),
      tests: [
        { name: 'Example', tables: { events: [[1, 'video', 'impression'], [1, 'video', 'click'], [2, 'video', 'impression'], [3, 'image', 'impression'], [3, 'image', 'click'], [3, 'image', 'click'], [4, 'image', 'impression'], [5, 'image', 'impression']] } },
        { name: 'Clicks without impressions', hidden: true, tables: { events: [[1, 'a', 'click'], [2, 'b', 'impression']] } },
        { name: 'Duplicated impressions', hidden: true, tables: { events: [[1, 'x', 'impression'], [1, 'x', 'impression'], [1, 'x', 'click'], [2, 'x', 'impression']] } },
      ],
    }),

    datasci({
      id: 'ds-ab-z-test',
      title: 'Two-Proportion z-Test with a Sanity Check',
      difficulty: 'Medium',
      topics: [...AB, 'Hypothesis Testing'],
      patterns: ['Pooled standard error'],
      domains: ['Ads'],
      ...tag(lds('Google', 'google', 'A/B Significance Sanity Check (Z-score)')),
      summary: 'z, p-value, absolute and relative lift, and a 95% CI for the difference.',
      description: md('Given control `[conv_a, n_a]` and treatment `[conv_b, n_b]`, return `{"z", "p", "abs_lift", "rel_lift", "ci_low", "ci_high", "significant"}` (numbers to 4 decimals). Use the pooled SE for z and the unpooled SE for the CI; two-sided at α = 0.05. If either arm has fewer than 100 users return `{"error": "insufficient sample"}`.'),
      hints: ['Pooled p̂ = (ca + cb)/(na + nb); SE = √(p̂(1−p̂)(1/na + 1/nb)).'],
      signature: 'ab_test(a: list[int], b: list[int]) -> dict',
      solution: code`import math
from scipy.stats import norm

def ab_test(a, b):
    (ca, na), (cb, nb) = a, b
    if min(na, nb) < 100:
        return {"error": "insufficient sample"}
    pa, pb = ca / na, cb / nb
    pool = (ca + cb) / (na + nb)
    z = (pb - pa) / math.sqrt(pool * (1 - pool) * (1 / na + 1 / nb))
    p = 2 * norm.sf(abs(z))
    se = math.sqrt(pa * (1 - pa) / na + pb * (1 - pb) / nb)
    r = lambda v: round(v, 4)
    return {"z": r(z), "p": r(p), "abs_lift": r(pb - pa), "rel_lift": r((pb - pa) / pa),
            "ci_low": r(pb - pa - 1.96 * se), "ci_high": r(pb - pa + 1.96 * se), "significant": p < 0.05}
`,
      explanation: md('Under H₀ both arms share one rate, so z uses the pooled SE; the confidence interval describes the true difference, so it uses each arm’s own variance. Always report the interval — "significant" alone hides whether the lift is worth shipping.'),
      tests: [
        ex('Example', [200, 10000], [250, 10000]),
        hid('Too small', [5, 50], [9, 60]),
        hid('Negative lift', [1200, 20000], [1100, 20000]),
      ],
    }),

    frame({
      id: 'ds-daily-ctr-cpc',
      title: 'Daily CTR and CPC per Campaign',
      difficulty: 'Medium',
      topics: [...PA, 'Datetime'],
      patterns: ['Floor timestamps to days, safe division'],
      domains: ['Ads'],
      ...tag(lds('Google', 'google', 'Compute Daily CTR and CPC')),
      ordered: true,
      summary: 'Roll hourly ad stats up to days; CTR and cost per click with divide-by-zero guarded.',
      description: md('`stats(campaign, ts, impressions, clicks, cost)` is hourly. Return `campaign, day (YYYY-MM-DD), impressions, clicks, cost, ctr, cpc` per campaign per day, sorted by campaign then day. ctr = clicks / impressions, cpc = cost / clicks; both rounded to 4 and null when the denominator is 0. Cost rounded to 2.'),
      hints: ['`ts.dt.strftime("%Y-%m-%d")`; divide by `col.where(col > 0)` to get NaN instead of inf.'],
      schema: { stats: 'campaign VARCHAR Campaign, ts TIMESTAMP Hour, impressions INTEGER Impressions, clicks INTEGER Clicks, cost DOUBLE Spend' },
      solution: `def solve(stats):
    s = stats.assign(day=stats.ts.dt.strftime("%Y-%m-%d"))
    out = s.groupby(["campaign", "day"], as_index=False)[["impressions", "clicks", "cost"]].sum()
    out["ctr"] = (out.clicks / out.impressions.where(out.impressions > 0)).round(4)
    out["cpc"] = (out.cost / out.clicks.where(out.clicks > 0)).round(4)
    out["cost"] = out.cost.round(2)
    return out.sort_values(["campaign", "day"]).reset_index(drop=True)
`,
      explanation: md('Sum the raw counts first and divide last — averaging hourly CTRs weights a 3-impression hour like a 3-million-impression hour. Returning null for undefined ratios beats a misleading 0 or inf.'),
      tests: [
        { name: 'Example', tables: { stats: [['brand', '2024-05-01 09:00:00', 1000, 20, 10.5], ['brand', '2024-05-01 10:00:00', 3000, 40, 19.5], ['brand', '2024-05-02 09:00:00', 500, 0, 0], ['promo', '2024-05-01 23:00:00', 200, 10, 8]] } },
        { name: 'No impressions', hidden: true, tables: { stats: [['c', '2024-01-01 00:00:00', 0, 0, 0], ['c', '2024-01-01 01:00:00', 0, 0, 1.25]] } },
        { name: 'Crosses midnight', hidden: true, tables: { stats: [['x', '2024-02-28 23:00:00', 10, 1, 0.5], ['x', '2024-02-29 00:00:00', 10, 3, 0.9]] } },
      ],
    }),

    datasci({
      id: 'ds-sample-ratio-mismatch',
      title: 'Sample Ratio Mismatch: Can You Trust This Test?',
      difficulty: 'Easy',
      topics: [...AB, 'Hypothesis Testing'],
      patterns: ['χ² goodness of fit'],
      domains: ['Experimentation'],
      summary: 'Detect a broken randomiser before reading any metric.',
      description: md('Given observed users per arm and the intended split weights (e.g. `[50, 50]` or `[1, 1, 2]`), return `[chi2, p_value, "srm" | "ok"]`. Flag SRM when p < 0.001 (the threshold used in practice because the check runs on every experiment). Round to 4.'),
      hints: ['Expected = total × weight / Σweights; `scipy.stats.chisquare(observed, expected)`.'],
      signature: 'srm(observed: list[int], weights: list[float]) -> list',
      solution: code`from scipy.stats import chisquare

def srm(observed, weights):
    total, w = sum(observed), sum(weights)
    expected = [total * x / w for x in weights]
    r = chisquare(observed, expected)
    return [round(float(r.statistic), 4), round(float(r.pvalue), 4), "srm" if r.pvalue < 0.001 else "ok"]
`,
      explanation: md('A 50/50 test with 50,000 vs 48,800 users looks fine to the eye but is a near-impossible draw — something (bot filtering, redirects, crashes) drops users from one arm, and every downstream metric is biased. Check SRM first.'),
      tests: [
        ex('Example', [50000, 48800], [50, 50]),
        hid('Healthy split', [10050, 9950], [50, 50]),
        hid('Three arms', [2010, 1985, 4120], [1, 1, 2]),
      ],
    }),

    datasci({
      id: 'ds-cuped',
      title: 'CUPED: Shrink Variance with a Pre-Experiment Covariate',
      difficulty: 'Hard',
      topics: [...AB, 'Regression Analysis'],
      patterns: ['θ = cov(X, Y) / var(X); Y − θ(X − mean X)'],
      domains: ['Experimentation'],
      summary: 'Adjust a metric with last month’s value and report the variance reduction.',
      description: md('Inputs: `y` (in-experiment metric), `x` (same user’s pre-period metric), `group` (0/1). Compute θ on all users pooled (ddof=1 covariance / variance), then y_cuped = y − θ·(x − mean(x)). Return `[theta, diff_raw, diff_cuped, var_reduction]` (4 decimals): diffs are mean(group 1) − mean(group 0) and var_reduction = 1 − var(y_cuped)/var(y).'),
      hints: ['`np.cov(x, y, ddof=1)[0, 1] / np.var(x, ddof=1)`. Variance reduction equals corr(x, y)².'],
      signature: 'cuped(y: list[float], x: list[float], group: list[int]) -> list[float]',
      solution: code`import numpy as np

def cuped(y, x, group):
    y, x, g = np.asarray(y, float), np.asarray(x, float), np.asarray(group)
    theta = np.cov(x, y, ddof=1)[0, 1] / np.var(x, ddof=1)
    yc = y - theta * (x - x.mean())
    d = lambda v: v[g == 1].mean() - v[g == 0].mean()
    r = lambda v: round(float(v), 4)
    return [r(theta), r(d(y)), r(d(yc)), r(1 - np.var(yc, ddof=1) / np.var(y, ddof=1))]
`,
      explanation: md('Pre-period behaviour explains much of the in-experiment noise; subtracting the predictable part keeps the estimate unbiased (x is independent of assignment) while cutting variance by ρ² — often 30–50%, equivalent to running the test far longer.'),
      tests: [
        ex('Example', [12, 15, 9, 20, 14, 17, 11, 22], [10, 14, 8, 19, 11, 15, 9, 18], [0, 0, 0, 0, 1, 1, 1, 1]),
        hid('Uncorrelated covariate', [5, 6, 5, 6], [1, 1, 2, 2], [0, 1, 0, 1]),
        hid('Perfectly predictive', [2, 4, 6, 9], [1, 2, 3, 4.5], [0, 0, 1, 1]),
      ],
    }),

    datasci({
      id: 'ds-delta-method-ratio',
      title: 'Variance of a Ratio Metric (Delta Method)',
      difficulty: 'Hard',
      topics: [...AB, 'Confidence Intervals & Bootstrap'],
      patterns: ['Delta method for mean(N)/mean(D)'],
      domains: ['Experimentation'],
      summary: 'Clicks-per-session when the unit of randomisation is the user: the naive SE is wrong.',
      description: md('Each user i has `num[i]` clicks over `den[i]` sessions; the metric is R = Σnum / Σden. Return `[ratio, se_naive, se_delta]` (5 decimals). **Naive** (wrong) SE treats sessions as independent: spread each user’s clicks evenly over their sessions, take the ddof=1 variance of those per-session values and divide by Σden, then square-root. **Delta method** over users: with means μN, μD, ddof=1 variances σN², σD² and covariance σND, Var(R) ≈ (σN²/μD² − 2μN·σND/μD³ + μN²·σD²/μD⁴) / n.'),
      hints: ['Per-session values: `np.repeat(num/den, den)`.'],
      signature: 'ratio_se(num: list[float], den: list[int]) -> list[float]',
      solution: code`import numpy as np

def ratio_se(num, den):
    N, D = np.asarray(num, float), np.asarray(den, float)
    n = len(N)
    R = N.sum() / D.sum()
    per_session = np.repeat(N / D, D.astype(int))
    se_naive = np.sqrt(per_session.var(ddof=1) / D.sum())
    mN, mD = N.mean(), D.mean()
    vN, vD = N.var(ddof=1), D.var(ddof=1)
    cND = np.cov(N, D, ddof=1)[0, 1]
    var = (vN / mD**2 - 2 * mN * cND / mD**3 + mN**2 * vD / mD**4) / n
    return [round(float(R), 5), round(float(se_naive), 5), round(float(np.sqrt(var)), 5)]
`,
      explanation: md('Sessions from one user are correlated, so treating them as independent understates the variance and inflates false positives. The delta method linearises the ratio around user-level means — the standard fix at Microsoft, Netflix and LinkedIn.'),
      tests: [
        ex('Example', [3, 10, 0, 7, 2, 25], [2, 5, 1, 3, 2, 8]),
        hid('Equal sessions', [1, 2, 3, 4], [2, 2, 2, 2]),
        hid('Heavy user', [1, 1, 1, 60], [1, 1, 1, 20]),
      ],
    }),

    frame({
      id: 'ds-cohort-retention',
      title: 'Weekly Cohort Retention Matrix',
      difficulty: 'Hard',
      topics: [...PA, 'Datetime', 'Reshaping (Pivot / Melt)'],
      patterns: ['Cohort = first-activity week; pivot on week offset'],
      domains: ['Consumer apps'],
      ordered: true,
      summary: 'Share of each signup-week cohort active k weeks later.',
      description: md('Weeks start on Monday. A user’s cohort is the week of their first activity. Return `cohort (YYYY-MM-DD of the Monday), size, w0, w1, w2, w3` where wk is the share (4 decimals) of the cohort active in week cohort + k. Offsets beyond the data are `0` (not null). Sorted by cohort.'),
      hints: ['Monday: `ts.dt.to_period("W-SUN").dt.start_time`. Offset: `(week - cohort).dt.days // 7`. `nunique` users per (cohort, offset), then `unstack`.'],
      schema: { activity: 'user_id INTEGER User, ts TIMESTAMP Event time' },
      solution: `def solve(activity):
    a = activity.assign(week=activity.ts.dt.to_period("W-SUN").dt.start_time)
    a["cohort"] = a.groupby("user_id")["week"].transform("min")
    a["k"] = (a.week - a.cohort).dt.days // 7
    counts = a.groupby(["cohort", "k"])["user_id"].nunique().unstack(fill_value=0)
    size = counts[0]
    out = pd.DataFrame({"cohort": counts.index.strftime("%Y-%m-%d"), "size": size.values})
    for k in range(4):
        col = counts[k] if k in counts.columns else 0
        out[f"w{k}"] = (col / size).round(4).values if k in counts.columns else 0.0
    return out
`,
      explanation: md('The retention triangle separates "are new users sticking around?" from "is total activity growing?". Anchoring cohorts on first activity, and weeks on a fixed weekday, keeps offsets honest.'),
      tests: [
        { name: 'Example', tables: { activity: [
          [1, '2024-01-01 10:00:00'], [1, '2024-01-09 12:00:00'], [1, '2024-01-17 08:00:00'],
          [2, '2024-01-03 09:00:00'], [2, '2024-01-04 09:00:00'],
          [3, '2024-01-07 23:00:00'], [3, '2024-01-22 07:00:00'],
          [4, '2024-01-08 10:00:00'], [4, '2024-01-15 10:00:00'],
          [5, '2024-01-10 10:00:00'],
        ] } },
        { name: 'Single cohort', hidden: true, tables: { activity: [[1, '2024-03-04 00:00:00'], [2, '2024-03-10 23:59:00'], [1, '2024-03-11 00:00:00']] } },
        { name: 'Gap weeks', hidden: true, tables: { activity: [[7, '2024-06-03 10:00:00'], [7, '2024-06-24 10:00:00'], [8, '2024-06-05 10:00:00'], [8, '2024-06-12 10:00:00'], [8, '2024-06-19 10:00:00']] } },
      ],
    }),

    frame({
      id: 'ds-ordered-funnel',
      title: 'Ordered Funnel Conversion',
      difficulty: 'Hard',
      topics: [...PA, 'Sorting & Ranking'],
      patterns: ['Step reached only after the previous step'],
      domains: ['E-commerce'],
      ordered: true,
      summary: 'Users reaching each funnel step in order (view → cart → checkout → purchase).',
      description: md('Steps are `view`, `cart`, `checkout`, `purchase`. A user reaches step k only if they did step k at or after the time they first reached step k−1. Return `step, users, step_conversion, overall_conversion` (conversions 4 decimals; step_conversion of `view` is 1).'),
      hints: ['Iterate steps: keep each user’s time of reaching the previous step, merge with that step’s events at or after it, take the min time.'],
      schema: { events: 'user_id INTEGER User, ts TIMESTAMP When, step VARCHAR Funnel step' },
      solution: `STEPS = ["view", "cart", "checkout", "purchase"]


def solve(events):
    reached = events[events.step == "view"].groupby("user_id")["ts"].min()
    rows = [("view", len(reached))]
    for step in STEPS[1:]:
        e = events[events.step == step].merge(reached.rename("prev").reset_index(), on="user_id")
        reached = e[e.ts >= e.prev].groupby("user_id")["ts"].min()
        rows.append((step, len(reached)))
    out = pd.DataFrame(rows, columns=["step", "users"])
    first = out.users.iloc[0]
    out["step_conversion"] = (out.users / out.users.shift(1).fillna(out.users.iloc[0]).where(lambda s: s > 0)).fillna(0).round(4)
    out["overall_conversion"] = (out.users / first if first else out.users * 0.0).round(4)
    return out
`,
      explanation: md('A naive funnel counts anyone who ever did each step, so a purchase without a cart still "converts". Requiring order (and the first time each step was reached) gives the funnel product teams actually mean.'),
      tests: [
        { name: 'Example', tables: { events: [
          [1, '2024-01-01 10:00:00', 'view'], [1, '2024-01-01 10:05:00', 'cart'], [1, '2024-01-01 10:09:00', 'checkout'], [1, '2024-01-01 10:10:00', 'purchase'],
          [2, '2024-01-01 11:00:00', 'view'], [2, '2024-01-01 11:01:00', 'cart'],
          [3, '2024-01-01 09:00:00', 'cart'], [3, '2024-01-01 09:30:00', 'view'], [3, '2024-01-01 09:40:00', 'checkout'],
          [4, '2024-01-01 12:00:00', 'view'],
        ] } },
        { name: 'Purchase without checkout', hidden: true, tables: { events: [[1, '2024-01-01 00:00:00', 'view'], [1, '2024-01-01 00:01:00', 'cart'], [1, '2024-01-01 00:02:00', 'purchase']] } },
        { name: 'Repeat cart later', hidden: true, tables: { events: [[5, '2024-01-01 00:00:00', 'cart'], [5, '2024-01-01 00:05:00', 'view'], [5, '2024-01-01 00:06:00', 'cart'], [5, '2024-01-01 00:07:00', 'checkout']] } },
      ],
    }),

    frame({
      id: 'ds-dau-mau-stickiness',
      title: 'DAU, Rolling MAU and Stickiness',
      difficulty: 'Medium',
      topics: [...PA, 'Window & Rolling', 'Datetime'],
      patterns: ['Rolling distinct users over a trailing window'],
      domains: ['Consumer apps'],
      ordered: true,
      summary: 'For each day: DAU, distinct users over the trailing 30 days, and DAU/MAU.',
      description: md('For every calendar day from the first to the last activity day (inclusive, even days with no activity) return `day, dau, mau, stickiness`, where mau counts distinct users active in the 30 days ending that day and stickiness = dau/mau (4 decimals, 0 when mau is 0).'),
      hints: ['Distinct counts don’t roll with `.rolling()`; for each day, filter `day − 29 ≤ active ≤ day` (fine for small data) or expand each activity into the 30 days it counts for.'],
      schema: { activity: 'user_id INTEGER User, active_on DATE Day' },
      solution: `def solve(activity):
    a = activity.drop_duplicates()
    days = pd.date_range(a.active_on.min(), a.active_on.max(), freq="D")
    rows = []
    for d in days:
        dau = a.loc[a.active_on == d, "user_id"].nunique()
        mau = a.loc[(a.active_on <= d) & (a.active_on > d - pd.Timedelta(days=30)), "user_id"].nunique()
        rows.append((d.strftime("%Y-%m-%d"), dau, mau, round(dau / mau, 4) if mau else 0.0))
    return pd.DataFrame(rows, columns=["day", "dau", "mau", "stickiness"])
`,
      explanation: md('Stickiness (DAU/MAU) measures habit: 0.5 means the average monthly user shows up 15 days a month. Distinct counts over windows don’t add up, which is why they need an explicit window per day (or HyperLogLog sketches at scale).'),
      tests: [
        { name: 'Example', tables: { activity: [[1, '2024-01-01'], [2, '2024-01-01'], [1, '2024-01-02'], [3, '2024-01-04'], [1, '2024-01-04']] } },
        { name: 'Window edge', hidden: true, tables: { activity: [[1, '2024-01-01'], [2, '2024-01-30'], [2, '2024-01-31']] } },
        { name: 'Duplicate rows', hidden: true, tables: { activity: [[9, '2024-05-05'], [9, '2024-05-05']] } },
      ],
    }),

    frame({
      id: 'ds-novelty-effect',
      title: 'Is the Lift Fading? Treatment Effect by Exposure Week',
      difficulty: 'Medium',
      topics: [...AB, 'Datetime', 'Reshaping (Pivot / Melt)'],
      patterns: ['Days since first exposure, pivot by variant'],
      domains: ['Experimentation'],
      ordered: true,
      summary: 'Lift in mean daily sessions by weeks since each user’s first exposure.',
      description: md('`daily(user_id, variant, day, sessions)` (variant `control` / `treatment`). For each user, week = (day − first day the user appears) // 7. Return `week, control, treatment, lift` — mean sessions per row in each arm and relative lift (treatment/control − 1), all 4 decimals — sorted by week. Then a final boolean column `fading` (same on every row): true when the last week’s lift is less than half the first week’s lift and the first lift is positive.'),
      hints: ['`groupby("user_id").day.transform("min")`; `pivot_table(index="week", columns="variant", values="sessions")`.'],
      schema: { daily: 'user_id INTEGER User, variant VARCHAR Arm, day DATE Day, sessions INTEGER Sessions' },
      solution: `def solve(daily):
    d = daily.assign(week=(daily.day - daily.groupby("user_id").day.transform("min")).dt.days // 7)
    p = d.pivot_table(index="week", columns="variant", values="sessions", aggfunc="mean").sort_index()
    out = pd.DataFrame({"week": p.index, "control": p["control"].round(4).values, "treatment": p["treatment"].round(4).values})
    out["lift"] = (p["treatment"] / p["control"] - 1).round(4).values
    first, last = out.lift.iloc[0], out.lift.iloc[-1]
    out["fading"] = bool(first > 0 and last < first / 2)
    return out
`,
      explanation: md('Shiny new features get clicked because they’re new. Slicing the effect by time since exposure (not calendar date) separates novelty from durable lift; if it decays, extrapolating week-one numbers overstates the win.'),
      tests: [
        { name: 'Example', tables: { daily: [
          [1, 'control', '2024-01-01', 4], [1, 'control', '2024-01-09', 4], [2, 'control', '2024-01-02', 6], [2, 'control', '2024-01-10', 6],
          [3, 'treatment', '2024-01-01', 8], [3, 'treatment', '2024-01-08', 5], [4, 'treatment', '2024-01-03', 7], [4, 'treatment', '2024-01-11', 5],
        ] } },
        { name: 'Durable lift', hidden: true, tables: { daily: [[1, 'control', '2024-02-01', 2], [1, 'control', '2024-02-08', 2], [2, 'treatment', '2024-02-01', 3], [2, 'treatment', '2024-02-08', 3]] } },
        { name: 'Negative start', hidden: true, tables: { daily: [[1, 'control', '2024-03-01', 5], [2, 'treatment', '2024-03-01', 4], [1, 'control', '2024-03-08', 5], [2, 'treatment', '2024-03-08', 1]] } },
      ],
    }),

    datasci({
      id: 'ds-peeking-false-positives',
      title: 'Why Peeking Breaks Your A/B Test',
      difficulty: 'Hard',
      topics: [...AB, 'Simulation (Monte Carlo)'],
      patterns: ['A/A simulation with repeated looks'],
      domains: ['Experimentation'],
      summary: 'Simulate A/A tests; compare the false-positive rate of one final look vs stopping at the first p < 0.05.',
      description: md('Run `sims` A/A experiments with `rng = np.random.default_rng(seed)`. Each draws `rng.normal(0, 1, size=(2, n))` (two identical arms). Look after every `step` users per arm (step, 2·step, …, n): compute a two-sample z-test with known σ = 1 (z = (mean₁ − mean₀)/√(2/m)). Return `[fpr_final, fpr_peeking]` (4 decimals): the share of experiments significant (|z| > 1.96) at the final look, and the share significant at *any* look.'),
      hints: ['Cumulative sums along axis 1 give every look’s mean in one shot.'],
      signature: 'peeking(sims: int, n: int, step: int, seed: int) -> list[float]',
      solution: code`import numpy as np

def peeking(sims, n, step, seed):
    rng = np.random.default_rng(seed)
    looks = np.arange(step, n + 1, step)
    final = any_hit = 0
    for _ in range(sims):
        x = rng.normal(0, 1, size=(2, n))
        c = np.cumsum(x, axis=1)[:, looks - 1] / looks
        z = (c[1] - c[0]) / np.sqrt(2 / looks)
        sig = np.abs(z) > 1.96
        final += sig[-1]
        any_hit += sig.any()
    return [round(final / sims, 4), round(any_hit / sims, 4)]
`,
      explanation: md('Each look is another chance for noise to cross the threshold, so "stop when significant" turns a 5% error rate into 20–30%. Fixes: fixed horizon, alpha spending (O’Brien–Fleming), or always-valid sequential tests.'),
      tests: [
        ex('Example', 2000, 1000, 100, 0),
        hid('Single look', 2000, 500, 500, 1),
        hid('Many looks', 1000, 2000, 50, 2),
      ],
    }),

    datasci({
      id: 'ds-ship-decision',
      title: 'Ship, Iterate or Roll Back? Encode the Launch Review',
      difficulty: 'Medium',
      topics: [...AB, ...PA],
      patterns: ['Decision rules over primary + guardrail metrics'],
      domains: ['Experimentation'],
      summary: 'Turn experiment readouts into a launch decision with explicit reasons.',
      description: md(`Each readout is \`{"metric", "kind": "primary" | "guardrail", "lift", "ci": [low, high], "higher_is_better": bool}\` plus a top-level \`srm_p\`. Rules, in order:
1. \`srm_p < 0.001\` → \`["invalid", ["sample ratio mismatch"]]\`.
2. Any guardrail whose CI lies entirely on the *bad* side of 0 → \`["roll back", [names…]]\` (names in input order).
3. Primary CI entirely on the good side → \`["ship", []]\`.
4. Primary CI entirely on the bad side → \`["roll back", [primary name]]\`.
5. Otherwise → \`["iterate", ["inconclusive"]]\`.`),
      hints: ['"Bad side" flips with `higher_is_better`: for latency, a CI above 0 is bad.'],
      signature: 'decide(readouts: list[dict], srm_p: float) -> list',
      solution: code`def decide(readouts, srm_p):
    if srm_p < 0.001:
        return ["invalid", ["sample ratio mismatch"]]
    def good(r):
        lo, hi = r["ci"]
        return lo > 0 if r["higher_is_better"] else hi < 0
    def bad(r):
        lo, hi = r["ci"]
        return hi < 0 if r["higher_is_better"] else lo > 0
    hurt = [r["metric"] for r in readouts if r["kind"] == "guardrail" and bad(r)]
    if hurt:
        return ["roll back", hurt]
    primary = next(r for r in readouts if r["kind"] == "primary")
    if good(primary):
        return ["ship", []]
    if bad(primary):
        return ["roll back", [primary["metric"]]]
    return ["iterate", ["inconclusive"]]
`,
      explanation: md('Trustworthy launch decisions check validity first (SRM), then "do no harm" guardrails, and only then the goal metric. Direction-aware comparisons stop a latency increase from reading as a win.'),
      tests: [
        ex('Example', [
          { metric: 'conversion', kind: 'primary', lift: 0.02, ci: [0.004, 0.036], higher_is_better: true },
          { metric: 'p95_latency', kind: 'guardrail', lift: 0.01, ci: [-0.01, 0.03], higher_is_better: false },
        ], 0.4),
        hid('Guardrail breach', [
          { metric: 'revenue', kind: 'primary', lift: 0.05, ci: [0.01, 0.09], higher_is_better: true },
          { metric: 'crash_rate', kind: 'guardrail', lift: 0.2, ci: [0.05, 0.35], higher_is_better: false },
          { metric: 'retention', kind: 'guardrail', lift: -0.03, ci: [-0.05, -0.01], higher_is_better: true },
        ], 0.2),
        hid('SRM and inconclusive', [{ metric: 'ctr', kind: 'primary', lift: 0, ci: [-0.01, 0.01], higher_is_better: true }], 0.0001),
      ],
    }),
  ],
};
