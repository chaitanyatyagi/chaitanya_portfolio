// ML & AI pack 04 — trees and ensembles (bias/variance of a tree vs a
// forest, boosting by hand, AdaBoost weights, information gain), and
// unsupervised learning (k-means++, silhouette, DBSCAN, single linkage,
// Gaussian-mixture EM, choosing PCA dimensions).
import { mlai, md, code, ex, hid, gfg, tag } from './define.js';

const T = ['Trees & Ensembles'];
const C = ['Clustering'];

export default {
  problems: [
    mlai({
      id: 'ml-tree-vs-forest',
      title: 'Decision Tree vs Random Forest: Where the Variance Goes',
      difficulty: 'Medium',
      topics: [...T, 'scikit-learn Workflows', 'Model Evaluation & Metrics'],
      patterns: ['Compare train/test gaps of a single deep tree and a bagged ensemble'],
      domains: ['General ML'],
      ...tag(gfg('amazon-applied-scientist', 'difference between a decision tree and a random forest')),
      summary: 'Fit both, report train and test accuracy, and the forest’s per-tree spread.',
      description: md('Fit `DecisionTreeClassifier(random_state=0)` and `RandomForestClassifier(n_estimators=25, random_state=0)` on the training data. Return `{"tree": [train_acc, test_acc], "forest": [train_acc, test_acc], "tree_accs": [min, max]}` (4 decimals) where tree_accs is the min and max test accuracy of the forest’s individual `estimators_`.'),
      hints: ['Individual forest trees were trained on bootstraps with feature subsampling; predict with `est.predict(X_test)` (they return class indices — map with `forest.classes_`).'],
      signature: 'tree_vs_forest(X: list[list[float]], y: list[int], X_test: list[list[float]], y_test: list[int]) -> dict',
      solution: code`import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.tree import DecisionTreeClassifier

def tree_vs_forest(X, y, X_test, y_test):
    X, y, T, yt = np.asarray(X, float), np.asarray(y), np.asarray(X_test, float), np.asarray(y_test)
    tree = DecisionTreeClassifier(random_state=0).fit(X, y)
    rf = RandomForestClassifier(n_estimators=25, random_state=0).fit(X, y)
    acc = lambda m, A, b: round(float((m.predict(A) == b).mean()), 4)
    each = [float((rf.classes_[e.predict(T).astype(int)] == yt).mean()) for e in rf.estimators_]
    return {"tree": [acc(tree, X, y), acc(tree, T, yt)], "forest": [acc(rf, X, y), acc(rf, T, yt)], "tree_accs": [round(min(each), 4), round(max(each), 4)]}
`,
      explanation: md('A fully grown tree has low bias and high variance — it memorises the training set. Averaging many decorrelated trees (bootstrap rows + random feature subsets) keeps the low bias and cuts variance; the spread of individual-tree test scores shows how unstable each one is alone.'),
      tests: [
        ex('Example', [[0.1, 1.2], [0.4, 0.8], [0.9, 1.9], [1.5, 0.3], [2.1, 2.5], [2.4, 0.9], [3.0, 1.4], [3.3, 2.8], [3.8, 0.2], [4.2, 1.7], [4.6, 2.2], [5.0, 0.6]], [0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 1, 1], [[0.5, 1.0], [2.0, 2.0], [3.5, 1.0], [4.8, 2.5]], [0, 1, 0, 1]),
        hid('Noisy labels', [[0], [1], [2], [3], [4], [5], [6], [7], [8], [9]], [0, 0, 1, 0, 0, 1, 1, 0, 1, 1], [[1.5], [4.5], [8.5]], [0, 0, 1]),
        hid('Perfectly separable', [[0, 0], [0, 1], [1, 0], [5, 5], [5, 6], [6, 5]], [0, 0, 0, 1, 1, 1], [[0.5, 0.5], [5.5, 5.5]], [0, 1]),
      ],
    }),

    mlai({
      id: 'ml-boosting-stumps',
      title: 'Gradient Boosting by Hand with Regression Stumps',
      difficulty: 'Hard',
      topics: [...T, 'ML from Scratch (NumPy)', 'Optimization'],
      patterns: ['Fit residuals; shrink by learning rate'],
      domains: ['General ML'],
      summary: 'Squared-error boosting: start from the mean, add learning-rate-scaled stumps fitted to residuals.',
      description: md('1-D input. F₀ = mean(y). Each round: residuals r = y − F; choose the stump threshold t (midpoints between consecutive distinct x) minimising squared error of predicting mean(r) on each side (x ≤ t left; ties → lower t); F += lr · stump(x). Return `{"train_mse": [after each round], "pred": F at x_test after all rounds}` (4 decimals). If all x are equal, the stump predicts mean(r) everywhere.'),
      hints: ['Each round is the same best-split search as CART regression, applied to the current residuals.'],
      signature: 'boost(x: list[float], y: list[float], x_test: list[float], rounds: int, lr: float) -> dict',
      solution: code`import numpy as np

def _stump(x, r):
    vals = np.unique(x)
    best = (np.inf, None, r.mean(), r.mean())
    for t in (vals[:-1] + vals[1:]) / 2:
        L, R = r[x <= t], r[x > t]
        sse = ((L - L.mean()) ** 2).sum() + ((R - R.mean()) ** 2).sum()
        if sse < best[0] - 1e-12:
            best = (sse, t, L.mean(), R.mean())
    return best[1:]

def boost(x, y, x_test, rounds, lr):
    x, y, xt = (np.asarray(v, float) for v in (x, y, x_test))
    F, Ft = np.full(len(y), y.mean()), np.full(len(xt), y.mean())
    mses = []
    for _ in range(rounds):
        t, lv, rv = _stump(x, y - F)
        f = lambda z: np.full(len(z), lv) if t is None else np.where(z <= t, lv, rv)
        F += lr * f(x)
        Ft += lr * f(xt)
        mses.append(round(float(((y - F) ** 2).mean()), 4))
    return {"train_mse": mses, "pred": np.round(Ft, 4).tolist()}
`,
      explanation: md('For squared loss the negative gradient is the residual, so "fit a weak learner to the residuals and take a small step" is gradient descent in function space. A small learning rate needs more rounds but generalises better.'),
      tests: [
        ex('Example', [1, 2, 3, 4, 5, 6], [1.0, 1.2, 2.9, 3.1, 5.2, 4.8], [1.5, 3.5, 6.5], 3, 0.5),
        hid('Constant x', [2, 2, 2], [1, 2, 3], [2], 2, 1.0),
        hid('Learning rate one', [0, 1, 2, 3], [0, 0, 10, 10], [0.5, 2.5], 1, 1.0),
      ],
    }),

    mlai({
      id: 'ml-adaboost-round',
      title: 'AdaBoost: Learner Weight and Sample Re-Weighting',
      difficulty: 'Medium',
      topics: [...T, 'ML from Scratch (NumPy)'],
      patterns: ['α = ½ ln((1 − ε)/ε); w ← w·exp(−α·y·h)'],
      domains: ['General ML'],
      summary: 'Run AdaBoost rounds with given weak-learner predictions; return α’s and final weights.',
      description: md('Labels and weak-learner predictions are ±1. Start with uniform weights. For each round’s predictions h (in order): ε = Σ w over mistakes; clip ε to [1e−10, 1 − 1e−10]; α = ½·ln((1 − ε)/ε); w ← w·exp(−α·y·h), then normalise. Return `{"alphas", "weights", "final_pred"}` (4 decimals) where final_pred = sign(Σ α·h) (0 counts as +1).'),
      hints: ['A learner with ε > 0.5 gets a negative α — its predictions are flipped, not ignored.'],
      signature: 'adaboost(y: list[int], rounds: list[list[int]]) -> dict',
      solution: code`import numpy as np

def adaboost(y, rounds):
    y = np.asarray(y, float)
    w = np.full(len(y), 1 / len(y))
    alphas, score = [], np.zeros(len(y))
    for h in rounds:
        h = np.asarray(h, float)
        eps = float(np.clip(w[h != y].sum(), 1e-10, 1 - 1e-10))
        a = 0.5 * np.log((1 - eps) / eps)
        w = w * np.exp(-a * y * h)
        w /= w.sum()
        alphas.append(round(float(a), 4))
        score += a * h
    return {"alphas": alphas, "weights": np.round(w, 4).tolist(), "final_pred": np.where(score >= 0, 1, -1).tolist()}
`,
      explanation: md('Each round up-weights the examples the ensemble still gets wrong, so the next learner focuses on them; α gives accurate learners more say. A perfect learner would get infinite α — hence the clip.'),
      tests: [
        ex('Example', [1, 1, -1, -1, 1], [[1, 1, -1, 1, -1], [1, -1, -1, -1, 1], [-1, 1, -1, -1, 1]]),
        hid('Perfect learner', [1, -1, 1], [[1, -1, 1]]),
        hid('Worse than chance', [1, 1, 1, -1], [[-1, -1, 1, 1]]),
      ],
    }),

    mlai({
      id: 'ml-information-gain',
      title: 'Entropy, Information Gain and Gain Ratio',
      difficulty: 'Easy',
      topics: [...T, 'ML from Scratch (NumPy)'],
      patterns: ['H(Y) − Σ p(v)·H(Y | v)'],
      domains: ['General ML'],
      summary: 'Score categorical features for an ID3/C4.5 split and see why gain ratio exists.',
      description: md('`features` is `{name: [values]}` (categorical), `y` the class labels. For each feature return `[name, info_gain, gain_ratio]` (entropy in bits, 4 decimals; gain_ratio = gain / split_info, 0 when split_info is 0), sorted by info_gain descending (ties → name).'),
      hints: ['split_info is the entropy of the feature’s own value distribution — large for ID-like features.'],
      signature: 'info_gain(features: dict, y: list) -> list',
      solution: code`import math
from collections import Counter

def _H(vals):
    n = len(vals)
    return -sum(c / n * math.log2(c / n) for c in Counter(vals).values())

def info_gain(features, y):
    base, n, out = _H(y), len(y), []
    for name, col in features.items():
        cond = 0.0
        for v in set(col):
            sub = [t for t, c in zip(y, col) if c == v]
            cond += len(sub) / n * _H(sub)
        g, si = base - cond, _H(col)
        out.append([name, round(g, 4), round(g / si, 4) if si > 0 else 0.0])
    return sorted(out, key=lambda r: (-r[1], r[0]))
`,
      explanation: md('Information gain favours features with many distinct values — a user id perfectly "explains" the label and generalises not at all. C4.5’s gain ratio divides by the split’s own entropy to penalise that.'),
      tests: [
        ex('Example', { outlook: ['sun', 'sun', 'cloud', 'rain', 'rain', 'rain', 'cloud', 'sun'], windy: ['n', 'y', 'n', 'n', 'n', 'y', 'y', 'n'], id: ['1', '2', '3', '4', '5', '6', '7', '8'] }, ['no', 'no', 'yes', 'yes', 'yes', 'no', 'yes', 'no']),
        hid('Constant feature', { c: ['a', 'a', 'a'] }, [1, 0, 1]),
        hid('Pure labels', { f: ['x', 'y'] }, [1, 1]),
      ],
    }),

    mlai({
      id: 'ml-kmeans-plus-plus',
      title: 'k-means++ Initialisation with a Seeded Generator',
      difficulty: 'Medium',
      topics: [...C, 'Probability & Statistics'],
      patterns: ['Sample next centre ∝ D(x)²'],
      domains: ['General ML'],
      summary: 'Choose k initial centres: first uniformly, then proportional to squared distance to the nearest centre.',
      description: md('Using `rng = np.random.default_rng(seed)`: first centre index = `rng.integers(n)`; each next centre index = `rng.choice(n, p=D² / ΣD²)` where D is each point’s distance to its nearest chosen centre. Return the chosen indices. If all D² are 0 (duplicates), pick the next index with `rng.integers(n)`.'),
      hints: ['Already-chosen points have D = 0, so they can’t be picked again unless every D is 0.'],
      signature: 'kmeans_pp(X: list[list[float]], k: int, seed: int) -> list[int]',
      solution: code`import numpy as np

def kmeans_pp(X, k, seed):
    X = np.asarray(X, float)
    rng = np.random.default_rng(seed)
    n = len(X)
    idx = [int(rng.integers(n))]
    d2 = ((X - X[idx[0]]) ** 2).sum(axis=1)
    while len(idx) < k:
        s = d2.sum()
        nxt = int(rng.integers(n)) if s == 0 else int(rng.choice(n, p=d2 / s))
        idx.append(nxt)
        d2 = np.minimum(d2, ((X - X[nxt]) ** 2).sum(axis=1))
    return idx
`,
      explanation: md('Spreading initial centres out makes Lloyd’s algorithm converge faster and to better optima, with an O(log k) approximation guarantee. Seeding the generator makes the "random" init reproducible — essential when comparing runs.'),
      tests: [
        ex('Example', [[0, 0], [0.5, 0.2], [10, 10], [10.2, 9.8], [20, 0], [19.5, 0.4]], 3, 0),
        hid('Duplicates only', [[1, 1], [1, 1], [1, 1]], 2, 5),
        hid('k equals one', [[3], [4]], 1, 7),
      ],
    }),

    mlai({
      id: 'ml-silhouette-pick-k',
      title: 'Silhouette Score by Hand — Pick the Best Clustering',
      difficulty: 'Medium',
      topics: [...C, 'Model Evaluation & Metrics'],
      patterns: ['s = (b − a) / max(a, b)'],
      domains: ['General ML'],
      summary: 'Compute mean silhouette for several candidate labelings and choose the best.',
      description: md('For each labeling (same points) compute the mean silhouette with Euclidean distance: a = mean distance to other points in the same cluster, b = lowest mean distance to another cluster; s = (b − a)/max(a, b), and s = 0 for points in singleton clusters. A labeling with a single cluster scores null. Return `[scores, best_index]` (4 decimals; ties → lower index).'),
      hints: ['Precompute the full distance matrix once; `sklearn.metrics.silhouette_score` should agree.'],
      signature: 'silhouettes(X: list[list[float]], labelings: list[list[int]]) -> list',
      solution: code`import numpy as np

def _sil(D, lab):
    lab = np.asarray(lab)
    ks = np.unique(lab)
    if len(ks) < 2:
        return None
    s = []
    for i in range(len(lab)):
        same = (lab == lab[i])
        if same.sum() == 1:
            s.append(0.0)
            continue
        a = D[i, same].sum() / (same.sum() - 1)
        b = min(D[i, lab == k].mean() for k in ks if k != lab[i])
        s.append((b - a) / max(a, b) if max(a, b) > 0 else 0.0)
    return round(float(np.mean(s)), 4)

def silhouettes(X, labelings):
    X = np.asarray(X, float)
    D = np.sqrt(((X[:, None] - X[None]) ** 2).sum(-1))
    scores = [_sil(D, l) for l in labelings]
    valid = [(s, i) for i, s in enumerate(scores) if s is not None]
    best = max(valid, key=lambda t: (t[0], -t[1]))[1] if valid else None
    return [scores, best]
`,
      explanation: md('Silhouette needs no ground truth: it rewards tight, well-separated clusters and ranges from −1 (wrong cluster) to 1. It is a common way to choose k, more principled than eyeballing an elbow.'),
      tests: [
        ex('Example', [[0, 0], [0, 1], [1, 0], [8, 8], [8, 9], [9, 8], [4, 4]], [[0, 0, 0, 1, 1, 1, 1], [0, 0, 0, 1, 1, 1, 2], [0, 0, 0, 0, 0, 0, 0]]),
        hid('Singleton clusters', [[0], [5], [10]], [[0, 1, 2], [0, 0, 1]]),
        hid('All single cluster', [[1], [2]], [[3, 3]]),
      ],
    }),

    mlai({
      id: 'ml-dbscan',
      title: 'DBSCAN: Core Points, Border Points and Noise',
      difficulty: 'Hard',
      topics: [...C, 'ML from Scratch (NumPy)'],
      patterns: ['Expand clusters from core points via a queue'],
      domains: ['Geospatial'],
      summary: 'Implement DBSCAN with deterministic cluster numbering; noise is −1.',
      description: md('A point is **core** if at least `min_samples` points (including itself) lie within distance ≤ `eps`. Visit points in index order; an unvisited core point starts a new cluster (numbered 0, 1, …) that grows breadth-first through neighbours — every neighbour joins the cluster, but only core neighbours expand it. Points not reached are noise (−1). A border point reachable from two clusters belongs to the first that reaches it. Return the labels.'),
      hints: ['Compute all neighbourhoods first; use a deque for the frontier.'],
      signature: 'dbscan(X: list[list[float]], eps: float, min_samples: int) -> list[int]',
      solution: code`import numpy as np
from collections import deque

def dbscan(X, eps, min_samples):
    X = np.asarray(X, float)
    n = len(X)
    D = np.sqrt(((X[:, None] - X[None]) ** 2).sum(-1))
    nbrs = [np.flatnonzero(D[i] <= eps + 1e-12) for i in range(n)]
    core = [len(v) >= min_samples for v in nbrs]
    labels, cid = [-1] * n, 0
    for i in range(n):
        if labels[i] != -1 or not core[i]:
            continue
        labels[i] = cid
        q = deque([i])
        while q:
            p = q.popleft()
            if not core[p]:
                continue
            for j in nbrs[p]:
                if labels[j] == -1:
                    labels[j] = cid
                    q.append(j)
        cid += 1
    return labels
`,
      explanation: md('DBSCAN finds arbitrarily shaped clusters and labels outliers without choosing k — but needs eps tuned to the data’s density and struggles when densities vary (HDBSCAN fixes that). Border-point assignment is order-dependent, which is why numbering rules matter.'),
      tests: [
        ex('Example', [[0, 0], [0, 1], [1, 0], [1, 1], [5, 5], [5, 6], [6, 5], [20, 20], [2, 1]], 1.5, 3),
        hid('All noise', [[0], [10], [20]], 1, 2),
        hid('Chain through cores', [[0], [1], [2], [3], [4], [10]], 1, 2),
        hid('Shared border point', [[1.4], [1.5], [1.6], [1.7], [1.8], [1.0], [0.2], [0.3], [0.4], [0.5], [0.6]], 0.4, 4),
      ],
    }),

    mlai({
      id: 'ml-single-linkage',
      title: 'Agglomerative Clustering (Single Linkage) and the Dendrogram Cut',
      difficulty: 'Hard',
      topics: [...C, 'ML from Scratch (NumPy)'],
      patterns: ['Repeatedly merge the closest pair of clusters'],
      domains: ['General ML'],
      summary: 'Record the merge sequence and cut the hierarchy into k clusters.',
      description: md('Start with singletons. Repeatedly merge the two clusters with the smallest single-linkage distance (min pairwise Euclidean distance); ties → the pair whose smallest member indices are lexicographically smallest. Return `[merges, labels]`: merges as `[min_index_a, min_index_b, distance]` (a < b, distance 4 decimals) for all n − 1 merges, and labels after stopping at `k` clusters, numbered by each cluster’s smallest point index order (the cluster containing point 0 is 0, …).'),
      hints: ['Single linkage is the minimum spanning tree in disguise (Kruskal order).'],
      signature: 'single_linkage(X: list[list[float]], k: int) -> list',
      solution: code`import numpy as np

def single_linkage(X, k):
    X = np.asarray(X, float)
    n = len(X)
    D = np.sqrt(((X[:, None] - X[None]) ** 2).sum(-1))
    clusters = [[i] for i in range(n)]
    merges, labels = [], None
    while len(clusters) > 1:
        if len(clusters) == k:
            labels = [0] * n
            for c_id, c in enumerate(sorted(clusters, key=min)):
                for i in c:
                    labels[i] = c_id
        best = None
        for a in range(len(clusters)):
            for b in range(a + 1, len(clusters)):
                d = D[np.ix_(clusters[a], clusters[b])].min()
                key = (round(d, 12), sorted([min(clusters[a]), min(clusters[b])]))
                if best is None or key < best[0]:
                    best = (key, a, b, d)
        _, a, b, d = best
        ma, mb = sorted([min(clusters[a]), min(clusters[b])])
        merges.append([ma, mb, round(float(d), 4)])
        clusters[a] = clusters[a] + clusters[b]
        del clusters[b]
    if labels is None:
        labels = [0] * n
    return [merges, labels]
`,
      explanation: md('The merge heights form the dendrogram; cutting it at k clusters (or at a distance) gives a flat clustering with no re-fitting. Single linkage chains through bridges of close points — complete and Ward linkage trade that for compact clusters.'),
      tests: [
        ex('Example', [[0, 0], [0, 1], [5, 5], [5, 6.5], [10, 0]], 2),
        hid('Chaining', [[0], [1], [2], [3], [10]], 2),
        hid('k equals n', [[0], [3], [7]], 3),
      ],
    }),

    mlai({
      id: 'ml-gmm-em-step',
      title: 'One EM Iteration for a 1-D Gaussian Mixture',
      difficulty: 'Hard',
      topics: [...C, 'Probability & Statistics', 'Optimization'],
      patterns: ['E-step responsibilities, M-step weighted MLE'],
      domains: ['General ML'],
      summary: 'Compute responsibilities, update weights/means/variances, and the log-likelihood before and after.',
      description: md('Given 1-D data and K components (`weights`, `means`, `variances`), do `steps` EM iterations. E-step: rₙₖ ∝ πₖ·N(xₙ; μₖ, σ²ₖ). M-step: πₖ = mean r; μₖ = Σrx/Σr; σ²ₖ = Σr(x − μₖ)²/Σr + 1e−6. Return `{"weights", "means", "variances", "loglik": [before, after]}` (4 decimals); log-likelihood = Σ log Σₖ πₖN(xₙ). Compute responsibilities in log space.'),
      hints: ['`scipy.stats.norm.logpdf` and `scipy.special.logsumexp`. EM never decreases the log-likelihood.'],
      signature: 'gmm_em(x: list[float], weights: list[float], means: list[float], variances: list[float], steps: int) -> dict',
      solution: code`import numpy as np
from scipy.special import logsumexp
from scipy.stats import norm

def _ll(x, w, m, v):
    L = np.log(w) + norm.logpdf(x[:, None], m, np.sqrt(v))
    return L, logsumexp(L, axis=1)

def gmm_em(x, weights, means, variances, steps):
    x = np.asarray(x, float)
    w, m, v = (np.asarray(a, float) for a in (weights, means, variances))
    _, tot = _ll(x, w, m, v)
    before = tot.sum()
    for _ in range(steps):
        L, tot = _ll(x, w, m, v)
        r = np.exp(L - tot[:, None])
        nk = r.sum(axis=0)
        w = nk / len(x)
        m = (r * x[:, None]).sum(axis=0) / nk
        v = (r * (x[:, None] - m) ** 2).sum(axis=0) / nk + 1e-6
    after = _ll(x, w, m, v)[1].sum()
    rr = lambda a: np.round(a, 4).tolist()
    return {"weights": rr(w), "means": rr(m), "variances": rr(v), "loglik": [round(float(before), 4), round(float(after), 4)]}
`,
      explanation: md('k-means is the hard-assignment, equal-variance limit of a GMM. EM alternates soft assignment and weighted fitting and monotonically increases likelihood; the variance floor stops a component collapsing onto a single point (infinite likelihood).'),
      tests: [
        ex('Example', [1.0, 1.3, 0.7, 1.1, 4.8, 5.2, 5.0, 4.6, 5.5], [0.5, 0.5], [0, 6], [1, 1], 1),
        hid('Several steps', [-2.1, -1.9, -2.3, 2.0, 2.2, 1.8, 2.1], [0.3, 0.7], [-1, 1], [2, 2], 10),
        hid('Single component', [1, 2, 3], [1], [0], [1], 1),
      ],
    }),

    mlai({
      id: 'ml-pca-choose-k',
      title: 'How Many Principal Components? Variance Target and Reconstruction Error',
      difficulty: 'Medium',
      topics: ['Dimensionality Reduction', 'Linear Algebra'],
      patterns: ['Cumulative explained variance; project and reconstruct'],
      domains: ['General ML'],
      summary: 'Standardise, find the smallest k reaching a variance target, and measure reconstruction error.',
      description: md('Standardise columns (ddof=0; constant columns stay 0). Using eigenvalues of the covariance of the standardised data (via SVD), return `{"cum_ratio", "k", "recon_mse"}`: cumulative explained-variance ratios (4 decimals), the smallest k with cumulative ratio ≥ `target`, and the mean squared reconstruction error (in standardised units) when keeping k components (4 decimals).'),
      hints: ['Reconstruction: Z_k = Xs·V_kᵀ, X̂ = Z_k·V_k. The error equals the discarded variance share times the number of features, per row.'],
      signature: 'choose_k(X: list[list[float]], target: float) -> dict',
      solution: code`import numpy as np

def choose_k(X, target):
    X = np.asarray(X, float)
    sd = X.std(axis=0)
    Xs = (X - X.mean(axis=0)) / np.where(sd == 0, 1, sd)
    _, S, Vt = np.linalg.svd(Xs, full_matrices=False)
    var = S ** 2
    cum = np.cumsum(var) / var.sum()
    k = int(np.searchsorted(cum, target - 1e-12) + 1)
    V = Vt[:k]
    recon = Xs @ V.T @ V
    return {"cum_ratio": np.round(cum, 4).tolist(), "k": k, "recon_mse": round(float(((Xs - recon) ** 2).mean()), 4)}
`,
      explanation: md('Standardising first stops large-unit features from dominating the components. The variance target (e.g. 95%) is a common rule; reconstruction error makes the trade-off concrete — what you lose by compressing.'),
      tests: [
        ex('Example', [[2.5, 2.4, 0.5], [0.5, 0.7, 1.9], [2.2, 2.9, 0.7], [1.9, 2.2, 1.1], [3.1, 3.0, 0.2], [2.3, 2.7, 0.6], [2.0, 1.6, 1.2], [1.0, 1.1, 1.6]], 0.95),
        hid('Low target', [[1, 2], [2, 1], [3, 4], [4, 3]], 0.5),
        hid('Constant column', [[1, 5], [2, 5], [3, 5]], 0.99),
      ],
    }),
  ],
};
