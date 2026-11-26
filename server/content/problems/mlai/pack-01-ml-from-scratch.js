// ML & AI pack 01 — classic models from scratch in NumPy: the "implement it
// without sklearn" round. Deterministic inputs (fixed inits, fixed
// iteration counts) so every answer is reproducible to 4 decimals.
import { mlai, md, code, ex, hid, gfg, tag } from './define.js';

const S = ['ML from Scratch (NumPy)'];

export default {
  problems: [
    mlai({
      id: 'ml-linreg-gradient-descent',
      title: 'Linear Regression with Batch Gradient Descent',
      difficulty: 'Medium',
      topics: [...S, 'Regression Models', 'Optimization'],
      patterns: ['Vectorised MSE gradient'],
      domains: ['General ML'],
      ...tag(gfg('amazon-ml-intern', 'implement linear regression from scratch')),
      summary: 'Fit weights and bias by gradient descent and compare with the closed-form solution.',
      description: md('Start from zero weights and bias. For `epochs` iterations update with the gradient of MSE = mean((Xw + b − y)²): `w -= lr · (2/n)·Xᵀ(Xw + b − y)`, `b -= lr · (2/n)·Σ(Xw + b − y)`. Return `{"w", "b", "mse", "closed_form_w", "closed_form_b"}` (4 decimals), where the closed form solves least squares with an intercept.'),
      hints: ['Keep everything as matrix ops; append a column of ones for `np.linalg.lstsq`.'],
      signature: 'linreg_gd(X: list[list[float]], y: list[float], lr: float, epochs: int) -> dict',
      solution: code`import numpy as np

def linreg_gd(X, y, lr, epochs):
    X, y = np.asarray(X, float), np.asarray(y, float)
    n, d = X.shape
    w, b = np.zeros(d), 0.0
    for _ in range(epochs):
        err = X @ w + b - y
        w -= lr * 2 / n * (X.T @ err)
        b -= lr * 2 / n * err.sum()
    mse = float(np.mean((X @ w + b - y) ** 2))
    coef = np.linalg.lstsq(np.column_stack([X, np.ones(n)]), y, rcond=None)[0]
    r = lambda v: np.round(v, 4).tolist()
    return {"w": r(w), "b": round(float(b), 4), "mse": round(mse, 4), "closed_form_w": r(coef[:-1]), "closed_form_b": round(float(coef[-1]), 4)}
`,
      explanation: md('Gradient descent converges to the least-squares solution when the learning rate is small enough relative to the curvature (the largest eigenvalue of XᵀX/n). Unscaled features make that curvature uneven and convergence slow — the reason we standardise first.'),
      tests: [
        ex('Example', [[1], [2], [3], [4]], [3, 5, 7, 9], 0.05, 2000),
        hid('Two features', [[1, 2], [2, 0], [3, 1], [4, 3], [5, 2]], [7, 5, 9, 15, 14], 0.02, 5000),
        hid('Too few epochs', [[0], [1], [2]], [1, 3, 5], 0.1, 5),
      ],
    }),

    mlai({
      id: 'ml-logreg-from-scratch',
      title: 'Logistic Regression: Sigmoid, Log Loss and Gradient Steps',
      difficulty: 'Medium',
      topics: [...S, 'Classification Models', 'Optimization'],
      patterns: ['Gradient of binary cross-entropy = Xᵀ(σ(Xw) − y)/n'],
      domains: ['General ML'],
      summary: 'Train with gradient descent and L2 penalty; return weights, loss and predictions.',
      description: md('Zero init; for `epochs` iterations: p = σ(Xw + b), `w -= lr·(Xᵀ(p − y)/n + lam·w)`, `b -= lr·mean(p − y)` (bias not regularised). Return `{"w", "b", "loss", "pred"}` — loss is mean binary cross-entropy (probabilities clipped to [1e−12, 1 − 1e−12]) plus (lam/2)·‖w‖², pred are 0/1 at threshold 0.5. Numbers to 4 decimals. Use a numerically stable sigmoid.'),
      hints: ['Stable sigmoid: for z ≥ 0 use 1/(1+e^−z), else e^z/(1+e^z) — or `scipy.special.expit`.'],
      signature: 'logreg(X: list[list[float]], y: list[int], lr: float, epochs: int, lam: float) -> dict',
      solution: code`import numpy as np
from scipy.special import expit

def logreg(X, y, lr, epochs, lam):
    X, y = np.asarray(X, float), np.asarray(y, float)
    n, d = X.shape
    w, b = np.zeros(d), 0.0
    for _ in range(epochs):
        p = expit(X @ w + b)
        w -= lr * (X.T @ (p - y) / n + lam * w)
        b -= lr * (p - y).mean()
    p = np.clip(expit(X @ w + b), 1e-12, 1 - 1e-12)
    loss = -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)) + lam / 2 * w @ w
    return {"w": np.round(w, 4).tolist(), "b": round(float(b), 4), "loss": round(float(loss), 4), "pred": (p >= 0.5).astype(int).tolist()}
`,
      explanation: md('Cross-entropy with a sigmoid has the same tidy gradient shape as linear regression — residual times input. Without L2, separable data drives weights to infinity; the penalty keeps them finite and the loss well-defined.'),
      tests: [
        ex('Example', [[0.5, 1.0], [1.5, 2.0], [3.0, 0.5], [2.0, 3.0], [4.0, 1.0], [0.2, 0.4]], [0, 0, 1, 1, 1, 0], 0.5, 500, 0.01),
        hid('Separable with penalty', [[-2], [-1], [1], [2]], [0, 0, 1, 1], 1.0, 1000, 0.1),
        hid('Extreme logits stay finite', [[100], [-100]], [1, 0], 0.1, 50, 0),
      ],
    }),

    mlai({
      id: 'ml-kmeans-lloyd',
      title: 'k-Means (Lloyd’s Algorithm) with Given Initial Centroids',
      difficulty: 'Medium',
      topics: [...S, 'Clustering'],
      patterns: ['Assign → update until assignments stop changing'],
      domains: ['General ML'],
      ...tag(gfg('amazon-ml-intern', 'implement k-means clustering from scratch'), gfg('amazon-applied-scientist', 'explain and implement k-means')),
      summary: 'Iterate assignments and centroid updates; handle empty clusters and ties deterministically.',
      description: md('Start from `init` centroids. Repeat: assign each point to the nearest centroid (squared Euclidean; ties → lower index); recompute each centroid as the mean of its points — an empty cluster keeps its previous centroid. Stop when assignments don’t change or after `max_iter` iterations. Return `{"labels", "centroids" (4 decimals), "inertia" (4 decimals), "iterations"}` where iterations counts assignment passes performed.'),
      hints: ['Distances for all pairs at once: `((X[:, None, :] - C[None]) ** 2).sum(-1)`; `argmin` breaks ties by lowest index.'],
      signature: 'kmeans(X: list[list[float]], init: list[list[float]], max_iter: int) -> dict',
      solution: code`import numpy as np

def kmeans(X, init, max_iter):
    X, C = np.asarray(X, float), np.asarray(init, float).copy()
    labels, it = None, 0
    for it in range(1, max_iter + 1):
        new = ((X[:, None, :] - C[None]) ** 2).sum(-1).argmin(axis=1)
        if labels is not None and np.array_equal(new, labels):
            break
        labels = new
        for k in range(len(C)):
            if (labels == k).any():
                C[k] = X[labels == k].mean(axis=0)
    inertia = float(((X - C[labels]) ** 2).sum())
    return {"labels": labels.tolist(), "centroids": np.round(C, 4).tolist(), "inertia": round(inertia, 4), "iterations": it}
`,
      explanation: md('Each step can only lower inertia, so Lloyd’s algorithm converges — to a local optimum that depends on initialisation (hence k-means++ and multiple restarts). Interviewers probe empty clusters, ties and stopping criteria.'),
      tests: [
        ex('Example', [[1, 1], [1.5, 2], [3, 4], [5, 7], [3.5, 5], [4.5, 5], [3.5, 4.5]], [[1, 1], [5, 7]], 100),
        hid('Empty cluster keeps centroid', [[0, 0], [0, 1], [1, 0]], [[0, 0], [10, 10]], 10),
        hid('Iteration cap', [[0], [1], [9], [10], [20]], [[0], [1]], 1),
      ],
    }),

    mlai({
      id: 'ml-knn-classifier',
      title: 'k-Nearest Neighbours with Distance-Weighted Votes',
      difficulty: 'Easy',
      topics: [...S, 'Classification Models'],
      patterns: ['Broadcast distances, argsort, weighted vote'],
      domains: ['General ML'],
      summary: 'Classify test points by the k nearest training points, uniform or 1/d weighting.',
      description: md('For each test point find the `k` nearest training points (Euclidean; ties in distance → lower training index). With `weights="uniform"` each neighbour votes 1; with `"distance"` it votes 1/d, and an exact match (d = 0) wins outright for its label. Ties in the vote → smallest label. Return predicted labels.'),
      hints: ['`np.argsort(d, kind="stable")` keeps lower indices first on equal distances.'],
      signature: 'knn(train_X: list[list[float]], train_y: list[int], test_X: list[list[float]], k: int, weights: str) -> list[int]',
      solution: code`import numpy as np

def knn(train_X, train_y, test_X, k, weights):
    A, y = np.asarray(train_X, float), np.asarray(train_y)
    out = []
    for q in np.asarray(test_X, float):
        d = np.sqrt(((A - q) ** 2).sum(axis=1))
        idx = np.argsort(d, kind="stable")[:k]
        if weights == "distance" and (d[idx] == 0).any():
            out.append(int(min(y[idx][d[idx] == 0])))
            continue
        votes = {}
        for i in idx:
            votes[int(y[i])] = votes.get(int(y[i]), 0) + (1.0 if weights == "uniform" else 1 / d[i])
        best = max(votes.values())
        out.append(min(l for l, v in votes.items() if abs(v - best) < 1e-12))
    return out
`,
      explanation: md('KNN has no training step — all the work is at prediction time, which is why it needs indexes (KD-trees, ANN) at scale. Distance weighting reduces the influence of far neighbours when k is large; features must be on comparable scales.'),
      tests: [
        ex('Example', [[0, 0], [1, 0], [0, 1], [5, 5], [6, 5], [5, 6]], [0, 0, 0, 1, 1, 1], [[0.5, 0.5], [5.5, 5.5], [3, 3]], 3, 'uniform'),
        hid('Distance weighting flips the vote', [[0], [4], [5]], [0, 1, 1], [[1]], 3, 'distance'),
        hid('Exact match', [[1, 1], [1, 1], [2, 2]], [3, 2, 2], [[1, 1]], 3, 'distance'),
      ],
    }),

    mlai({
      id: 'ml-gaussian-naive-bayes',
      title: 'Gaussian Naive Bayes in Log Space',
      difficulty: 'Medium',
      topics: [...S, 'Classification Models'],
      patterns: ['Per-class means/variances, log-likelihood sum'],
      domains: ['General ML'],
      summary: 'Fit class priors and per-feature Gaussians; predict with log probabilities and variance smoothing.',
      description: md('Fit per class: prior = class frequency, mean and variance (ddof=0) per feature, adding `eps = 1e-9 × max feature variance` (over all training data) to every variance. Predict argmax of log prior + Σ log N(x; μ, σ²). Return `{"classes", "pred", "proba"}` where proba are normalised posteriors per test row (4 decimals, classes sorted).'),
      hints: ['log N = −½ log(2πσ²) − (x − μ)²/(2σ²); normalise with log-sum-exp.'],
      signature: 'gnb(X: list[list[float]], y: list[int], test: list[list[float]]) -> dict',
      solution: code`import numpy as np
from scipy.special import logsumexp

def gnb(X, y, test):
    X, y, T = np.asarray(X, float), np.asarray(y), np.asarray(test, float)
    classes = np.unique(y)
    eps = 1e-9 * X.var(axis=0).max()
    logp = []
    for c in classes:
        Xc = X[y == c]
        mu, var = Xc.mean(axis=0), Xc.var(axis=0) + eps
        ll = -0.5 * np.log(2 * np.pi * var) - (T - mu) ** 2 / (2 * var)
        logp.append(np.log(len(Xc) / len(X)) + ll.sum(axis=1))
    L = np.array(logp).T
    proba = np.exp(L - logsumexp(L, axis=1, keepdims=True))
    return {"classes": classes.tolist(), "pred": classes[L.argmax(axis=1)].tolist(), "proba": np.round(proba, 4).tolist()}
`,
      explanation: md('Multiplying many small densities underflows to 0 — summing logs doesn’t. The "naive" independence assumption is usually wrong but the argmax is often still right, which is why NB is a strong fast baseline (and matches `sklearn.naive_bayes.GaussianNB`).'),
      tests: [
        ex('Example', [[1.0, 2.1], [1.8, 1.5], [0.4, 2.6], [3.0, 4.2], [2.4, 3.1], [3.5, 4.6]], [0, 0, 0, 1, 1, 1], [[1.1, 2.0], [3.1, 4.1], [2.0, 2.9]]),
        hid('Unequal priors', [[0], [0.2], [0.1], [0.3], [2]], [0, 0, 0, 0, 1], [[1.2]]),
        hid('Constant feature in a class', [[1, 5], [1, 6], [2, 5], [3, 9]], [0, 0, 1, 1], [[1, 5.5], [2.5, 7]]),
      ],
    }),

    mlai({
      id: 'ml-best-split-gini',
      title: 'Find the Best Decision-Tree Split (Gini Impurity)',
      difficulty: 'Medium',
      topics: [...S, 'Trees & Ensembles'],
      patterns: ['Sort per feature, scan thresholds, weighted impurity'],
      domains: ['General ML'],
      summary: 'The core of CART: best feature and threshold by weighted Gini decrease.',
      description: md('For each feature consider thresholds at midpoints between consecutive distinct sorted values; a split sends `x ≤ t` left. Return `[feature, threshold, gain]` maximising gain = Gini(parent) − weighted Gini(children) (4 decimals). Ties → lower feature, then lower threshold. If no split has gain > 0 return `null`.'),
      hints: ['Gini = 1 − Σ pₖ². Midpoints avoid thresholds that sit exactly on a data point.'],
      signature: 'best_split(X: list[list[float]], y: list[int]) -> list | None',
      solution: code`import numpy as np

def _gini(y):
    if len(y) == 0:
        return 0.0
    _, c = np.unique(y, return_counts=True)
    p = c / c.sum()
    return 1 - (p ** 2).sum()

def best_split(X, y):
    X, y = np.asarray(X, float), np.asarray(y)
    parent, n = _gini(y), len(y)
    best = None
    for j in range(X.shape[1]):
        vals = np.unique(X[:, j])
        for t in (vals[:-1] + vals[1:]) / 2:
            left, right = y[X[:, j] <= t], y[X[:, j] > t]
            gain = parent - (len(left) * _gini(left) + len(right) * _gini(right)) / n
            if gain > 1e-12 and (best is None or gain > best[2] + 1e-12):
                best = [j, round(float(t), 4), round(float(gain), 4)]
    return best
`,
      explanation: md('A decision tree is this function applied recursively. Sorting makes each feature O(n log n), and midpoints generalise better than data-point thresholds. Gini and entropy usually agree; Gini is cheaper (no logs).'),
      tests: [
        ex('Example', [[2.7, 1], [1.3, 0], [3.6, 1], [7.5, 0], [9.0, 1], [7.4, 0]], [0, 0, 0, 1, 1, 1]),
        hid('Pure node', [[1], [2], [3]], [1, 1, 1]),
        hid('Second feature wins', [[1, 10], [1, 20], [2, 10], [2, 20]], [0, 1, 0, 1]),
      ],
    }),

    mlai({
      id: 'ml-pca-svd',
      title: 'PCA via SVD with a Deterministic Sign',
      difficulty: 'Medium',
      topics: [...S, 'Dimensionality Reduction', 'Linear Algebra'],
      patterns: ['Centre → SVD → components, explained variance'],
      domains: ['General ML'],
      summary: 'Principal components, explained variance ratios and projected data.',
      description: md('Centre X (no scaling), compute the SVD, and return `{"components", "explained_ratio", "projected"}` for the top `k` components (4 decimals). Flip each component’s sign so its largest-|value| entry is positive (SVD signs are arbitrary). Explained ratio uses variances S²/(n − 1).'),
      hints: ['`U, S, Vt = np.linalg.svd(Xc, full_matrices=False)`; components = rows of Vt; projected = Xc @ components.T.'],
      signature: 'pca(X: list[list[float]], k: int) -> dict',
      solution: code`import numpy as np

def pca(X, k):
    X = np.asarray(X, float)
    Xc = X - X.mean(axis=0)
    _, S, Vt = np.linalg.svd(Xc, full_matrices=False)
    comps = Vt[:k].copy()
    for i, c in enumerate(comps):
        if c[np.argmax(np.abs(c))] < 0:
            comps[i] = -c
    var = S ** 2 / (len(X) - 1)
    r = lambda v: np.round(v, 4).tolist()
    return {"components": r(comps), "explained_ratio": r(var[:k] / var.sum()), "projected": r(Xc @ comps.T)}
`,
      explanation: md('PCA finds orthogonal directions of maximum variance; SVD of the centred data gives them without forming the covariance matrix (more stable). Fixing the sign makes results reproducible across libraries — sklearn uses a similar rule.'),
      tests: [
        ex('Example', [[2.5, 2.4], [0.5, 0.7], [2.2, 2.9], [1.9, 2.2], [3.1, 3.0], [2.3, 2.7], [2.0, 1.6], [1.0, 1.1], [1.5, 1.6], [1.1, 0.9]], 1),
        hid('Three dims, two comps', [[1, 0, 0], [0, 2, 0], [0, 0, 3], [1, 2, 3], [0, 0, 0]], 2),
        hid('Perfectly collinear', [[1, 2], [2, 4], [3, 6]], 2),
      ],
    }),

    mlai({
      id: 'ml-stratified-kfold',
      title: 'Stratified k-Fold Splits by Hand',
      difficulty: 'Medium',
      topics: [...S, 'Model Evaluation & Metrics'],
      patterns: ['Round-robin assignment within each class'],
      domains: ['General ML'],
      summary: 'Assign folds so every fold keeps the class balance; no shuffling.',
      description: md('Without shuffling: for each class (ascending), take its sample indices in order and assign them to folds 0, 1, …, k−1, 0, 1, … continuing the round-robin **across classes** (the next class starts at the fold after where the previous class ended). Return a list of k test-index lists (each sorted). If any class has fewer than k samples, return `{"error": "class too small", "class": c}` for the smallest such class label.'),
      hints: ['Keep a running fold pointer across classes so small classes don’t all land in fold 0.'],
      signature: 'stratified_folds(y: list[int], k: int) -> list | dict',
      solution: code`def stratified_folds(y, k):
    classes = sorted(set(y))
    small = [c for c in classes if y.count(c) < k]
    if small:
        return {"error": "class too small", "class": small[0]}
    folds, f = [[] for _ in range(k)], 0
    for c in classes:
        for i, v in enumerate(y):
            if v == c:
                folds[f].append(i)
                f = (f + 1) % k
    return [sorted(x) for x in folds]
`,
      explanation: md('Plain k-fold on imbalanced labels can produce folds with no positives, making metrics undefined or wildly noisy. Stratification keeps each fold’s class mix close to the whole — the default for classification CV.'),
      tests: [
        ex('Example', [0, 0, 0, 0, 1, 1, 0, 0, 1, 0], 2),
        hid('Three folds', [2, 1, 0, 2, 1, 0, 2, 1, 0, 0], 3),
        hid('Class too small', [0, 0, 0, 1, 2, 2, 2], 3),
      ],
    }),

    mlai({
      id: 'ml-scaler-no-leakage',
      title: 'Fit the Scaler on Train Only',
      difficulty: 'Easy',
      topics: [...S, 'Feature Engineering'],
      patterns: ['fit on train, transform both'],
      domains: ['General ML'],
      ...tag(gfg('amazon-applied-scientist', 'why feature scaling matters for neural networks')),
      summary: 'Standardise with train statistics; handle constant columns; show the leakage difference.',
      description: md('Return `{"train", "test", "leaky_test"}` (4 decimals): train and test standardised with **train** mean and std (ddof=0; a zero std is treated as 1), and `leaky_test` — the test set standardised with statistics from train + test combined (what *not* to do).'),
      hints: ['`std = np.where(std == 0, 1, std)`.'],
      signature: 'scale(train: list[list[float]], test: list[list[float]]) -> dict',
      solution: code`import numpy as np

def _fit(A):
    mu, sd = A.mean(axis=0), A.std(axis=0)
    return mu, np.where(sd == 0, 1, sd)

def scale(train, test):
    A, B = np.asarray(train, float), np.asarray(test, float)
    mu, sd = _fit(A)
    lmu, lsd = _fit(np.vstack([A, B]))
    r = lambda v: np.round(v, 4).tolist()
    return {"train": r((A - mu) / sd), "test": r((B - mu) / sd), "leaky_test": r((B - lmu) / lsd)}
`,
      explanation: md('Gradient-based models (and distance-based ones) need comparable feature scales to converge. But the scaler is part of the model: fitting it on test data leaks distribution information and inflates offline scores — keep it inside a Pipeline.'),
      tests: [
        ex('Example', [[1, 100], [2, 200], [3, 300]], [[4, 250], [0, 50]]),
        hid('Constant column', [[5, 1], [5, 2]], [[5, 3]]),
        hid('Shifted test', [[0], [1], [2], [3]], [[10], [11]]),
      ],
    }),

    mlai({
      id: 'ml-ridge-closed-form',
      title: 'Ridge Regression: Closed Form, Unpenalised Intercept',
      difficulty: 'Medium',
      topics: [...S, 'Regression Models', 'Linear Algebra'],
      patterns: ['(XᵀX + λI)⁻¹Xᵀy on centred data'],
      domains: ['General ML'],
      summary: 'Coefficient paths for several λ, with the intercept excluded from the penalty.',
      description: md('For each λ in `lambdas` fit ridge regression: centre X and y, solve w = (XcᵀXc + λI)⁻¹Xcᵀyc, then b = ȳ − x̄·w. Return a list of `[lambda, w..., b]` rows (4 decimals). λ = 0 is ordinary least squares; when XcᵀXc + λI is rank-deficient, use the minimum-norm `lstsq` solution instead.'),
      hints: ['Centring is what keeps the intercept out of the penalty; `np.linalg.solve` beats forming the inverse.'],
      signature: 'ridge_path(X: list[list[float]], y: list[float], lambdas: list[float]) -> list[list[float]]',
      solution: code`import numpy as np

def ridge_path(X, y, lambdas):
    X, y = np.asarray(X, float), np.asarray(y, float)
    xm, ym = X.mean(axis=0), y.mean()
    Xc, yc = X - xm, y - ym
    out = []
    for lam in lambdas:
        A = Xc.T @ Xc + lam * np.eye(X.shape[1])
        if np.linalg.matrix_rank(A) < len(A):
            w = np.linalg.lstsq(Xc, yc, rcond=None)[0]
        else:
            w = np.linalg.solve(A, Xc.T @ yc)
        out.append([lam] + np.round(w, 4).tolist() + [round(float(ym - xm @ w), 4)])
    return out
`,
      explanation: md('The penalty shrinks coefficients toward 0 and makes XᵀX + λI invertible even with collinear features. Penalising the intercept would shrink predictions toward 0 instead of toward the mean — a common bug when the ones column is appended before regularising.'),
      tests: [
        ex('Example', [[1, 2], [2, 1], [3, 4], [4, 3], [5, 5]], [5, 4, 10, 9, 13], [0, 1, 10]),
        hid('Collinear features', [[1, 2], [2, 4], [3, 6], [4, 8]], [3, 6, 9, 12], [0, 0.5]),
        hid('Huge lambda', [[1], [2], [3]], [2, 4, 6], [1000000]),
      ],
    }),

    mlai({
      id: 'ml-softmax-regression',
      title: 'Multiclass Softmax Regression with One-Hot Targets',
      difficulty: 'Hard',
      topics: [...S, 'Classification Models', 'Optimization'],
      patterns: ['Gradient = Xᵀ(P − Y)/n'],
      domains: ['General ML'],
      summary: 'Train a K-class linear classifier with stable softmax and report accuracy and loss.',
      description: md('Weights W (d × K) and biases b (K) start at zero. For `epochs` steps: P = softmax(XW + b) (subtract the row max), W −= lr·Xᵀ(P − Y)/n, b −= lr·mean(P − Y). Classes are 0..K−1 where K = max(y)+1. Return `{"loss", "accuracy", "pred"}` — mean cross-entropy (4 decimals), training accuracy (4 decimals), argmax predictions.'),
      hints: ['`Y = np.eye(K)[y]`; log-softmax avoids log(0).'],
      signature: 'softmax_regression(X: list[list[float]], y: list[int], lr: float, epochs: int) -> dict',
      solution: code`import numpy as np

def softmax_regression(X, y, lr, epochs):
    X, y = np.asarray(X, float), np.asarray(y)
    n, d = X.shape
    K = int(y.max()) + 1
    Y = np.eye(K)[y]
    W, b = np.zeros((d, K)), np.zeros(K)
    for _ in range(epochs):
        Z = X @ W + b
        Z -= Z.max(axis=1, keepdims=True)
        P = np.exp(Z) / np.exp(Z).sum(axis=1, keepdims=True)
        W -= lr * X.T @ (P - Y) / n
        b -= lr * (P - Y).mean(axis=0)
    Z = X @ W + b
    Z -= Z.max(axis=1, keepdims=True)
    logP = Z - np.log(np.exp(Z).sum(axis=1, keepdims=True))
    pred = logP.argmax(axis=1)
    return {"loss": round(float(-(Y * logP).sum(axis=1).mean()), 4), "accuracy": round(float((pred == y).mean()), 4), "pred": pred.tolist()}
`,
      explanation: md('Softmax regression generalises logistic regression to K classes; the gradient keeps the "prediction minus target" form. Subtracting the row max before exponentiating changes nothing mathematically and prevents overflow.'),
      tests: [
        ex('Example', [[0, 0], [0, 1], [1, 0], [5, 5], [5, 6], [6, 5], [0, 5], [1, 6], [0, 6]], [0, 0, 0, 1, 1, 1, 2, 2, 2], 0.1, 500),
        hid('Two classes', [[-1], [-2], [1], [2]], [0, 0, 1, 1], 0.5, 200),
        hid('Large inputs', [[100, 0], [0, 100], [-100, -100]], [0, 1, 2], 0.01, 50),
      ],
    }),

    mlai({
      id: 'ml-perceptron-convergence',
      title: 'Perceptron: Updates Until Convergence (or Not)',
      difficulty: 'Easy',
      topics: [...S, 'Classification Models'],
      patterns: ['Mistake-driven updates'],
      domains: ['General ML'],
      summary: 'Classic perceptron with labels ±1; report weights and whether it converged.',
      description: md('Labels are −1/+1. Start from w = 0, b = 0; loop over samples in order for up to `max_epochs` epochs; on a mistake (y·(w·x + b) ≤ 0) update w += y·x, b += y. Stop after an epoch with no mistakes. Return `{"w", "b", "epochs", "converged"}`.'),
      hints: ['The ≤ 0 condition means the zero start counts as a mistake.'],
      signature: 'perceptron(X: list[list[float]], y: list[int], max_epochs: int) -> dict',
      solution: code`import numpy as np

def perceptron(X, y, max_epochs):
    X, y = np.asarray(X, float), np.asarray(y)
    w, b = np.zeros(X.shape[1]), 0.0
    for epoch in range(1, max_epochs + 1):
        mistakes = 0
        for xi, yi in zip(X, y):
            if yi * (xi @ w + b) <= 0:
                w += yi * xi
                b += yi
                mistakes += 1
        if mistakes == 0:
            return {"w": w.tolist(), "b": b, "epochs": epoch, "converged": True}
    return {"w": w.tolist(), "b": b, "epochs": max_epochs, "converged": False}
`,
      explanation: md('The perceptron convergence theorem guarantees termination only for linearly separable data (XOR never converges). It is the ancestor of the neuron: a linear score passed through a step instead of a sigmoid.'),
      tests: [
        ex('Example', [[2, 1], [3, 4], [-1, -2], [-2, -1]], [1, 1, -1, -1], 10),
        hid('XOR never converges', [[0, 0], [0, 1], [1, 0], [1, 1]], [-1, 1, 1, -1], 5),
        hid('Needs the bias', [[1], [2], [3], [4]], [-1, -1, 1, 1], 50),
      ],
    }),
  ],
};
