// ML & AI pack 07 — recommender systems (item-item CF, ALS, offline
// leave-one-out evaluation, popularity baselines, beyond-accuracy metrics)
// and responsible AI / monitoring (PSI and KS drift, fairness gaps, linear
// SHAP attributions, performance alerts).
import { mlai, md, code, ex, hid } from './define.js';

const RS = ['Recommender Systems'];
const RA = ['Responsible AI & Monitoring'];

export default {
  problems: [
    mlai({
      id: 'ml-item-item-cf',
      title: 'Item-Item Collaborative Filtering Prediction',
      difficulty: 'Medium',
      topics: [...RS],
      patterns: ['Cosine similarity on co-rated columns, top-k weighted average'],
      domains: ['E-commerce'],
      summary: 'Predict a user’s rating for an item from the k most similar items they have rated.',
      description: md('`R` is users × items with 0 = unrated. Item similarity = cosine of the two item columns (zeros included, so only co-rated users contribute to the dot product). For each `[user, item]` query: among items the user rated (excluding the target) with similarity > 0, take the top `k` by similarity (ties → lower index) and predict Σ sim·rating / Σ sim (4 decimals); if none qualify return the item’s mean nonzero rating, or null if it has none.'),
      hints: ['Precompute the item-item similarity matrix once; guard zero-norm columns.'],
      signature: 'item_cf(R: list[list[float]], queries: list[list[int]], k: int) -> list',
      solution: code`import numpy as np

def item_cf(R, queries, k):
    R = np.asarray(R, float)
    n = np.linalg.norm(R, axis=0)
    S = (R.T @ R) / np.where(np.outer(n, n) == 0, 1, np.outer(n, n))
    out = []
    for u, i in queries:
        rated = [j for j in range(R.shape[1]) if j != i and R[u, j] > 0 and S[i, j] > 0]
        rated = sorted(rated, key=lambda j: (-S[i, j], j))[:k]
        if rated:
            w = np.array([S[i, j] for j in rated])
            out.append(round(float(w @ R[u, rated] / w.sum()), 4))
        else:
            col = R[:, i][R[:, i] > 0]
            out.append(round(float(col.mean()), 4) if len(col) else None)
    return out
`,
      explanation: md('Item-item CF scales better than user-user (items change slowly, so similarities can be precomputed) and explains itself ("because you liked X"). Cold-start items without ratings need a content-based or popularity fallback.'),
      tests: [
        ex('Example', [[5, 3, 0, 1], [4, 0, 0, 1], [1, 1, 0, 5], [1, 0, 0, 4], [0, 1, 5, 4]], [[1, 1], [0, 2], [4, 0]], 2),
        hid('Unrated item fallback', [[0, 4], [0, 2]], [[0, 0]], 3),
        hid('Item mean fallback', [[3, 0], [0, 5], [4, 0]], [[1, 0]], 1),
      ],
    }),

    mlai({
      id: 'ml-als-user-step',
      title: 'One Alternating Least Squares Step for User Factors',
      difficulty: 'Hard',
      topics: [...RS, 'Linear Algebra', 'Optimization'],
      patterns: ['Per-user ridge regression on observed items'],
      domains: ['Streaming'],
      summary: 'Fix item factors, solve each user’s factors in closed form, and report the training RMSE.',
      description: md('`R` users × items (0 = missing), item factors `V` (items × f). For each user u with observed items Ω: uᵤ = (V_Ωᵀ V_Ω + λI)⁻¹ V_Ωᵀ r_Ω; a user with no observations gets zeros. Return `{"U": user factors, "rmse": RMSE of U Vᵀ on the observed entries}` (4 decimals).'),
      hints: ['ALS alternates this step with the symmetric one for items; each is a convex ridge problem.'],
      signature: 'als_users(R: list[list[float]], V: list[list[float]], lam: float) -> dict',
      solution: code`import numpy as np

def als_users(R, V, lam):
    R, V = np.asarray(R, float), np.asarray(V, float)
    f = V.shape[1]
    U = np.zeros((R.shape[0], f))
    for u in range(R.shape[0]):
        obs = R[u] > 0
        if obs.any():
            Vo = V[obs]
            U[u] = np.linalg.solve(Vo.T @ Vo + lam * np.eye(f), Vo.T @ R[u, obs])
    mask = R > 0
    err = (U @ V.T - R)[mask]
    return {"U": np.round(U, 4).tolist(), "rmse": round(float(np.sqrt((err ** 2).mean())), 4)}
`,
      explanation: md('Matrix factorisation with missing data isn’t a plain SVD; ALS makes it a sequence of small least-squares problems that parallelise per user (Spark MLlib’s ALS). Regularisation keeps users with few ratings from getting extreme factors.'),
      tests: [
        ex('Example', [[5, 3, 0], [4, 0, 1], [0, 1, 5]], [[1.0, 0.2], [0.8, 0.5], [0.1, 1.2]], 0.1),
        hid('User with no ratings', [[0, 0], [3, 4]], [[1, 0], [0, 1]], 0.5),
        hid('Strong regularisation', [[5, 5]], [[1], [1]], 100),
      ],
    }),

    mlai({
      id: 'ml-leave-one-out-eval',
      title: 'Leave-One-Out Evaluation: HitRate@k, NDCG@k and Coverage',
      difficulty: 'Medium',
      topics: [...RS, 'Model Evaluation & Metrics'],
      patterns: ['One held-out item per user; rank position → metrics'],
      domains: ['E-commerce'],
      summary: 'Score recommendation lists against each user’s held-out item, plus catalogue coverage.',
      description: md('`recs` maps user → ranked item list, `held_out` maps user → the item they actually interacted with next. For each user in `held_out` (users without recs count as misses): HR@k = 1 if the item is in the top k; NDCG@k = 1/log₂(rank + 1) if hit (rank from 1) else 0. Coverage = distinct items in all top-k lists / `catalog_size`. Return `{"hr", "ndcg", "coverage"}` (4 decimals).'),
      hints: ['With one relevant item, IDCG = 1, so NDCG is just the discount at the hit position.'],
      signature: 'loo_eval(recs: dict, held_out: dict, k: int, catalog_size: int) -> dict',
      solution: code`import math

def loo_eval(recs, held_out, k, catalog_size):
    hr = nd = 0.0
    shown = set()
    for u, lst in recs.items():
        shown.update(lst[:k])
    for u, item in held_out.items():
        top = recs.get(u, [])[:k]
        if item in top:
            hr += 1
            nd += 1 / math.log2(top.index(item) + 2)
    n = len(held_out)
    return {"hr": round(hr / n, 4), "ndcg": round(nd / n, 4), "coverage": round(len(shown) / catalog_size, 4)}
`,
      explanation: md('Offline accuracy alone rewards recommending the same bestsellers to everyone; coverage (and diversity, novelty) catch that. Leave-one-out with a temporal split — hold out each user’s *latest* interaction — avoids training on the future.'),
      tests: [
        ex('Example', { u1: ['a', 'b', 'c'], u2: ['c', 'd', 'e'], u3: ['a', 'c', 'f'] }, { u1: 'b', u2: 'x', u3: 'a', u4: 'a' }, 2, 10),
        hid('All hits at the top', { p: ['z'], q: ['y'] }, { p: 'z', q: 'y' }, 1, 2),
        hid('k larger than lists', { u: ['a', 'b'] }, { u: 'b' }, 5, 4),
      ],
    }),

    mlai({
      id: 'ml-popularity-baseline',
      title: 'Popularity Baseline with Recency Decay and Seen-Item Filtering',
      difficulty: 'Easy',
      topics: [...RS],
      patterns: ['Exponentially decayed counts; exclude what the user already has'],
      domains: ['Media'],
      summary: 'The baseline every recommender must beat — and the cold-start fallback.',
      description: md('Events are `[user, item, day]`. Item score = Σ 0.5^((today − day)/half_life) over its events. For each user in `users` recommend the top `n` items by score (ties → item id) that the user has **not** interacted with. Unknown users get the global top `n`. Return `{user: [items…]}` and the top-5 scores as `[[item, score]…]` (4 decimals).'),
      hints: ['A half-life of 7 days means an event from a week ago counts half.'],
      signature: 'popularity(events: list[list], today: int, half_life: float, users: list[str], n: int) -> list',
      solution: code`from collections import defaultdict

def popularity(events, today, half_life, users, n):
    score, seen = defaultdict(float), defaultdict(set)
    for u, i, d in events:
        score[i] += 0.5 ** ((today - d) / half_life)
        seen[u].add(i)
    ranked = sorted(score, key=lambda i: (-score[i], i))
    recs = {u: [i for i in ranked if i not in seen.get(u, set())][:n] for u in users}
    return [recs, [[i, round(score[i], 4)] for i in ranked[:5]]]
`,
      explanation: md('Popularity is a surprisingly strong baseline and the standard cold-start answer. Without decay, last year’s hits dominate forever; without seen-item filtering you recommend what the user already bought.'),
      tests: [
        ex('Example', [['u1', 'a', 10], ['u2', 'a', 3], ['u2', 'b', 9], ['u3', 'c', 10], ['u1', 'c', 10], ['u3', 'b', 1]], 10, 7, ['u1', 'u9'], 2),
        hid('No decay', [['x', 'p', 0], ['y', 'q', 0], ['y', 'p', 0]], 0, 1, ['y'], 3),
        hid('User has seen everything', [['z', 'a', 5]], 5, 2, ['z'], 1),
      ],
    }),

    mlai({
      id: 'ml-beyond-accuracy',
      title: 'Beyond Accuracy: Diversity and Novelty of Recommendations',
      difficulty: 'Medium',
      topics: [...RS, 'Model Evaluation & Metrics'],
      patterns: ['Intra-list distance; self-information of popularity'],
      domains: ['Media'],
      summary: 'Average intra-list diversity (1 − cosine) and novelty (−log₂ popularity) of recommendation lists.',
      description: md('`lists` are recommendation lists, `emb` maps item → embedding, `pop` maps item → share of users who interacted with it. For each list: ILD = mean over unordered pairs of (1 − cosine similarity) (0 for lists with < 2 items); novelty = mean of −log₂(pop). Return `[[ild, novelty]…]` per list and the averages `[mean_ild, mean_novelty]` (4 decimals).'),
      hints: ['Items with tiny popularity contribute high novelty — rare picks are "surprising".'],
      signature: 'diversity_novelty(lists: list[list[str]], emb: dict, pop: dict) -> list',
      solution: code`import math
import numpy as np

def diversity_novelty(lists, emb, pop):
    rows = []
    for L in lists:
        V = [np.asarray(emb[i], float) / np.linalg.norm(emb[i]) for i in L]
        pairs = [(a, b) for a in range(len(V)) for b in range(a + 1, len(V))]
        ild = sum(1 - V[a] @ V[b] for a, b in pairs) / len(pairs) if pairs else 0.0
        nov = sum(-math.log2(pop[i]) for i in L) / len(L) if L else 0.0
        rows.append([round(float(ild), 4), round(nov, 4)])
    avg = [round(sum(r[0] for r in rows) / len(rows), 4), round(sum(r[1] for r in rows) / len(rows), 4)]
    return [rows, avg]
`,
      explanation: md('A list of five near-identical sequels can score well on accuracy and still be a bad experience. Diversity and novelty are the beyond-accuracy metrics product teams track alongside HR/NDCG, often traded off with MMR-style re-ranking.'),
      tests: [
        ex('Example', [['a', 'b', 'c'], ['a', 'd']], { a: [1, 0], b: [0.9, 0.1], c: [0, 1], d: [1, 0.05] }, { a: 0.5, b: 0.25, c: 0.01, d: 0.5 }),
        hid('Single-item list', [['x']], { x: [3, 4] }, { x: 1 }),
        hid('Orthogonal items', [['p', 'q']], { p: [1, 0, 0], q: [0, 0, 2] }, { p: 0.125, q: 0.125 }),
      ],
    }),

    mlai({
      id: 'ml-psi-drift',
      title: 'Population Stability Index for Feature Drift',
      difficulty: 'Medium',
      topics: [...RA, 'Probability & Statistics'],
      patterns: ['Baseline-quantile bins; Σ (a − e)·ln(a / e)'],
      domains: ['Risk'],
      summary: 'Bin by the training distribution’s deciles, compare production shares, and grade the drift.',
      description: md('Bin edges are the `bins`-quantiles of `expected` (`np.quantile`, linear) with the outer edges replaced by −∞ and +∞; drop duplicate edges. Shares per bin for expected and actual (right-closed bins via `np.histogram`-like logic: use `np.searchsorted(inner_edges, x, side="right")`). Replace zero shares with 1e−4. PSI = Σ (a − e)·ln(a/e). Return `[psi, level]` with psi 4 decimals and level `"stable"` (< 0.1), `"moderate"` (< 0.25) or `"significant"`.'),
      hints: ['Bins come from the baseline only — re-binning on production data hides the drift.'],
      signature: 'psi(expected: list[float], actual: list[float], bins: int) -> list',
      solution: code`import numpy as np

def psi(expected, actual, bins):
    e, a = np.asarray(expected, float), np.asarray(actual, float)
    inner = np.unique(np.quantile(e, np.linspace(0, 1, bins + 1))[1:-1])
    k = len(inner) + 1
    pe = np.bincount(np.searchsorted(inner, e, side="right"), minlength=k) / len(e)
    pa = np.bincount(np.searchsorted(inner, a, side="right"), minlength=k) / len(a)
    pe, pa = np.where(pe == 0, 1e-4, pe), np.where(pa == 0, 1e-4, pa)
    v = float(((pa - pe) * np.log(pa / pe)).sum())
    return [round(v, 4), "stable" if v < 0.1 else "moderate" if v < 0.25 else "significant"]
`,
      explanation: md('PSI is the credit-risk industry’s drift alarm: a symmetric KL-style divergence between binned distributions. Quantile bins from the baseline give each bin equal expected mass, so a shift shows up as uneven production shares.'),
      tests: [
        ex('Example', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [1, 2, 2, 3, 4, 5, 6, 7, 8, 9], 4),
        hid('Identical', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4),
        hid('Shifted distribution', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 4),
        hid('Duplicate edges', [0, 0, 0, 0, 0, 0, 1, 2], [0, 0, 1, 1, 2, 2, 2, 2], 4),
      ],
    }),

    mlai({
      id: 'ml-ks-drift',
      title: 'Two-Sample Kolmogorov–Smirnov Drift Test by Hand',
      difficulty: 'Medium',
      topics: [...RA, 'Probability & Statistics'],
      patterns: ['Max gap between empirical CDFs'],
      domains: ['ML platforms'],
      summary: 'Compute the KS statistic and where it occurs; check against SciPy’s p-value.',
      description: md('D = max over all observed values x of |F₁(x) − F₂(x)| where F are right-continuous empirical CDFs. Return `[D, at_value, p_value, drift]`: D (4 decimals), the smallest x attaining it, SciPy’s two-sided `ks_2samp(a, b).pvalue` (4 decimals) and drift = p < `alpha`.'),
      hints: ['Evaluate both ECDFs at the pooled sorted values with `np.searchsorted(sorted, x, side="right") / n`.'],
      signature: 'ks_drift(a: list[float], b: list[float], alpha: float) -> list',
      solution: code`import numpy as np
from scipy.stats import ks_2samp

def ks_drift(a, b, alpha):
    a, b = np.sort(np.asarray(a, float)), np.sort(np.asarray(b, float))
    xs = np.unique(np.concatenate([a, b]))
    gap = np.abs(np.searchsorted(a, xs, side="right") / len(a) - np.searchsorted(b, xs, side="right") / len(b))
    i = int(np.argmax(gap))
    p = ks_2samp(a, b).pvalue
    return [round(float(gap[i]), 4), float(xs[i]), round(float(p), 4), bool(p < alpha)]
`,
      explanation: md('KS is distribution-free and sensitive to any difference in shape or location, which makes it a default for numeric feature drift. With millions of rows every tiny change is "significant" — monitor the statistic (effect size) too, not just the p-value.'),
      tests: [
        ex('Example', [1.1, 2.3, 2.9, 3.5, 4.2, 5.0], [2.8, 3.9, 4.4, 5.1, 6.3, 7.0], 0.05),
        hid('Identical samples', [1, 2, 3], [1, 2, 3], 0.05),
        hid('Complete separation', [1, 2, 3, 4, 5, 6, 7, 8], [11, 12, 13, 14, 15, 16, 17, 18], 0.01),
      ],
    }),

    mlai({
      id: 'ml-fairness-gaps',
      title: 'Fairness Audit: Demographic Parity, Equal Opportunity, Disparate Impact',
      difficulty: 'Medium',
      topics: [...RA, 'Model Evaluation & Metrics'],
      patterns: ['Per-group rates, max − min gaps, min/max ratio'],
      domains: ['Lending'],
      summary: 'Compute group selection rates, TPRs and FPRs, and the headline gap metrics.',
      description: md('For each group (sorted) compute `[selection_rate, tpr, fpr, n]` (tpr/fpr null when undefined). Then: `dp_gap` = max − min selection rate; `eo_gap` = max − min TPR over groups with a defined TPR; `fpr_gap` likewise; `di_ratio` = min/max selection rate (null if max is 0); `four_fifths` = di_ratio ≥ 0.8. Return `{"groups", "dp_gap", "eo_gap", "fpr_gap", "di_ratio", "four_fifths"}` (4 decimals).'),
      hints: ['Equalised odds asks for both the TPR and FPR gaps to be small.'],
      signature: 'fairness(y_true: list[int], y_pred: list[int], group: list[str]) -> dict',
      solution: code`import numpy as np

def fairness(y_true, y_pred, group):
    t, p, g = np.asarray(y_true), np.asarray(y_pred), np.asarray(group)
    r = lambda v: None if v is None else round(float(v), 4)
    rows, sel, tprs, fprs = {}, [], [], []
    for k in sorted(set(group)):
        m = g == k
        s = p[m].mean()
        pos, neg = m & (t == 1), m & (t == 0)
        tpr = p[pos].mean() if pos.any() else None
        fpr = p[neg].mean() if neg.any() else None
        rows[k] = [r(s), r(tpr), r(fpr), int(m.sum())]
        sel.append(s)
        if tpr is not None: tprs.append(tpr)
        if fpr is not None: fprs.append(fpr)
    gap = lambda v: r(max(v) - min(v)) if v else None
    di = None if max(sel) == 0 else min(sel) / max(sel)
    return {"groups": rows, "dp_gap": gap(sel), "eo_gap": gap(tprs), "fpr_gap": gap(fprs), "di_ratio": r(di), "four_fifths": None if di is None else bool(di >= 0.8)}
`,
      explanation: md('Different fairness definitions conflict: equal selection rates (demographic parity) and equal error rates (equalised odds) can’t both hold when base rates differ. An audit reports several, and the four-fifths rule is a common regulatory screen for disparate impact.'),
      tests: [
        ex('Example', [1, 0, 1, 1, 0, 1, 0, 0, 1, 0], [1, 0, 1, 0, 1, 1, 0, 0, 0, 0], ['a', 'a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'b']),
        hid('Nobody selected', [1, 0], [0, 0], ['x', 'y']),
        hid('Group without positives', [0, 0, 1, 1], [1, 0, 1, 1], ['p', 'p', 'q', 'q']),
      ],
    }),

    mlai({
      id: 'ml-linear-shap',
      title: 'Exact SHAP Values for a Linear Model',
      difficulty: 'Medium',
      topics: [...RA, 'Regression Models'],
      patterns: ['φⱼ = wⱼ·(xⱼ − E[xⱼ]) under feature independence'],
      domains: ['Credit'],
      summary: 'Explain individual predictions and verify the additivity property.',
      description: md('Fit `LinearRegression()` on the background data X, y. For each row in `explain`, φⱼ = coef_j · (xⱼ − mean of column j over X). Return `[[phis, base, prediction, additive]…]` where base = mean prediction on X, prediction = model output, additive = |base + Σφ − prediction| < 1e−6 (numbers 4 decimals).'),
      hints: ['For linear models with independent features, SHAP reduces to this closed form; base equals the intercept plus w·mean(X).'],
      signature: 'linear_shap(X: list[list[float]], y: list[float], explain: list[list[float]]) -> list',
      solution: code`import numpy as np
from sklearn.linear_model import LinearRegression

def linear_shap(X, y, explain):
    X, E = np.asarray(X, float), np.asarray(explain, float)
    m = LinearRegression().fit(X, y)
    mu = X.mean(axis=0)
    base = float(m.predict(X).mean())
    out = []
    for x in E:
        phi = m.coef_ * (x - mu)
        pred = float(m.predict(x.reshape(1, -1))[0])
        out.append([np.round(phi, 4).tolist(), round(base, 4), round(pred, 4), bool(abs(base + phi.sum() - pred) < 1e-6)])
    return out
`,
      explanation: md('SHAP values split a prediction into per-feature contributions that sum to (prediction − average prediction). For linear models they are exact and cheap; for trees TreeSHAP is exact; for anything else KernelSHAP approximates. Correlated features make any attribution ambiguous.'),
      tests: [
        ex('Example', [[1, 20], [2, 25], [3, 22], [4, 30], [5, 35]], [10, 13, 14, 19, 22], [[3, 30], [1, 20]]),
        hid('Single feature', [[0], [2], [4]], [1, 5, 9], [[3]]),
        hid('Point at the mean', [[1, 1], [3, 5]], [2, 8], [[2, 3]]),
      ],
    }),

    mlai({
      id: 'ml-performance-alerts',
      title: 'Production Model Monitoring: Rolling Accuracy Alerts',
      difficulty: 'Medium',
      topics: [...RA],
      patterns: ['Rolling window metric vs baseline with consecutive-breach rule'],
      domains: ['ML platforms'],
      summary: 'Raise an alert only after the rolling metric stays below tolerance for several days.',
      description: md('Daily rows `[day, correct, total]`. Rolling accuracy over the last `window` days = Σcorrect/Σtotal (computed once `window` days exist). A day *breaches* if rolling accuracy < baseline − `tolerance`. An alert opens on the `consecutive`-th breaching day in a row and closes on the first non-breaching day after it. Return `{"rolling": [[day, acc]…], "alerts": [[open_day, close_day | null]…]}` (acc 4 decimals).'),
      hints: ['Requiring consecutive breaches suppresses one-day noise; a minimum `total` per window would be the next refinement.'],
      signature: 'monitor(days: list[list], baseline: float, tolerance: float, window: int, consecutive: int) -> dict',
      solution: code`def monitor(days, baseline, tolerance, window, consecutive):
    rolling, alerts, streak, open_day = [], [], 0, None
    for i in range(window - 1, len(days)):
        chunk = days[i - window + 1:i + 1]
        acc = sum(c for _, c, _ in chunk) / sum(t for _, _, t in chunk)
        day = days[i][0]
        rolling.append([day, round(acc, 4)])
        if acc < baseline - tolerance:
            streak += 1
            if streak == consecutive and open_day is None:
                open_day = day
        else:
            streak = 0
            if open_day is not None:
                alerts.append([open_day, day])
                open_day = None
    if open_day is not None:
        alerts.append([open_day, None])
    return {"rolling": rolling, "alerts": alerts}
`,
      explanation: md('Ground-truth labels often arrive late and in small daily batches, so day-level accuracy is noisy. Rolling windows plus a persistence rule trade a little detection delay for far fewer false pages — the same pattern as SLO burn-rate alerts.'),
      tests: [
        ex('Example', [['d1', 90, 100], ['d2', 92, 100], ['d3', 70, 100], ['d4', 65, 100], ['d5', 60, 100], ['d6', 95, 100], ['d7', 96, 100], ['d8', 97, 100]], 0.9, 0.05, 2, 2),
        hid('Alert still open', [['a', 50, 100], ['b', 50, 100], ['c', 50, 100]], 0.9, 0.1, 1, 2),
        hid('Never enough days', [['a', 1, 1]], 0.5, 0.1, 3, 1),
      ],
    }),
  ],
};
