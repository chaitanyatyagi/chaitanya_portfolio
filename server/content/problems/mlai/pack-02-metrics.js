// ML & AI pack 02 — model evaluation and metrics, implemented by hand:
// classification (confusion-derived, ROC/PR, log loss, calibration, kappa),
// threshold selection under constraints, ranking metrics (NDCG, MAP, MRR)
// and the business view (lift / gains). Edge cases are the point.
import { mlai, md, code, ex, hid } from './define.js';

const M = ['Model Evaluation & Metrics'];

export default {
  problems: [
    mlai({
      id: 'ml-precision-recall-f1',
      title: 'Precision, Recall and F1 — Macro, Micro and Weighted',
      difficulty: 'Easy',
      topics: [...M, 'Classification Models'],
      patterns: ['Per-class confusion counts'],
      domains: ['General ML'],
      summary: 'Multiclass metrics with the three averaging modes and zero-division handled.',
      description: md('Return `{"per_class": {label: [precision, recall, f1, support]}, "macro": [p, r, f1], "micro": [p, r, f1], "weighted": [p, r, f1]}` (4 decimals; labels = sorted union of y_true and y_pred, as strings for keys). A 0/0 precision or recall counts as 0. Macro F1 is the mean of per-class F1s (not F1 of the mean P and R).'),
      hints: ['Micro-averaged P = R = F1 = accuracy for single-label multiclass.'],
      signature: 'prf(y_true: list[int], y_pred: list[int]) -> dict',
      solution: code`import numpy as np

def prf(y_true, y_pred):
    t, p = np.asarray(y_true), np.asarray(y_pred)
    labels = sorted(set(t.tolist()) | set(p.tolist()))
    div = lambda a, b: a / b if b else 0.0
    rows, tps = {}, 0
    for c in labels:
        tp = int(((p == c) & (t == c)).sum())
        fp = int(((p == c) & (t != c)).sum())
        fn = int(((p != c) & (t == c)).sum())
        pr, rc = div(tp, tp + fp), div(tp, tp + fn)
        rows[c] = [pr, rc, div(2 * pr * rc, pr + rc), int((t == c).sum())]
        tps += tp
    r = lambda v: round(v, 4)
    vals = np.array([v[:3] for v in rows.values()])
    sup = np.array([v[3] for v in rows.values()])
    micro = div(tps, len(t))
    return {
        "per_class": {str(c): [r(v[0]), r(v[1]), r(v[2]), v[3]] for c, v in rows.items()},
        "macro": [r(float(x)) for x in vals.mean(axis=0)],
        "micro": [r(micro)] * 3,
        "weighted": [r(float(x)) for x in (vals * sup[:, None]).sum(axis=0) / sup.sum()],
    }
`,
      explanation: md('Macro treats every class equally (rare classes matter), weighted follows support, micro follows samples. On imbalanced data accuracy (= micro) can look great while macro F1 reveals a useless minority-class model.'),
      tests: [
        ex('Example', [0, 0, 1, 1, 2, 2, 2, 0], [0, 1, 1, 1, 2, 0, 2, 0]),
        hid('Never predicted class', [0, 1, 2], [0, 0, 0]),
        hid('Predicted unseen label', [1, 1], [1, 3]),
      ],
    }),

    mlai({
      id: 'ml-roc-auc-ties',
      title: 'ROC AUC from Ranks (Ties Count Half)',
      difficulty: 'Medium',
      topics: [...M],
      patterns: ['Mann–Whitney U / average ranks'],
      domains: ['General ML'],
      summary: 'AUC = probability a random positive outranks a random negative, with ties as ½.',
      description: md('Compute ROC AUC from labels (0/1) and scores without sklearn, using average ranks for ties: AUC = (Σ ranks of positives − n₊(n₊+1)/2) / (n₊·n₋). Also return the ROC curve points `[[fpr, tpr], …]` from threshold +∞ down through each distinct score (4 decimals). If one class is missing return `{"error": "need both classes"}`.'),
      hints: ['`scipy.stats.rankdata` (method="average"). For the curve, group by distinct score descending and accumulate TP/FP.'],
      signature: 'roc(y: list[int], scores: list[float]) -> dict',
      solution: code`import numpy as np
from scipy.stats import rankdata

def roc(y, scores):
    y, s = np.asarray(y), np.asarray(scores, float)
    npos, nneg = int(y.sum()), int((1 - y).sum())
    if npos == 0 or nneg == 0:
        return {"error": "need both classes"}
    ranks = rankdata(s)
    auc = (ranks[y == 1].sum() - npos * (npos + 1) / 2) / (npos * nneg)
    pts, tp, fp = [[0.0, 0.0]], 0, 0
    for t in sorted(set(s.tolist()), reverse=True):
        tp += int(((s == t) & (y == 1)).sum())
        fp += int(((s == t) & (y == 0)).sum())
        pts.append([round(fp / nneg, 4), round(tp / npos, 4)])
    return {"auc": round(float(auc), 4), "curve": pts}
`,
      explanation: md('AUC is a ranking metric: invariant to any monotone transform of the scores and blind to calibration. Tied scores create diagonal ROC segments, which is exactly the "½ credit" in the rank formula.'),
      tests: [
        ex('Example', [0, 0, 1, 1, 0, 1], [0.1, 0.4, 0.35, 0.8, 0.2, 0.7]),
        hid('All tied', [0, 1, 0, 1], [0.5, 0.5, 0.5, 0.5]),
        hid('Single class', [1, 1], [0.2, 0.9]),
      ],
    }),

    mlai({
      id: 'ml-average-precision',
      title: 'PR Curve and Average Precision for Rare Positives',
      difficulty: 'Medium',
      topics: [...M],
      patterns: ['Step-wise AP = Σ (Rₙ − Rₙ₋₁)·Pₙ'],
      domains: ['Fraud'],
      summary: 'Average precision (sklearn definition) and the precision at a target recall.',
      description: md('Sort by score descending; at each distinct score threshold compute precision and recall. AP = Σ (Rₙ − Rₙ₋₁)·Pₙ over thresholds. Return `[ap, precision_at_recall]` where the second is the highest precision among thresholds with recall ≥ `target_recall` (4 decimals; null if no positives).'),
      hints: ['Handle tied scores as one threshold, as `sklearn.metrics.average_precision_score` does.'],
      signature: 'average_precision(y: list[int], scores: list[float], target_recall: float) -> list',
      solution: code`import numpy as np

def average_precision(y, scores, target_recall):
    y, s = np.asarray(y), np.asarray(scores, float)
    npos = int(y.sum())
    if npos == 0:
        return [None, None]
    tp = fp = 0
    prev_r, ap, best = 0.0, 0.0, None
    for t in sorted(set(s.tolist()), reverse=True):
        tp += int(((s == t) & (y == 1)).sum())
        fp += int(((s == t) & (y == 0)).sum())
        p, r = tp / (tp + fp), tp / npos
        ap += (r - prev_r) * p
        prev_r = r
        if r >= target_recall - 1e-12:
            best = p if best is None else max(best, p)
    return [round(ap, 4), None if best is None else round(best, 4)]
`,
      explanation: md('With 1% positives, ROC AUC can look excellent while most alerts are false. PR curves and AP focus on the positive class; "precision at 80% recall" is the operating question fraud and moderation teams actually ask.'),
      tests: [
        ex('Example', [0, 1, 0, 0, 1, 0, 0, 1, 0, 0], [0.1, 0.9, 0.3, 0.2, 0.35, 0.6, 0.05, 0.8, 0.4, 0.15], 0.6),
        hid('Ties at the top', [1, 0, 1, 0], [0.9, 0.9, 0.5, 0.1], 1.0),
        hid('No positives', [0, 0], [0.3, 0.6], 0.5),
      ],
    }),

    mlai({
      id: 'ml-log-loss-clipping',
      title: 'Log Loss and Why You Clip Probabilities',
      difficulty: 'Easy',
      topics: [...M],
      patterns: ['Clipped cross-entropy, binary and multiclass'],
      domains: ['General ML'],
      summary: 'Binary or multiclass log loss with clipping; compare with a constant baseline.',
      description: md('`probs` is either a list of P(y = 1) (binary) or a list of class-probability rows (multiclass, labels 0..K−1). Clip to [1e−15, 1 − 1e−15] and renormalise rows in the multiclass case. Return `[log_loss, baseline]` (4 decimals) where baseline is the log loss of always predicting the training-set class frequencies of `y` itself.'),
      hints: ['Binary is the K = 2 case with rows [1 − p, p].'],
      signature: 'log_loss(y: list[int], probs: list) -> list[float]',
      solution: code`import numpy as np

def log_loss(y, probs):
    y = np.asarray(y)
    P = np.asarray(probs, float)
    if P.ndim == 1:
        P = np.column_stack([1 - P, P])
    P = np.clip(P, 1e-15, 1 - 1e-15)
    P = P / P.sum(axis=1, keepdims=True)
    ll = -np.log(P[np.arange(len(y)), y]).mean()
    freq = np.bincount(y, minlength=P.shape[1]) / len(y)
    base = -np.log(np.clip(freq[y], 1e-15, None)).mean()
    return [round(float(ll), 4), round(float(base), 4)]
`,
      explanation: md('One confident wrong prediction (p = 0 for the true class) makes log loss infinite; clipping caps the damage at ~34.5 per sample. Always compare with the prior-only baseline — a model worse than predicting class frequencies has negative skill.'),
      tests: [
        ex('Example', [1, 0, 1, 1], [0.9, 0.2, 0.6, 0.95]),
        hid('Confidently wrong', [1, 0], [0.0, 0.0]),
        hid('Multiclass', [0, 2, 1], [[0.7, 0.2, 0.1], [0.1, 0.1, 0.8], [0.3, 0.4, 0.3]]),
      ],
    }),

    mlai({
      id: 'ml-calibration-ece',
      title: 'Calibration: Reliability Bins and Expected Calibration Error',
      difficulty: 'Medium',
      topics: [...M],
      patterns: ['Equal-width bins, |accuracy − confidence| weighted by bin size'],
      domains: ['Risk'],
      summary: 'Bin predictions, compare predicted vs observed rates, compute ECE and the Brier score.',
      description: md('Use `n_bins` equal-width bins on [0, 1] (a probability of exactly 1.0 goes in the last bin; bin i covers [i/n, (i+1)/n)). Return `{"bins": [[mean_pred, frac_pos, count], …] for non-empty bins, "ece", "brier"}` (4 decimals). ECE = Σ (count/N)·|frac_pos − mean_pred|.'),
      hints: ['`idx = np.minimum((p * n_bins).astype(int), n_bins - 1)`.'],
      signature: 'calibration(y: list[int], p: list[float], n_bins: int) -> dict',
      solution: code`import numpy as np

def calibration(y, p, n_bins):
    y, p = np.asarray(y, float), np.asarray(p, float)
    idx = np.minimum((p * n_bins).astype(int), n_bins - 1)
    bins, ece = [], 0.0
    for b in range(n_bins):
        m = idx == b
        if m.any():
            mp, fp, c = p[m].mean(), y[m].mean(), int(m.sum())
            bins.append([round(float(mp), 4), round(float(fp), 4), c])
            ece += c / len(y) * abs(fp - mp)
    return {"bins": bins, "ece": round(float(ece), 4), "brier": round(float(((p - y) ** 2).mean()), 4)}
`,
      explanation: md('A model can rank perfectly (AUC = 1) and still be badly calibrated — predicting 0.9 for events that happen 60% of the time. When probabilities drive decisions (pricing, risk), measure calibration and fix it with Platt scaling or isotonic regression.'),
      tests: [
        ex('Example', [0, 0, 1, 1, 1, 0, 1, 1, 0, 1], [0.1, 0.3, 0.35, 0.6, 0.65, 0.7, 0.8, 0.9, 0.2, 1.0], 5),
        hid('Perfectly calibrated bins', [0, 1, 0, 1], [0.5, 0.5, 0.5, 0.5], 10),
        hid('Overconfident', [0, 0, 0, 1], [0.95, 0.9, 0.99, 0.97], 2),
      ],
    }),

    mlai({
      id: 'ml-threshold-for-precision',
      title: 'Pick a Threshold: Max Recall Subject to Precision ≥ Target',
      difficulty: 'Medium',
      topics: [...M, 'Classification Models'],
      patterns: ['Sweep thresholds over distinct scores'],
      domains: ['Fraud'],
      summary: 'Choose the operating point a business constraint demands, plus the cost-optimal threshold.',
      description: md('Predict positive when score ≥ t, for t over the distinct scores. Return `{"t_precision": [t, precision, recall], "t_cost": [t, cost]}`: the threshold with the highest recall among those with precision ≥ `min_precision` (ties → higher t; null if none), and the threshold minimising cost = `fp_cost`·FP + `fn_cost`·FN (ties → higher t). Numbers to 4 decimals.'),
      hints: ['With n scores there are at most n useful thresholds — sweep them all.'],
      signature: 'thresholds(y: list[int], scores: list[float], min_precision: float, fp_cost: float, fn_cost: float) -> dict',
      solution: code`import numpy as np

def thresholds(y, scores, min_precision, fp_cost, fn_cost):
    y, s = np.asarray(y), np.asarray(scores, float)
    best_p = best_c = None
    for t in sorted(set(s.tolist()), reverse=True):
        pred = s >= t
        tp = int((pred & (y == 1)).sum()); fp = int((pred & (y == 0)).sum()); fn = int((~pred & (y == 1)).sum())
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        if prec >= min_precision - 1e-12 and (best_p is None or rec > best_p[2] + 1e-12):
            best_p = [round(t, 4), round(prec, 4), round(rec, 4)]
        cost = fp_cost * fp + fn_cost * fn
        if best_c is None or cost < best_c[1] - 1e-12:
            best_c = [round(t, 4), round(cost, 4)]
    return {"t_precision": best_p, "t_cost": best_c}
`,
      explanation: md('0.5 is rarely the right threshold. Product constraints ("at most 1 in 10 flagged orders may be legit") or asymmetric costs (a missed fraud costs 50× a manual review) determine the operating point — the model only supplies the ranking.'),
      tests: [
        ex('Example', [0, 1, 1, 0, 1, 0, 1, 0], [0.2, 0.9, 0.7, 0.65, 0.6, 0.3, 0.4, 0.1], 0.75, 1, 5),
        hid('Unreachable precision', [0, 0, 1], [0.9, 0.8, 0.1], 0.9, 1, 1),
        hid('Expensive misses', [1, 0, 0, 0, 1], [0.1, 0.2, 0.3, 0.4, 0.5], 0.4, 1, 100),
      ],
    }),

    mlai({
      id: 'ml-ndcg-at-k',
      title: 'NDCG@k with Graded Relevance',
      difficulty: 'Medium',
      topics: [...M, 'Recommender Systems'],
      patterns: ['DCG = Σ (2^rel − 1)/log₂(i + 1)'],
      domains: ['Search'],
      summary: 'Score a ranked list against graded judgements, ideal ordering from all judged items.',
      description: md('For each query `{"ranked": [doc ids], "rels": {doc: grade}}` compute NDCG@k with gain 2^rel − 1 and discount log₂(position + 1) (positions from 1). Unjudged docs have relevance 0. The ideal DCG uses the k highest grades among **all** judged docs (not just retrieved ones). A query whose IDCG is 0 scores 0. Return per-query NDCG and the mean (4 decimals).'),
      hints: ['Computing IDCG from the retrieved list only is the classic bug — it rewards missing the best documents.'],
      signature: 'ndcg(queries: list[dict], k: int) -> list',
      solution: code`import math

def _dcg(rels):
    return sum((2 ** r - 1) / math.log2(i + 2) for i, r in enumerate(rels))

def ndcg(queries, k):
    out = []
    for q in queries:
        got = [q["rels"].get(d, 0) for d in q["ranked"][:k]]
        ideal = sorted(q["rels"].values(), reverse=True)[:k]
        idcg = _dcg(ideal)
        out.append(round(_dcg(got) / idcg, 4) if idcg > 0 else 0.0)
    return [out, round(sum(out) / len(out), 4)]
`,
      explanation: md('NDCG rewards putting the most relevant items first and handles graded labels (perfect / good / fair). The exponential gain emphasises top grades; normalising by the ideal ranking makes queries comparable.'),
      tests: [
        ex('Example', [{ ranked: ['a', 'b', 'c', 'd'], rels: { a: 3, c: 2, d: 0, e: 3 } }, { ranked: ['x', 'y'], rels: { y: 1 } }], 3),
        hid('No relevant docs', [{ ranked: ['a'], rels: { a: 0 } }], 5),
        hid('Perfect ranking', [{ ranked: ['p', 'q', 'r'], rels: { p: 2, q: 1, r: 1 } }], 2),
      ],
    }),

    mlai({
      id: 'ml-map-mrr',
      title: 'MAP@k and MRR for Retrieval',
      difficulty: 'Easy',
      topics: [...M, 'Retrieval & RAG'],
      patterns: ['Precision at each hit; reciprocal rank of the first hit'],
      domains: ['Search'],
      summary: 'Binary-relevance ranking metrics used to evaluate search and RAG retrievers.',
      description: md('For each query `[ranked_ids, relevant_ids]`: AP@k = (1/min(|relevant|, k))·Σ_{i ≤ k, hit} precision@i; RR = 1/rank of the first relevant doc within k (0 if none). Duplicate ids in the ranking count only at their first position. Return `{"map", "mrr", "recall_at_k"}` averaged over queries (4 decimals); queries with no relevant ids are skipped.'),
      hints: ['De-duplicate the ranking while preserving order before truncating to k.'],
      signature: 'map_mrr(queries: list[list[list[str]]], k: int) -> dict',
      solution: code`def map_mrr(queries, k):
    aps, rrs, recs = [], [], []
    for ranked, relevant in queries:
        rel = set(relevant)
        if not rel:
            continue
        seen, uniq = set(), []
        for d in ranked:
            if d not in seen:
                seen.add(d)
                uniq.append(d)
        top = uniq[:k]
        hits, s, rr = 0, 0.0, 0.0
        for i, d in enumerate(top, start=1):
            if d in rel:
                hits += 1
                s += hits / i
                rr = rr or 1 / i
        aps.append(s / min(len(rel), k))
        rrs.append(rr)
        recs.append(hits / len(rel))
    avg = lambda v: round(sum(v) / len(v), 4) if v else None
    return {"map": avg(aps), "mrr": avg(rrs), "recall_at_k": avg(recs)}
`,
      explanation: md('MRR cares only about the first good result (question answering); MAP rewards getting all relevant results high; recall@k is what a RAG pipeline needs — if the right chunk isn’t retrieved, the LLM can’t use it.'),
      tests: [
        ex('Example', [[['d3', 'd1', 'd7', 'd2'], ['d1', 'd2']], [['a', 'b', 'c'], ['c']], [['x', 'y'], ['z']]], 3),
        hid('Duplicates in ranking', [[['a', 'a', 'b'], ['b']]], 2),
        hid('Skips empty relevance', [[['a'], []], [['b', 'c'], ['b']]], 5),
      ],
    }),

    mlai({
      id: 'ml-cohens-kappa',
      title: 'Cohen’s Kappa: Agreement Beyond Chance',
      difficulty: 'Easy',
      topics: [...M],
      patterns: ['(pₒ − pₑ)/(1 − pₑ)'],
      domains: ['Labeling'],
      summary: 'Measure labeller agreement (or model vs human) correcting for chance; optional quadratic weights.',
      description: md('Return `[kappa, weighted_kappa]` for two raters’ integer labels (4 decimals). Unweighted: pₒ = observed agreement, pₑ = Σ_c p₁(c)·p₂(c). Quadratic weighted: labels are ordinal over the sorted union of both raters’ labels, weight wᵢⱼ = (i − j)²/(K − 1)², κ_w = 1 − Σw·O / Σw·E with E the outer product of marginals. If the denominator is 0 return 1.0 when the raters agree perfectly, else 0.0.'),
      hints: ['Build the K × K confusion matrix O (proportions) and E = outer(row sums, column sums).'],
      signature: 'kappa(a: list[int], b: list[int]) -> list[float]',
      solution: code`import numpy as np

def kappa(a, b):
    labels = sorted(set(a) | set(b))
    K = len(labels)
    idx = {l: i for i, l in enumerate(labels)}
    O = np.zeros((K, K))
    for x, y in zip(a, b):
        O[idx[x], idx[y]] += 1
    O /= O.sum()
    E = np.outer(O.sum(axis=1), O.sum(axis=0))
    po, pe = np.trace(O), np.trace(E)
    perfect = po == 1
    k = (po - pe) / (1 - pe) if 1 - pe > 1e-12 else (1.0 if perfect else 0.0)
    if K == 1:
        return [1.0, 1.0]
    W = np.array([[(i - j) ** 2 for j in range(K)] for i in range(K)]) / (K - 1) ** 2
    den = (W * E).sum()
    kw = 1 - (W * O).sum() / den if den > 1e-12 else (1.0 if perfect else 0.0)
    return [round(float(k), 4), round(float(kw), 4)]
`,
      explanation: md('Two labellers who both say "negative" 95% of the time agree 90%+ by chance alone; kappa corrects for that. Weighted kappa gives partial credit for near-misses on ordinal scales (ratings, severity).'),
      tests: [
        ex('Example', [1, 2, 3, 1, 2, 3, 3, 2], [1, 2, 2, 1, 3, 3, 3, 1]),
        hid('Chance-level agreement', [0, 0, 1, 1], [0, 1, 0, 1]),
        hid('Perfect single label', [5, 5, 5], [5, 5, 5]),
      ],
    }),

    mlai({
      id: 'ml-lift-gains',
      title: 'Cumulative Gains and Lift by Decile',
      difficulty: 'Medium',
      topics: [...M],
      patterns: ['Sort by score, cut into equal-size groups'],
      domains: ['Marketing'],
      summary: 'How many responders do we capture by targeting the top 10%, 20%…? The chart marketing asks for.',
      description: md('Sort by score descending (ties → original order). Split into `groups` consecutive groups of sizes as equal as possible (the first `n % groups` groups get one extra). Return a list of `[group, cum_population_share, cum_gain, lift]` (4 decimals) where cum_gain = positives captured so far / all positives and lift = cum_gain / cum_population_share.'),
      hints: ['`np.array_split` gives exactly that size pattern; use a stable sort.'],
      signature: 'gains(y: list[int], scores: list[float], groups: int) -> list[list[float]]',
      solution: code`import numpy as np

def gains(y, scores, groups):
    y, s = np.asarray(y), np.asarray(scores, float)
    order = np.argsort(-s, kind="stable")
    parts = np.array_split(y[order], groups)
    total, n = y.sum(), len(y)
    out, cum_pos, cum_n = [], 0, 0
    for g, part in enumerate(parts, start=1):
        cum_pos += part.sum(); cum_n += len(part)
        share, gain = cum_n / n, cum_pos / total
        out.append([g, round(share, 4), round(float(gain), 4), round(float(gain / share), 4)])
    return out
`,
      explanation: md('"Top-decile lift of 3.2" means targeting the 10% highest-scored customers finds 3.2× as many responders as random targeting — the number that justifies (or kills) a campaign model.'),
      tests: [
        ex('Example', [1, 0, 1, 0, 0, 1, 0, 0, 0, 0], [0.9, 0.8, 0.7, 0.3, 0.2, 0.65, 0.1, 0.4, 0.05, 0.5], 5),
        hid('Uneven groups', [1, 1, 0, 0, 0, 0, 0], [7, 6, 5, 4, 3, 2, 1], 3),
        hid('Random model', [1, 0, 1, 0], [0.5, 0.5, 0.5, 0.5], 2),
      ],
    }),

    mlai({
      id: 'ml-regression-metrics',
      title: 'Regression Metrics Beyond R²',
      difficulty: 'Easy',
      topics: [...M, 'Regression Models'],
      patterns: ['Residual summaries; robust and relative errors'],
      domains: ['Forecasting'],
      summary: 'R², adjusted R², MAE, RMSE, median absolute error and the share within a tolerance.',
      description: md('Given `y`, `pred`, number of features `p` and a relative tolerance `tol`, return `{"r2", "adj_r2", "mae", "rmse", "medae", "within_tol"}` (4 decimals). within_tol = share of rows with |pred − y| ≤ tol·|y|. R² is 1 − SS_res/SS_tot; when SS_tot = 0 return R² = 1.0 if SS_res = 0 else 0.0. adj R² is null when n − p − 1 ≤ 0.'),
      hints: ['R² can be negative — a model worse than predicting the mean.'],
      signature: 'reg_metrics(y: list[float], pred: list[float], p: int, tol: float) -> dict',
      solution: code`import numpy as np

def reg_metrics(y, pred, p, tol):
    y, f = np.asarray(y, float), np.asarray(pred, float)
    e = f - y
    n = len(y)
    ss_res, ss_tot = (e ** 2).sum(), ((y - y.mean()) ** 2).sum()
    r2 = 1 - ss_res / ss_tot if ss_tot > 0 else (1.0 if ss_res == 0 else 0.0)
    adj = 1 - (1 - r2) * (n - 1) / (n - p - 1) if n - p - 1 > 0 else None
    r = lambda v: None if v is None else round(float(v), 4)
    return {"r2": r(r2), "adj_r2": r(adj), "mae": r(np.abs(e).mean()), "rmse": r(np.sqrt((e ** 2).mean())),
            "medae": r(np.median(np.abs(e))), "within_tol": r((np.abs(e) <= tol * np.abs(y)).mean())}
`,
      explanation: md('R² hides scale; RMSE is dominated by a few large misses; median absolute error shows the typical miss; "within 10%" is the number stakeholders understand. Report more than one.'),
      tests: [
        ex('Example', [100, 150, 200, 250, 300], [110, 140, 210, 240, 330], 1, 0.1),
        hid('Worse than mean', [1, 2, 3], [3, 2, 1], 1, 0.5),
        hid('Constant target', [5, 5, 5], [5, 5, 5], 2, 0),
      ],
    }),
  ],
};
