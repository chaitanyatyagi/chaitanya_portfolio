// ML & AI pack 08 — DataDrill Originals, Extreme tier. Written for this
// platform: isotonic calibration (PAV), DeLong’s test for correlated AUCs,
// FlashAttention’s online softmax, speculative decoding, rank-ordered BPE
// encoding, off-policy evaluation, conformal prediction, LambdaRank
// gradients, LayerNorm backward and product-quantisation search.
import { mlai, md, code, ex, hid } from './define.js';

const X = { difficulty: 'Extreme', original: true, roles: ['Data Scientist'] };

export default {
  problems: [
    mlai({
      ...X,
      id: 'xml-isotonic-pav',
      title: 'Isotonic Calibration with Pool-Adjacent-Violators',
      topics: ['Model Evaluation & Metrics', 'Optimization'],
      patterns: ['Merge violating blocks into weighted means; interpolate'],
      domains: ['Risk'],
      summary: 'Fit a weighted non-decreasing step function to (score, label) pairs and calibrate new scores.',
      description: md(
        'Inputs: scores `x`, targets `y`, weights `w`. First collapse equal x values into one point (weighted mean of y, summed weight). Then run PAV over the sorted unique x: keep a stack of blocks (value, weight, count); whenever the last block’s value is greater than the new one, merge them (weighted mean) and keep merging backwards while violations remain.',
        '',
        'Return `[fitted, preds]` (4 decimals): the fitted value at each unique x (ascending), and predictions for `x_new` by linear interpolation between consecutive unique x’s fitted values, clipped to the end values outside the range.',
      ),
      hints: ['Interpolation must use the per-x fitted values (after expanding blocks), not block midpoints — that’s what `IsotonicRegression(out_of_bounds="clip")` does.'],
      signature: 'isotonic(x: list[float], y: list[float], w: list[float], x_new: list[float]) -> list',
      solution: code`import numpy as np

def isotonic(x, y, w, x_new):
    x, y, w = (np.asarray(a, float) for a in (x, y, w))
    ux = np.unique(x)
    wy = np.array([(w[x == v] * y[x == v]).sum() for v in ux])
    ww = np.array([w[x == v].sum() for v in ux])
    blocks = []  # [value, weight, count]
    for v, wt in zip(wy / ww, ww):
        blocks.append([v, wt, 1])
        while len(blocks) > 1 and blocks[-2][0] > blocks[-1][0] + 1e-15:
            b = blocks.pop(); a = blocks.pop()
            tw = a[1] + b[1]
            blocks.append([(a[0] * a[1] + b[0] * b[1]) / tw, tw, a[2] + b[2]])
    fitted = np.concatenate([[v] * c for v, _, c in blocks])
    preds = np.interp(np.asarray(x_new, float), ux, fitted)
    return [np.round(fitted, 4).tolist(), np.round(preds, 4).tolist()]
`,
      explanation: md('Isotonic regression is the non-parametric calibrator: it only assumes that a higher score never means a lower probability. PAV solves it exactly in linear time; ties in x must be pooled first or the result depends on input order.'),
      tests: [
        ex('Example', [0.1, 0.2, 0.3, 0.4, 0.5, 0.6], [0, 1, 0, 0, 1, 1], [1, 1, 1, 1, 1, 1], [0.15, 0.35, 0.9, 0]),
        hid('Tied scores', [0.5, 0.5, 0.2, 0.8, 0.8], [1, 0, 1, 0, 0], [1, 1, 1, 1, 1], [0.2, 0.65]),
        hid('Weights decide the pool', [1, 2, 3], [0.9, 0.1, 0.5], [1, 9, 1], [1.5, 2.5]),
        hid('Already monotone', [1, 2, 3], [0, 0.5, 1], [1, 2, 3], [0, 4]),
      ],
    }),

    mlai({
      ...X,
      id: 'xml-delong-test',
      title: 'Are Two Models’ AUCs Really Different? (DeLong’s Test)',
      topics: ['Model Evaluation & Metrics', 'Probability & Statistics'],
      patterns: ['Placement values → covariance of correlated AUCs'],
      domains: ['General ML'],
      summary: 'Compare two classifiers scored on the same samples with DeLong’s non-parametric covariance.',
      description: md(
        'For each model, ψ(p, n) = 1 if p > n, ½ if equal, 0 otherwise over every positive p and negative n. Placements: V10ᵢ = mean_n ψ(pᵢ, n) for each positive, V01ⱼ = mean_p ψ(p, nⱼ) for each negative. AUC = mean V10.',
        '',
        'With m positives and n negatives, the covariance matrix of the two AUCs is S10/m + S01/n, where S10 and S01 are the sample covariance matrices (ddof=1) of the placement vectors across the two models. z = (AUC₁ − AUC₂)/√(Var₁ + Var₂ − 2Cov), two-sided p from the normal.',
        '',
        'Return `[auc1, auc2, se1, se2, z, p]` (4 decimals). If the variance of the difference is 0, z and p are `null`. Fewer than 2 positives or negatives → `{"error": "need at least two of each class"}`.',
      ),
      hints: ['Vectorise ψ with broadcasting: `(P[:, None] > N[None]) + 0.5 * (P[:, None] == N[None])`.'],
      signature: 'delong(y: list[int], s1: list[float], s2: list[float]) -> list | dict',
      solution: code`import numpy as np
from scipy.stats import norm

def _place(pos, neg):
    psi = (pos[:, None] > neg[None]) + 0.5 * (pos[:, None] == neg[None])
    return psi.mean(axis=1), psi.mean(axis=0)

def delong(y, s1, s2):
    y = np.asarray(y)
    if (y == 1).sum() < 2 or (y == 0).sum() < 2:
        return {"error": "need at least two of each class"}
    V10, V01 = [], []
    for s in (np.asarray(s1, float), np.asarray(s2, float)):
        a, b = _place(s[y == 1], s[y == 0])
        V10.append(a); V01.append(b)
    m, n = len(V10[0]), len(V01[0])
    S = np.cov(np.array(V10), ddof=1) / m + np.cov(np.array(V01), ddof=1) / n
    a1, a2 = V10[0].mean(), V10[1].mean()
    var = S[0, 0] + S[1, 1] - 2 * S[0, 1]
    r = lambda v: round(float(v), 4)
    if var <= 1e-15:
        return [r(a1), r(a2), r(np.sqrt(S[0, 0])), r(np.sqrt(S[1, 1])), None, None]
    z = (a1 - a2) / np.sqrt(var)
    return [r(a1), r(a2), r(np.sqrt(S[0, 0])), r(np.sqrt(S[1, 1])), r(z), r(2 * norm.sf(abs(z)))]
`,
      explanation: md('Two models evaluated on the same test set produce correlated AUCs, so comparing their individual confidence intervals is too conservative. DeLong’s placement values give an unbiased covariance without bootstrapping — the standard way to claim "model B is better".'),
      tests: [
        ex('Example', [1, 1, 1, 1, 0, 0, 0, 0, 0, 1], [0.9, 0.8, 0.7, 0.4, 0.3, 0.6, 0.2, 0.1, 0.5, 0.65], [0.85, 0.6, 0.75, 0.3, 0.4, 0.7, 0.1, 0.2, 0.45, 0.5]),
        hid('Identical models', [1, 1, 0, 0], [0.9, 0.4, 0.5, 0.1], [0.9, 0.4, 0.5, 0.1]),
        hid('Too few positives', [1, 0, 0], [0.5, 0.2, 0.1], [0.4, 0.3, 0.2]),
        hid('Ties in scores', [1, 1, 1, 0, 0, 0], [0.5, 0.5, 0.9, 0.5, 0.1, 0.5], [0.7, 0.2, 0.9, 0.3, 0.1, 0.6]),
      ],
    }),

    mlai({
      ...X,
      id: 'xml-online-softmax-attention',
      title: 'FlashAttention’s Trick: Attention in Blocks with an Online Softmax',
      topics: ['Deep Learning (NumPy)', 'LLMs & Generative AI'],
      patterns: ['Running max, running normaliser, rescaled accumulator'],
      domains: ['LLM serving'],
      summary: 'Process keys block by block without ever materialising the full score matrix — and match exact attention.',
      description: md(
        'Q (n × d), K and V (m × d / m × dv), block size `b`. For each query keep running max mᵢ = −∞, normaliser ℓᵢ = 0 and accumulator accᵢ = 0. For each key block (in order): s = qKᵀ_blk/√d; m′ = max(m, max s); ℓ = ℓ·e^(m − m′) + Σ e^(s − m′); acc = acc·e^(m − m′) + e^(s − m′)V_blk; m = m′. Output = acc/ℓ.',
        '',
        'Return `{"output", "row_max", "row_sum", "query0_trace"}` (4 decimals) where row_sum is the final ℓ, and query0_trace is query 0’s normalised output (acc/ℓ) after each block. Scores can be in the thousands; e^(−∞ − x) must be treated as 0.',
      ),
      hints: ['When m is −∞ on the first block, e^(m − m′) is 0 — guard it to avoid `nan` from −∞ − (−∞).'],
      signature: 'flash_attention(Q: list, K: list, V: list, b: int) -> dict',
      solution: code`import numpy as np

def flash_attention(Q, K, V, b):
    Q, K, V = (np.asarray(a, float) for a in (Q, K, V))
    n, d = Q.shape
    m = np.full(n, -np.inf)
    l = np.zeros(n)
    acc = np.zeros((n, V.shape[1]))
    trace = []
    for start in range(0, len(K), b):
        Kb, Vb = K[start:start + b], V[start:start + b]
        s = Q @ Kb.T / np.sqrt(d)
        m_new = np.maximum(m, s.max(axis=1))
        scale = np.where(np.isneginf(m), 0.0, np.exp(m - m_new))
        p = np.exp(s - m_new[:, None])
        l = l * scale + p.sum(axis=1)
        acc = acc * scale[:, None] + p @ Vb
        m = m_new
        trace.append(np.round(acc[0] / l[0], 4).tolist())
    r = lambda a: np.round(a, 4).tolist()
    return {"output": r(acc / l[:, None]), "row_max": r(m), "row_sum": r(l), "query0_trace": trace}
`,
      explanation: md('Softmax normally needs every score before it can normalise. Tracking the running max and rescaling the partial sums whenever it grows makes attention streamable over key blocks — FlashAttention’s core idea, which keeps the n × m matrix out of slow GPU memory. The result is exactly the standard attention.'),
      tests: [
        ex('Example', [[1, 0], [0, 1]], [[1, 0], [0, 1], [1, 1], [-1, 0]], [[1, 0], [0, 1], [2, 2], [-1, -1]], 2),
        hid('Huge scores', [[100, 0]], [[100, 0], [99, 0], [0, 0]], [[1], [2], [3]], 1),
        hid('Block larger than keys', [[0.5, 0.5]], [[1, 2], [3, 4]], [[1, 1], [0, 0]], 8),
        hid('Max arrives late', [[1, 0]], [[-5, 0], [-4, 0], [10, 0]], [[1], [2], [3]], 1),
      ],
    }),

    mlai({
      ...X,
      id: 'xml-speculative-decoding',
      title: 'Speculative Decoding: Accept, Reject and the Residual Distribution',
      topics: ['LLMs & Generative AI', 'Probability & Statistics'],
      patterns: ['Accept with min(1, p/q); on reject sample from norm(max(0, p − q))'],
      domains: ['LLM serving'],
      summary: 'Verify a draft model’s k proposed tokens against the target model with given random numbers.',
      description: md(
        'A draft model proposed tokens `draft` with distributions `q[i]` (over the vocabulary) at positions i = 0..k−1. The target model’s distributions are `p[i]` for i = 0..k (p[k] is the bonus position after all drafts). Random numbers: `u[i]` for acceptance tests and `r` for the single extra sample.',
        '',
        'For i in order: accept draft[i] if u[i] ≤ min(1, p[i][x]/q[i][x]) (x = draft[i]). On the first rejection, sample one token from the residual norm(max(0, p[i] − q[i])) by inverse CDF with r (smallest index whose cumulative probability ≥ r) and stop. If all k are accepted, sample the bonus token from p[k] with r. Return `{"tokens": emitted tokens, "accepted": number of draft tokens accepted}`. If the residual is all zeros (p = q), sample from p[i] instead.',
      ),
      hints: ['The residual step is what makes the output distribution exactly the target model’s — speculative decoding is lossless, not approximate.'],
      signature: 'speculative(draft: list[int], q: list[list[float]], p: list[list[float]], u: list[float], r: float) -> dict',
      solution: code`import numpy as np

def _inv_cdf(dist, r):
    c = np.cumsum(dist)
    return int(np.searchsorted(c, r - 1e-12, side="left"))

def speculative(draft, q, p, u, r):
    out = []
    for i, x in enumerate(draft):
        pi, qi = np.asarray(p[i], float), np.asarray(q[i], float)
        if u[i] <= min(1.0, pi[x] / qi[x]):
            out.append(x)
            continue
        res = np.maximum(0, pi - qi)
        res = res / res.sum() if res.sum() > 0 else pi
        out.append(_inv_cdf(res, r))
        return {"tokens": out, "accepted": i}
    out.append(_inv_cdf(np.asarray(p[len(draft)], float), r))
    return {"tokens": out, "accepted": len(draft)}
`,
      explanation: md('A cheap draft model guesses several tokens; the big model scores them all in one forward pass and keeps the longest valid prefix. Accept-with-ratio plus residual resampling is a form of rejection sampling that leaves the target distribution unchanged, so you get the same samples 2–3× faster.'),
      tests: [
        ex('Example', [2, 0, 1], [[0.1, 0.2, 0.7], [0.6, 0.3, 0.1], [0.3, 0.4, 0.3]], [[0.2, 0.3, 0.5], [0.3, 0.5, 0.2], [0.1, 0.1, 0.8], [0.5, 0.25, 0.25]], [0.6, 0.9, 0.1], 0.5),
        hid('All accepted, bonus token', [0, 1], [[0.5, 0.5], [0.5, 0.5]], [[0.6, 0.4], [0.4, 0.6], [0.1, 0.9]], [0.1, 0.2], 0.05),
        hid('Identical distributions', [1], [[0.25, 0.75]], [[0.25, 0.75], [1, 0]], [0.99], 0.3),
        hid('First token rejected', [0, 1], [[0.9, 0.1], [0.5, 0.5]], [[0.1, 0.9], [0.5, 0.5], [0.5, 0.5]], [0.5, 0.0], 0.99),
      ],
    }),

    mlai({
      ...X,
      id: 'xml-rank-bpe-encode',
      title: 'Encode Text with Ranked BPE Merges (GPT-2 Style)',
      topics: ['NLP', 'LLMs & Generative AI'],
      patterns: ['Repeatedly apply the lowest-rank adjacent pair'],
      domains: ['LLMs'],
      summary: 'Pre-tokenise with leading-space markers and apply merges by rank, not by position.',
      description: md(
        'Pre-tokenise with `re.findall(r" ?[^ ]+", text)` and replace a leading space with `Ġ`. Each piece starts as single characters. `merges` is an ordered list of pairs; earlier = lower rank = higher priority.',
        '',
        'For each piece repeat: among all adjacent symbol pairs present, find the one with the lowest rank; if none is in `merges`, stop; otherwise merge **every** non-overlapping occurrence of that pair, scanning left to right. Return the list of tokens for the whole text.',
        '',
        'This is not the same as applying merges once each in order (a pair created later may need an earlier-ranked merge again) nor greedy longest-match.',
      ),
      hints: ['After each merge, recompute candidate pairs — new symbols create new adjacencies.'],
      signature: 'bpe_encode(text: str, merges: list[list[str]]) -> list[str]',
      solution: code`import re

def bpe_encode(text, merges):
    rank = {tuple(m): i for i, m in enumerate(merges)}
    out = []
    for piece in re.findall(r" ?[^ ]+", text):
        sym = list(piece.replace(" ", "Ġ", 1) if piece.startswith(" ") else piece)
        while len(sym) > 1:
            pairs = {(a, b) for a, b in zip(sym, sym[1:]) if (a, b) in rank}
            if not pairs:
                break
            a, b = min(pairs, key=lambda p: rank[p])
            merged, i = [], 0
            while i < len(sym):
                if i + 1 < len(sym) and sym[i] == a and sym[i + 1] == b:
                    merged.append(a + b); i += 2
                else:
                    merged.append(sym[i]); i += 1
            sym = merged
        out.extend(sym)
    return out
`,
      explanation: md('At inference, BPE replays training merges by priority so the same string always yields the same tokens as during training. The Ġ marker folds the preceding space into the next word, which is why " hello" and "hello" are different tokens in GPT-style vocabularies.'),
      tests: [
        ex('Example', 'low lower lowest', [['l', 'o'], ['lo', 'w'], ['e', 'r'], ['Ġ', 'low'], ['Ġlow', 'er'], ['e', 's'], ['es', 't']]),
        hid('Rank beats position', 'abab', [['b', 'a'], ['a', 'b'], ['ab', 'ab']]),
        hid('Repeated pair', 'aaaa', [['a', 'a'], ['aa', 'aa']]),
        hid('Leading space only on later words', ' hi  there', [['Ġ', 'h'], ['Ġh', 'i'], ['t', 'h']]),
      ],
    }),

    mlai({
      ...X,
      id: 'xml-off-policy-evaluation',
      title: 'Off-Policy Evaluation: IPS, Clipped IPS, SNIPS and Doubly Robust',
      topics: ['Recommender Systems', 'Probability & Statistics'],
      patterns: ['Importance weights π/μ; DR = model baseline + weighted residual'],
      domains: ['Recommendations'],
      summary: 'Estimate a new policy’s reward from logs collected under an old policy, four ways.',
      description: md(
        'Each log row: `{"action", "propensity" (logging prob of that action), "reward", "target" (new policy’s probs over all actions), "q_hat" (reward-model predictions for all actions)}`. Weight w = target[action]/propensity.',
        '',
        '- IPS = mean(w·r); clipped IPS = mean(min(w, M)·r); SNIPS = Σwr/Σw.',
        '- DR = mean(Σₐ target[a]·q̂[a] + w·(r − q̂[action])).',
        '- ESS = (Σw)²/Σw².',
        '',
        'Return `{"ips", "clipped_ips", "snips", "dr", "ess", "max_weight"}` (4 decimals). Rows with propensity 0 are invalid: return `{"error": "zero propensity", "row": index}` for the first one.',
      ),
      hints: ['DR stays unbiased if either the propensities or the reward model are right, and usually has lower variance than IPS.'],
      signature: 'ope(logs: list[dict], M: float) -> dict',
      solution: code`import numpy as np

def ope(logs, M):
    for i, row in enumerate(logs):
        if row["propensity"] == 0:
            return {"error": "zero propensity", "row": i}
    w = np.array([row["target"][row["action"]] / row["propensity"] for row in logs])
    r = np.array([row["reward"] for row in logs], float)
    dm = np.array([np.dot(row["target"], row["q_hat"]) for row in logs])
    qa = np.array([row["q_hat"][row["action"]] for row in logs])
    out = {
        "ips": (w * r).mean(),
        "clipped_ips": (np.minimum(w, M) * r).mean(),
        "snips": (w * r).sum() / w.sum() if w.sum() > 0 else 0.0,
        "dr": (dm + w * (r - qa)).mean(),
        "ess": w.sum() ** 2 / (w ** 2).sum() if (w ** 2).sum() > 0 else 0.0,
        "max_weight": w.max(),
    }
    return {k: round(float(v), 4) for k, v in out.items()}
`,
      explanation: md('Logged data only shows rewards for actions the old policy chose; importance weighting re-weights them to the new policy. Huge weights explode variance (clip them, or self-normalise), and a reward model reduces variance further in the doubly robust estimator. Effective sample size says how many logs are really informing the estimate.'),
      tests: [
        ex('Example', [
          { action: 0, propensity: 0.5, reward: 1, target: [0.8, 0.2], q_hat: [0.7, 0.3] },
          { action: 1, propensity: 0.5, reward: 0, target: [0.8, 0.2], q_hat: [0.6, 0.2] },
          { action: 1, propensity: 0.25, reward: 1, target: [0.3, 0.7], q_hat: [0.4, 0.5] },
          { action: 0, propensity: 0.75, reward: 0, target: [0.3, 0.7], q_hat: [0.2, 0.6] },
        ], 2),
        hid('Zero propensity', [{ action: 0, propensity: 0.5, reward: 1, target: [1, 0], q_hat: [0, 0] }, { action: 1, propensity: 0, reward: 1, target: [0, 1], q_hat: [0, 0] }], 10),
        hid('Same policy', [{ action: 0, propensity: 0.5, reward: 1, target: [0.5, 0.5], q_hat: [0.5, 0.5] }, { action: 1, propensity: 0.5, reward: 0, target: [0.5, 0.5], q_hat: [0.5, 0.5] }], 5),
        hid('Heavy clipping', [{ action: 1, propensity: 0.01, reward: 1, target: [0, 1], q_hat: [0.1, 0.2] }, { action: 0, propensity: 0.99, reward: 0, target: [0, 1], q_hat: [0.1, 0.2] }], 5),
      ],
    }),

    mlai({
      ...X,
      id: 'xml-split-conformal',
      title: 'Split Conformal Prediction: Intervals and Label Sets with Guarantees',
      topics: ['Model Evaluation & Metrics', 'Responsible AI & Monitoring', 'Probability & Statistics'],
      patterns: ['Finite-sample quantile index ⌈(n + 1)(1 − α)⌉'],
      domains: ['General ML'],
      summary: 'Calibrate a regressor’s intervals and a classifier’s prediction sets to 1 − α coverage.',
      description: md(
        '**Regression.** Calibration residuals rᵢ = |yᵢ − ŷᵢ|. With n residuals, k = ⌈(n + 1)(1 − α)⌉; q̂ = the k-th smallest residual, or ∞ if k > n. Test intervals are [ŷ − q̂, ŷ + q̂] (use null bounds for ∞).',
        '',
        '**Classification.** Calibration scores sᵢ = 1 − p̂ᵢ(true class); q̂ by the same rule. A test prediction set contains every class c with 1 − p̂(c) ≤ q̂ (can be empty or contain all classes).',
        '',
        'Return `{"reg_q", "intervals", "cls_q", "sets"}` (4 decimals; sets as sorted class indices).',
      ),
      hints: ['Use the k-th order statistic, not `np.quantile` with interpolation — the +1 is what gives the finite-sample guarantee.'],
      signature: 'conformal(cal_y: list[float], cal_pred: list[float], test_pred: list[float], cal_probs: list[list[float]], cal_labels: list[int], test_probs: list[list[float]], alpha: float) -> dict',
      solution: code`import math
import numpy as np

def _qhat(scores, alpha):
    s = np.sort(np.asarray(scores, float))
    k = math.ceil((len(s) + 1) * (1 - alpha))
    return None if k > len(s) else float(s[k - 1])

def conformal(cal_y, cal_pred, test_pred, cal_probs, cal_labels, test_probs, alpha):
    rq = _qhat(np.abs(np.asarray(cal_y, float) - np.asarray(cal_pred, float)), alpha)
    r = lambda v: None if v is None else round(v, 4)
    intervals = [[None, None] if rq is None else [r(p - rq), r(p + rq)] for p in test_pred]
    P = np.asarray(cal_probs, float)
    cq = _qhat(1 - P[np.arange(len(P)), cal_labels], alpha)
    sets = []
    for row in test_probs:
        row = np.asarray(row, float)
        sets.append(list(range(len(row))) if cq is None else [int(c) for c in np.flatnonzero(1 - row <= cq + 1e-12)])
    return {"reg_q": r(rq), "intervals": intervals, "cls_q": r(cq), "sets": sets}
`,
      explanation: md('Conformal prediction wraps any model and guarantees marginal coverage ≥ 1 − α assuming only exchangeability. The price of uncertainty shows up honestly: a weak model gets wide intervals and big label sets, and with too little calibration data q̂ is infinite.'),
      tests: [
        ex('Example', [3, 5, 2, 8, 6, 4, 7, 5, 9], [2.5, 5.5, 2.2, 7.0, 6.4, 3.1, 7.5, 4.0, 8.0], [10, 0], [[0.7, 0.2, 0.1], [0.1, 0.8, 0.1], [0.3, 0.3, 0.4], [0.6, 0.3, 0.1], [0.2, 0.2, 0.6]], [0, 1, 2, 1, 2], [[0.5, 0.4, 0.1], [0.05, 0.05, 0.9]], 0.2),
        hid('Too few calibration points', [1, 2], [1, 2], [5], [[0.9, 0.1]], [0], [[0.5, 0.5]], 0.1),
        hid('Perfect model', [1, 2, 3, 4], [1, 2, 3, 4], [7], [[1, 0], [0, 1], [1, 0], [0, 1]], [0, 1, 0, 1], [[0.6, 0.4]], 0.25),
        hid('Empty set possible', [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [1], [[0.9, 0.1], [0.95, 0.05], [0.9, 0.1], [0.92, 0.08], [0.97, 0.03]], [0, 0, 0, 0, 0], [[0.5, 0.5]], 0.5),
      ],
    }),

    mlai({
      ...X,
      id: 'xml-lambdarank-gradients',
      title: 'LambdaRank Gradients for One Query',
      topics: ['Recommender Systems', 'Optimization', 'Model Evaluation & Metrics'],
      patterns: ['Pairwise RankNet gradient scaled by |ΔNDCG| of swapping the pair'],
      domains: ['Search'],
      summary: 'Compute each document’s lambda from all mis-ordered-or-not pairs, weighted by NDCG impact.',
      description: md(
        'Current ranking: documents sorted by score descending (ties → lower index); positions start at 1. NDCG uses gain 2^rel − 1 and discount 1/log₂(1 + pos) over the full list; IDCG from labels sorted descending.',
        '',
        'For every pair (i, j) with rel_i > rel_j: ρ = 1/(1 + e^(sᵢ − sⱼ)); |ΔNDCG| = |(2^relᵢ − 2^relⱼ)·(1/log₂(1 + posᵢ) − 1/log₂(1 + posⱼ))| / IDCG; λᵢ += ρ·|ΔNDCG|, λⱼ −= ρ·|ΔNDCG|.',
        '',
        'Return `{"ndcg", "lambdas"}` (6 decimals). If IDCG = 0 every lambda is 0 and ndcg is 0.',
      ),
      hints: ['Compute positions once from the current scores; the swap’s effect only needs the two positions.'],
      signature: 'lambdarank(scores: list[float], rels: list[int]) -> dict',
      solution: code`import math
import numpy as np

def lambdarank(scores, rels):
    s, rel = np.asarray(scores, float), np.asarray(rels)
    n = len(s)
    order = sorted(range(n), key=lambda i: (-s[i], i))
    pos = np.empty(n, int)
    for p, i in enumerate(order, start=1):
        pos[i] = p
    disc = lambda p: 1 / math.log2(1 + p)
    gain = lambda r: 2 ** int(r) - 1
    dcg = sum(gain(rel[i]) * disc(pos[i]) for i in range(n))
    idcg = sum(gain(r) * disc(p) for p, r in enumerate(sorted(rel, reverse=True), start=1))
    lam = np.zeros(n)
    if idcg == 0:
        return {"ndcg": 0.0, "lambdas": lam.tolist()}
    for i in range(n):
        for j in range(n):
            if rel[i] > rel[j]:
                rho = 1 / (1 + math.exp(s[i] - s[j]))
                d = abs((gain(rel[i]) - gain(rel[j])) * (disc(pos[i]) - disc(pos[j]))) / idcg
                lam[i] += rho * d
                lam[j] -= rho * d
    return {"ndcg": round(dcg / idcg, 6), "lambdas": np.round(lam, 6).tolist()}
`,
      explanation: md('NDCG is flat almost everywhere, so it can’t be optimised by gradients directly. LambdaRank takes the smooth RankNet pairwise gradient and scales it by how much swapping the pair would change NDCG — pairs near the top matter most. LambdaMART (gradient-boosted trees on these lambdas) still powers much of production search.'),
      tests: [
        ex('Example', [0.5, 1.2, -0.3, 0.8], [2, 0, 1, 3]),
        hid('Already perfect', [3, 2, 1], [2, 1, 0]),
        hid('All irrelevant', [1, 2], [0, 0]),
        hid('Tied scores', [0, 0, 0], [1, 0, 2]),
      ],
    }),

    mlai({
      ...X,
      id: 'xml-layernorm-backward',
      title: 'LayerNorm Backward Pass by Hand',
      topics: ['Deep Learning (NumPy)', 'Optimization'],
      patterns: ['dx = (1/D)·σ⁻¹·(D·dx̂ − Σdx̂ − x̂·Σ(dx̂·x̂))'],
      domains: ['Deep learning'],
      summary: 'Gradients of LayerNorm w.r.t. input, γ and β — the derivation interviewers ask you to do on a whiteboard.',
      description: md(
        'Forward per row: μ = mean(x), σ² = var(x) (ddof=0), x̂ = (x − μ)/√(σ² + ε), y = γ·x̂ + β with ε = 1e−5. Given upstream dy (same shape as x), return `{"dx", "dgamma", "dbeta"}` (6 decimals).',
        '',
        'The hidden tests include rows where all values are equal (σ² = 0) and a large-magnitude row — the closed form must stay finite.',
      ),
      hints: ['dγ = Σ_rows dy·x̂; dβ = Σ_rows dy; dx̂ = dy·γ. Each row’s dx sums to zero.'],
      signature: 'layernorm_backward(x: list[list[float]], gamma: list[float], dy: list[list[float]]) -> dict',
      solution: code`import numpy as np

def layernorm_backward(x, gamma, dy):
    x, g, dy = np.asarray(x, float), np.asarray(gamma, float), np.asarray(dy, float)
    D = x.shape[1]
    mu = x.mean(axis=1, keepdims=True)
    inv = 1 / np.sqrt(x.var(axis=1, keepdims=True) + 1e-5)
    xh = (x - mu) * inv
    dxh = dy * g
    dx = inv / D * (D * dxh - dxh.sum(axis=1, keepdims=True) - xh * (dxh * xh).sum(axis=1, keepdims=True))
    r = lambda a: np.round(a, 6).tolist()
    return {"dx": r(dx), "dgamma": r((dy * xh).sum(axis=0)), "dbeta": r(dy.sum(axis=0))}
`,
      explanation: md('Because μ and σ depend on every element of the row, each input’s gradient picks up two correction terms that remove the gradient’s mean and its projection onto x̂. Getting these right (and checking with gradient checking) is the classic "derive backprop for a normalisation layer" exercise.'),
      tests: [
        ex('Example', [[1, 2, 3], [2, 0, -2]], [1, 0.5, 2], [[0.1, -0.2, 0.3], [1, 1, 1]]),
        hid('Constant row', [[4, 4, 4, 4]], [1, 1, 1, 1], [[1, 2, 3, 4]]),
        hid('Large magnitude', [[1000000, 1000001, 1000002]], [1, 1, 1], [[0, 0, 1]]),
        hid('Single row, gamma zero', [[1, 5]], [0, 0], [[3, -1]]),
      ],
    }),

    mlai({
      ...X,
      id: 'xml-product-quantization',
      title: 'Product Quantisation: Encode, Search with ADC, Measure Recall',
      topics: ['Retrieval & RAG', 'Clustering', 'Linear Algebra'],
      patterns: ['Per-subspace codebooks; distance table lookups'],
      domains: ['Vector search'],
      summary: 'Compress vectors into codes with given codebooks and rank them by asymmetric distance.',
      description: md(
        'Vectors have dimension D split into M equal contiguous subspaces. `codebooks[m]` holds K centroids for subspace m. Encode each database vector: per subspace, the index of the nearest centroid (squared Euclidean; ties → lower index). For each query, build the M × K table of squared distances between the query’s sub-vectors and the centroids; ADC distance to a database vector = Σₘ table[m][code[m]].',
        '',
        'Return `{"codes", "results"}` where each result is `{"adc_topk": ids by ADC (ties → lower id), "exact_topk": ids by exact squared distance (ties → lower id), "recall": |adc ∩ exact| / k}` (recall 4 decimals). If D is not divisible by M return `{"error": "D must be divisible by M"}`.',
      ),
      hints: ['ADC keeps the query un-quantised — more accurate than comparing two codes (symmetric distance).'],
      signature: 'pq_search(db: list[list[float]], queries: list[list[float]], codebooks: list, k: int) -> dict',
      solution: code`import numpy as np

def pq_search(db, queries, codebooks, k):
    X, Q = np.asarray(db, float), np.asarray(queries, float)
    M = len(codebooks)
    D = X.shape[1]
    if D % M:
        return {"error": "D must be divisible by M"}
    s = D // M
    C = [np.asarray(cb, float) for cb in codebooks]
    codes = np.zeros((len(X), M), int)
    for m in range(M):
        sub = X[:, m * s:(m + 1) * s]
        codes[:, m] = ((sub[:, None] - C[m][None]) ** 2).sum(-1).argmin(axis=1)
    results = []
    for q in Q:
        table = [((q[m * s:(m + 1) * s] - C[m]) ** 2).sum(axis=1) for m in range(M)]
        adc = np.array([sum(table[m][c[m]] for m in range(M)) for c in codes])
        exact = ((X - q) ** 2).sum(axis=1)
        top = lambda d: sorted(range(len(d)), key=lambda i: (round(float(d[i]), 9), i))[:k]
        a, e = top(adc), top(exact)
        results.append({"adc_topk": a, "exact_topk": e, "recall": round(len(set(a) & set(e)) / k, 4)})
    return {"codes": codes.tolist(), "results": results}
`,
      explanation: md('PQ stores each vector as M small integers instead of D floats (e.g. 8 bytes instead of 512) and ranks by table lookups. The cost is approximation error, measured as recall@k against exact search — the trade-off behind FAISS IVF-PQ indexes in large RAG systems.'),
      tests: [
        ex('Example', [[0, 0, 1, 1], [1, 1, 0, 0], [0.9, 1.1, 1, 0.9], [0.1, 0, 0, 0.2]], [[1, 1, 1, 1], [0, 0, 0, 0]], [[[0, 0], [1, 1]], [[0, 0], [1, 1]]], 2),
        hid('Bad split', [[1, 2, 3]], [[1, 2, 3]], [[[0, 0]], [[0]]], 1),
        hid('Coarse codebook hurts recall', [[0, 0], [0.4, 0], [3, 3], [3.4, 3]], [[0.35, 0]], [[[0], [3]], [[0], [3]]], 1),
        hid('Single subspace', [[1, 0], [0, 1], [1, 1]], [[0.9, 0.1]], [[[1, 0], [0, 1], [1, 1]]], 2),
      ],
    }),
  ],
};
