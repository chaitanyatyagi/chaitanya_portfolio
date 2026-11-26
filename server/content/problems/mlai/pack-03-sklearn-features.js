// ML & AI pack 03 — scikit-learn workflows and feature engineering:
// pipelines that can't leak, out-of-fold target encoding, imbalance,
// over/underfitting diagnosis, model selection, rare/unknown categories,
// group imputation, permutation importance and cyclical/lag features.
// All randomness is pinned (random_state / explicit seeds).
import { mlai, md, code, ex, hid, gfg, tag } from './define.js';

const SK = ['scikit-learn Workflows'];
const FE = ['Feature Engineering'];

export default {
  problems: [
    mlai({
      id: 'ml-column-transformer-pipeline',
      title: 'One Pipeline for Mixed Columns (Impute, Scale, One-Hot, Model)',
      difficulty: 'Medium',
      topics: [...SK, ...FE],
      patterns: ['ColumnTransformer inside Pipeline'],
      domains: ['General ML'],
      summary: 'Numeric and categorical preprocessing plus a classifier, robust to unseen categories at predict time.',
      description: md('Rows are `[age, income, plan, churned]` (age/income may be null, plan a string or null). Build `Pipeline([("prep", ColumnTransformer([("num", Pipeline([SimpleImputer(strategy="median"), StandardScaler()]), ["age", "income"]), ("cat", Pipeline([SimpleImputer(strategy="most_frequent"), OneHotEncoder(handle_unknown="ignore")]), ["plan"])])), ("clf", LogisticRegression(max_iter=1000))])`, fit on `train`, and return `[feature_names, probabilities]`: `prep.get_feature_names_out()` and P(churn) for each `test` row (4 decimals). Test rows have no label.'),
      hints: ['Convert None to `np.nan` in numeric columns; the categorical imputer handles None.'],
      signature: 'pipeline_predict(train: list[list], test: list[list]) -> list',
      solution: code`import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

def _frame(rows, cols):
    df = pd.DataFrame(rows, columns=cols)
    df[["age", "income"]] = df[["age", "income"]].astype(float)
    df["plan"] = df["plan"].astype(object).where(df["plan"].notna(), np.nan)
    return df

def pipeline_predict(train, test):
    tr = _frame(train, ["age", "income", "plan", "churned"])
    te = _frame(test, ["age", "income", "plan"])
    num = Pipeline([("imp", SimpleImputer(strategy="median")), ("sc", StandardScaler())])
    cat = Pipeline([("imp", SimpleImputer(strategy="most_frequent")), ("oh", OneHotEncoder(handle_unknown="ignore"))])
    prep = ColumnTransformer([("num", num, ["age", "income"]), ("cat", cat, ["plan"])])
    model = Pipeline([("prep", prep), ("clf", LogisticRegression(max_iter=1000))])
    model.fit(tr[["age", "income", "plan"]], tr["churned"])
    p = model.predict_proba(te)[:, 1]
    return [model.named_steps["prep"].get_feature_names_out().tolist(), np.round(p, 4).tolist()]
`,
      explanation: md('Putting every transform inside the Pipeline means `fit` learns imputation medians, scaling and categories from training data only, cross-validation refits them per fold, and production applies identical steps. `handle_unknown="ignore"` turns an unseen plan into an all-zero one-hot instead of a crash.'),
      tests: [
        ex('Example', [[25, 40000, 'basic', 1], [40, 85000, 'pro', 0], [33, null, 'basic', 1], [52, 120000, 'pro', 0], [29, 52000, null, 1], [61, 98000, 'pro', 0], [45, 70000, 'basic', 0], [23, 30000, 'basic', 1]], [[30, 45000, 'basic'], [50, 100000, 'enterprise'], [null, null, null]]),
        hid('Single plan in train', [[20, 10, 'a', 0], [30, 20, 'a', 1], [40, 30, 'a', 1], [50, 40, 'a', 0]], [[35, 25, 'b']]),
        hid('Missing in every column', [[null, 5, 'x', 0], [10, null, 'y', 1], [20, 15, null, 1], [30, 25, 'x', 0]], [[15, 10, 'y']]),
      ],
    }),

    mlai({
      id: 'ml-target-encoding-oof',
      title: 'Target Encoding Without Leakage (Out-of-Fold + Smoothing)',
      difficulty: 'Hard',
      topics: [...FE, 'Model Evaluation & Metrics'],
      patterns: ['K-fold out-of-fold means with a prior'],
      domains: ['Ads'],
      summary: 'Encode a high-cardinality category with smoothed target means computed on other folds only.',
      description: md('Folds are contiguous: `KFold(n_splits=k)` without shuffling. For each row, compute the encoding from the **other** folds only: enc = (sum_y + m·prior) / (count + m), where sum_y and count are over rows of the same category in the other folds and prior = mean of y in the other folds. Return `[train_encoding, test_encoding]` (4 decimals) where test rows use all training rows (prior = overall mean).'),
      hints: ['A category unseen in the other folds gets exactly the prior.', 'In-fold encoding lets a row see its own label — rare categories then perfectly "predict" the target.'],
      signature: 'target_encode(cats: list[str], y: list[int], test_cats: list[str], k: int, m: float) -> list',
      solution: code`import numpy as np
import pandas as pd
from sklearn.model_selection import KFold

def _enc(cat_tr, y_tr, cats, m):
    prior = y_tr.mean()
    g = pd.DataFrame({"c": cat_tr, "y": y_tr}).groupby("c")["y"].agg(["sum", "count"])
    s = g["sum"].reindex(cats).fillna(0).to_numpy()
    n = g["count"].reindex(cats).fillna(0).to_numpy()
    return (s + m * prior) / (n + m)

def target_encode(cats, y, test_cats, k, m):
    cats, y = np.asarray(cats, dtype=object), np.asarray(y, float)
    out = np.zeros(len(y))
    for tr, va in KFold(n_splits=k).split(cats):
        out[va] = _enc(cats[tr], y[tr], cats[va], m)
    test = _enc(cats, y, np.asarray(test_cats, dtype=object), m)
    return [np.round(out, 4).tolist(), np.round(test, 4).tolist()]
`,
      explanation: md('Target encoding compresses thousands of categories into one strong feature, but naive in-sample means memorise labels. Out-of-fold estimates plus shrinkage toward the prior (m acts like pseudo-counts) give the model an honest feature — the same idea as sklearn’s `TargetEncoder` with cross-fitting.'),
      tests: [
        ex('Example', ['a', 'b', 'a', 'c', 'b', 'a', 'c', 'b'], [1, 0, 1, 0, 1, 0, 1, 0], ['a', 'b', 'z'], 4, 2),
        hid('Singleton categories', ['x', 'y', 'z', 'w'], [1, 0, 1, 0], ['x'], 2, 1),
        hid('No smoothing', ['p', 'p', 'q', 'q', 'p', 'q'], [1, 1, 0, 1, 0, 0], ['p', 'q'], 3, 0.0001),
      ],
    }),

    mlai({
      id: 'ml-imbalance-class-weights',
      title: 'Imbalanced Classes: Balanced Weights vs Default',
      difficulty: 'Medium',
      topics: [...SK, 'Classification Models', 'Model Evaluation & Metrics'],
      patterns: ['class_weight="balanced" = n / (k · count)'],
      domains: ['Fraud'],
      ...tag(gfg('amazon-ml-intern', 'how to handle imbalanced data')),
      summary: 'Compute balanced weights by hand, then compare minority recall and precision of two logistic models.',
      description: md('Return `{"weights": {class: w}, "default": [recall_1, precision_1], "balanced": [recall_1, precision_1]}` (4 decimals; class keys as strings). Weights follow sklearn’s `n_samples / (n_classes · count)`. Fit `LogisticRegression(max_iter=1000)` with and without `class_weight="balanced"` on `train`, evaluate on `test` with the default 0.5 threshold. Precision with no positive predictions is 0.'),
      hints: ['`sklearn.utils.class_weight.compute_class_weight` should agree with your hand computation.'],
      signature: 'imbalance(X: list[list[float]], y: list[int], X_test: list[list[float]], y_test: list[int]) -> dict',
      solution: code`import numpy as np
from sklearn.linear_model import LogisticRegression

def _rp(y, p):
    tp = int(((p == 1) & (y == 1)).sum())
    return [round(tp / max(int((y == 1).sum()), 1), 4), round(tp / int((p == 1).sum()), 4) if (p == 1).any() else 0.0]

def imbalance(X, y, X_test, y_test):
    X, y, T, yt = np.asarray(X, float), np.asarray(y), np.asarray(X_test, float), np.asarray(y_test)
    classes, counts = np.unique(y, return_counts=True)
    w = {str(c): round(len(y) / (len(classes) * n), 4) for c, n in zip(classes, counts)}
    d = LogisticRegression(max_iter=1000).fit(X, y).predict(T)
    b = LogisticRegression(max_iter=1000, class_weight="balanced").fit(X, y).predict(T)
    return {"weights": w, "default": _rp(yt, d), "balanced": _rp(yt, b)}
`,
      explanation: md('With 5% positives, minimising average loss happily ignores the minority. Reweighting (or resampling) makes each class contribute equally, trading precision for recall. Whether that’s right depends on costs — and a threshold change on the default model can often achieve the same.'),
      tests: [
        ex('Example', [[0.1], [0.3], [0.2], [0.5], [0.4], [0.6], [0.35], [0.45], [0.55], [0.9], [0.8], [0.25]], [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0], [[0.7], [0.85], [0.3], [0.65]], [1, 1, 0, 0]),
        hid('Already balanced', [[0], [1], [2], [3]], [0, 0, 1, 1], [[0.5], [2.5]], [0, 1]),
        hid('Three classes weights', [[0], [0.1], [0.2], [0.3], [5], [5.1], [9]], [0, 0, 0, 0, 1, 1, 2], [[5.05], [9.1]], [1, 0]),
      ],
    }),

    mlai({
      id: 'ml-overfit-diagnosis',
      title: 'Which Model Is Overfitting? Train vs Cross-Validated Scores',
      difficulty: 'Medium',
      topics: [...SK, 'Model Evaluation & Metrics', 'Trees & Ensembles'],
      patterns: ['Validation curve over model complexity'],
      domains: ['General ML'],
      ...tag(gfg('amazon-applied-scientist', 'comparing two models to decide which is overfitting')),
      summary: 'Sweep tree depth; report train R², CV R², the gap, and the depth to pick.',
      description: md('For each depth in `depths` fit `DecisionTreeRegressor(max_depth=d, random_state=0)`; train R² is on all data, CV R² is the mean of `cross_val_score(..., cv=KFold(5, shuffle=True, random_state=0), scoring="r2")`. Return `{"curve": [[depth, train_r2, cv_r2, gap]…], "best_depth", "diagnosis"}` (4 decimals). best_depth maximises CV R² (ties → shallower). diagnosis for the last model in `depths`: `"underfitting"` if its train R² < 0.5, else `"overfitting"` if its gap > 0.2, else `"ok"`.'),
      hints: ['Use `None` in depths for an unlimited tree; sort it last when reporting.'],
      signature: 'validation_curve(X: list[list[float]], y: list[float], depths: list) -> dict',
      solution: code`import numpy as np
from sklearn.model_selection import KFold, cross_val_score
from sklearn.tree import DecisionTreeRegressor

def validation_curve(X, y, depths):
    X, y = np.asarray(X, float), np.asarray(y, float)
    curve = []
    for d in depths:
        m = DecisionTreeRegressor(max_depth=d, random_state=0)
        tr = m.fit(X, y).score(X, y)
        cv = cross_val_score(DecisionTreeRegressor(max_depth=d, random_state=0), X, y, cv=KFold(5, shuffle=True, random_state=0), scoring="r2").mean()
        curve.append([d, round(float(tr), 4), round(float(cv), 4), round(float(tr - cv), 4)])
    best = max(curve, key=lambda r: (r[2], -(r[0] if r[0] is not None else 10**9)))[0]
    last = curve[-1]
    diag = "underfitting" if last[1] < 0.5 else "overfitting" if last[3] > 0.2 else "ok"
    return {"curve": curve, "best_depth": best, "diagnosis": diag}
`,
      explanation: md('High train / low validation = variance (overfitting); low train and low validation = bias (underfitting). A validation curve over a complexity knob shows both and picks the sweet spot — the answer to "which of these two models is overfitting?"'),
      tests: [
        ex('Example', [[0], [1], [2], [3], [4], [5], [6], [7], [8], [9], [10], [11], [12], [13], [14], [15], [16], [17], [18], [19]], [0.1, 1.2, 1.8, 3.3, 3.9, 5.2, 5.8, 7.1, 8.3, 8.8, 10.2, 11.1, 11.7, 13.2, 14.1, 14.8, 16.3, 16.9, 18.2, 19.1], [1, 3, null]),
        hid('Pure noise', [[0], [1], [2], [3], [4], [5], [6], [7], [8], [9]], [5, -3, 8, 1, -7, 4, 9, -2, 0, 6], [1, null]),
        hid('Stump underfits', [[0], [1], [2], [3], [4], [5], [6], [7], [8], [9]], [0, 10, 0, 10, 0, 10, 0, 10, 0, 10], [1]),
      ],
    }),

    mlai({
      id: 'ml-gridsearch-ridge',
      title: 'GridSearchCV over a Pipeline Parameter',
      difficulty: 'Easy',
      topics: [...SK, 'Regression Models'],
      patterns: ['Parameter names with step__param'],
      domains: ['General ML'],
      summary: 'Tune Ridge alpha inside a scaler pipeline; return the best alpha and per-alpha CV scores.',
      description: md('Search `alpha` over `alphas` for `Pipeline([("sc", StandardScaler()), ("ridge", Ridge())])` with `GridSearchCV(cv=KFold(4), scoring="neg_mean_squared_error")`. Return `[best_alpha, mean_test_scores]` with scores as positive MSE (4 decimals) in the order of `alphas`.'),
      hints: ['`param_grid={"ridge__alpha": alphas}`; `cv_results_["mean_test_score"]` is negative MSE.'],
      signature: 'tune_ridge(X: list[list[float]], y: list[float], alphas: list[float]) -> list',
      solution: code`import numpy as np
from sklearn.linear_model import Ridge
from sklearn.model_selection import GridSearchCV, KFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

def tune_ridge(X, y, alphas):
    pipe = Pipeline([("sc", StandardScaler()), ("ridge", Ridge())])
    gs = GridSearchCV(pipe, {"ridge__alpha": alphas}, cv=KFold(4), scoring="neg_mean_squared_error")
    gs.fit(np.asarray(X, float), np.asarray(y, float))
    return [gs.best_params_["ridge__alpha"], np.round(-gs.cv_results_["mean_test_score"], 4).tolist()]
`,
      explanation: md('Grid search refits the whole pipeline per fold, so scaling never sees validation data. sklearn maximises scores, hence the "neg_" error metrics. Report the CV curve, not just the winner — a flat curve means the choice barely matters.'),
      tests: [
        ex('Example', [[1, 2], [2, 1], [3, 5], [4, 2], [5, 6], [6, 3], [7, 8], [8, 4]], [4.1, 4.9, 10.2, 8.1, 14.0, 11.8, 18.9, 15.2], [0.01, 1, 100]),
        hid('Noise favours more shrinkage', [[0], [1], [2], [3], [4], [5], [6], [7]], [3, -1, 4, 0, 2, 5, -2, 1], [0.1, 10, 1000]),
        hid('Single alpha', [[1], [2], [3], [4]], [2, 4, 6, 8], [1]),
      ],
    }),

    mlai({
      id: 'ml-leakage-screen',
      title: 'Screen Features for Target Leakage',
      difficulty: 'Medium',
      topics: [...FE, 'Model Evaluation & Metrics'],
      patterns: ['Single-feature AUC, timestamp check'],
      domains: ['General ML'],
      summary: 'Flag features that are suspiciously predictive alone or are recorded after the label.',
      description: md('`features` is `{name: [values]}` (numeric, may contain null), `y` is 0/1, and `recorded_after_label` lists names known to be captured after the outcome. For each feature compute the single-feature ROC AUC on non-null rows (`sklearn.metrics.roc_auc_score`), using max(AUC, 1 − AUC). Return `[[name, auc, reason]…]` for flagged features sorted by name, where reason is `"post-outcome"` (takes precedence) or `"too predictive"` when the AUC ≥ `threshold`. Features with a single class among non-null rows have AUC null and are not flagged unless post-outcome.'),
      hints: ['A feature like "refund_issued" for predicting churn is perfectly predictive *because* it happens afterwards.'],
      signature: 'leakage(features: dict, y: list[int], recorded_after_label: list[str], threshold: float) -> list',
      solution: code`import numpy as np
from sklearn.metrics import roc_auc_score

def leakage(features, y, recorded_after_label, threshold):
    y = np.asarray(y)
    post = set(recorded_after_label)
    out = []
    for name in sorted(features):
        v = np.array([np.nan if x is None else x for x in features[name]], float)
        ok = ~np.isnan(v)
        auc = None
        if len(set(y[ok].tolist())) == 2:
            a = roc_auc_score(y[ok], v[ok])
            auc = round(float(max(a, 1 - a)), 4)
        if name in post:
            out.append([name, auc, "post-outcome"])
        elif auc is not None and auc >= threshold:
            out.append([name, auc, "too predictive"])
    return out
`,
      explanation: md('Leakage shows up as offline metrics that are too good to be true. A cheap screen — single-feature AUC near 1, and a check of when each feature is recorded relative to the label — catches most of it before a model ships and silently fails.'),
      tests: [
        ex('Example', { tenure: [1, 24, 30, 36, 2, 48], refund_issued: [1, 0, 1, 0, 1, 0], tickets: [5, 1, 2, 0, 4, 3], noise: [3, 1, 4, 1, 5, 9] }, [1, 0, 1, 0, 1, 0], ['refund_issued'], 0.95),
        hid('Inverted predictor', { score: [0.9, 0.1, 0.8, 0.2] }, [0, 1, 0, 1], [], 0.9),
        hid('Nulls and single class', { sparse: [5, 1, null, null], late: [0, 0, 1, 1] }, [1, 1, 0, 0], ['late'], 0.9),
      ],
    }),

    mlai({
      id: 'ml-rare-category-encoding',
      title: 'One-Hot with Rare and Unseen Categories Bucketed',
      difficulty: 'Medium',
      topics: [...FE],
      patterns: ['Learn vocabulary on train; map rare/unknown to __other__'],
      domains: ['E-commerce'],
      summary: 'Fit a category vocabulary with a minimum count; transform train and test consistently.',
      description: md('From `train` learn categories seen at least `min_count` times (sorted), plus a final `__other__` column used for rare categories, unseen categories at transform time and null. Return `[columns, train_matrix, test_matrix]` with 0/1 rows. `__other__` is always present, even if empty.'),
      hints: ['The vocabulary is part of the fitted model — never rebuild it from test data.'],
      signature: 'encode(train: list, test: list, min_count: int) -> list',
      solution: code`from collections import Counter

def encode(train, test, min_count):
    counts = Counter(x for x in train if x is not None)
    vocab = sorted(c for c, n in counts.items() if n >= min_count)
    cols = vocab + ["__other__"]
    pos = {c: i for i, c in enumerate(vocab)}
    def row(x):
        r = [0] * len(cols)
        r[pos.get(x, len(vocab))] = 1
        return r
    return [cols, [row(x) for x in train], [row(x) for x in test]]
`,
      explanation: md('Long-tail categories create thousands of near-empty columns that overfit; unseen ones crash naive encoders. Pooling them into one "other" bucket keeps the feature space fixed between training and serving — sklearn’s `OneHotEncoder(min_frequency=…, handle_unknown="infrequent_if_exist")` does the same.'),
      tests: [
        ex('Example', ['red', 'blue', 'red', 'green', 'blue', 'red', 'teal'], ['blue', 'pink', null, 'teal'], 2),
        hid('Everything rare', ['a', 'b'], ['a'], 3),
        hid('Nulls in train', [null, 'x', 'x', null], ['x', null], 1),
      ],
    }),

    mlai({
      id: 'ml-polynomial-degree',
      title: 'Choose a Polynomial Degree on a Validation Set',
      difficulty: 'Medium',
      topics: [...SK, 'Regression Models', 'Model Evaluation & Metrics'],
      patterns: ['PolynomialFeatures → StandardScaler → Ridge'],
      domains: ['General ML'],
      summary: 'Fit degrees 1..D, compare train and validation MSE, and pick the degree that generalises.',
      description: md('For each degree d = 1..`max_degree` fit `make_pipeline(PolynomialFeatures(d, include_bias=False), StandardScaler(), Ridge(alpha=1e-3))` on the train split and compute MSE on train and validation. Return `{"rows": [[d, train_mse, val_mse]…], "best": d}` (4 decimals; best = lowest validation MSE, ties → lower degree).'),
      hints: ['Training error always falls with degree; validation error is U-shaped.'],
      signature: 'pick_degree(x_train: list[float], y_train: list[float], x_val: list[float], y_val: list[float], max_degree: int) -> dict',
      solution: code`import numpy as np
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_squared_error
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import PolynomialFeatures, StandardScaler

def pick_degree(x_train, y_train, x_val, y_val, max_degree):
    Xt, Xv = np.asarray(x_train, float)[:, None], np.asarray(x_val, float)[:, None]
    rows = []
    for d in range(1, max_degree + 1):
        m = make_pipeline(PolynomialFeatures(d, include_bias=False), StandardScaler(), Ridge(alpha=1e-3)).fit(Xt, y_train)
        rows.append([d, round(float(mean_squared_error(y_train, m.predict(Xt))), 4), round(float(mean_squared_error(y_val, m.predict(Xv))), 4)])
    best = min(rows, key=lambda r: (r[2], r[0]))[0]
    return {"rows": rows, "best": best}
`,
      explanation: md('Polynomial features let a linear model bend; too many degrees memorise noise. Scaling after expansion matters — x⁹ dwarfs x — and the tiny ridge penalty keeps the solve stable.'),
      tests: [
        ex('Example', [-3, -2, -1, 0, 1, 2, 3, -2.5, 0.5, 2.5], [9.2, 3.8, 1.1, 0.2, 0.9, 4.1, 8.8, 6.1, 0.3, 6.4], [-1.5, 1.5, -0.5, 2.8], [2.4, 2.1, 0.1, 7.9], 6),
        hid('Linear truth', [0, 1, 2, 3, 4, 5], [1, 3, 5, 7, 9, 11], [1.5, 3.5], [4, 8], 3),
        hid('Single degree', [0, 1, 2], [0, 1, 4], [3], [9], 1),
      ],
    }),

    mlai({
      id: 'ml-group-median-impute',
      title: 'Impute by Group Median Learned on Train',
      difficulty: 'Easy',
      topics: [...FE],
      patterns: ['Fit a lookup on train, fall back to the global median'],
      domains: ['Real estate'],
      summary: 'Fill missing prices with the neighbourhood median, with an indicator column.',
      description: md('Train and test rows are `[group, value]` (value may be null). Learn per-group medians and the global median on **train** non-null values. Transform both: missing values get their group’s median, or the global median if the group is unseen/empty. Return `[train_out, test_out]` where each row is `[filled_value, was_missing]` (value rounded to 4, was_missing 0/1).'),
      hints: ['A missingness indicator often carries signal of its own — keep it.'],
      signature: 'impute(train: list[list], test: list[list]) -> list',
      solution: code`import numpy as np

def impute(train, test):
    vals = {}
    for g, v in train:
        if v is not None:
            vals.setdefault(g, []).append(v)
    med = {g: float(np.median(v)) for g, v in vals.items()}
    glob = float(np.median([v for _, v in train if v is not None]))
    def tf(rows):
        return [[round(v, 4), 0] if v is not None else [round(med.get(g, glob), 4), 1] for g, v in rows]
    return [tf(train), tf(test)]
`,
      explanation: md('Group-aware imputation beats a single global fill when the groups differ (prices by neighbourhood). Learning the lookup on train only keeps test-set statistics out of the model; the indicator lets the model learn that "missing" itself means something.'),
      tests: [
        ex('Example', [['soho', 900], ['soho', 1100], ['soho', null], ['queens', 400], ['queens', 500], ['bronx', null]], [['soho', null], ['harlem', null], ['queens', 450]]),
        hid('Even count median', [['a', 1], ['a', 2], ['a', null]], [['a', null]]),
        hid('Group only missing', [['x', null], ['y', 10], ['y', 30]], [['x', null]]),
      ],
    }),

    mlai({
      id: 'ml-permutation-importance',
      title: 'Permutation Importance by Hand',
      difficulty: 'Medium',
      topics: [...SK, 'Responsible AI & Monitoring'],
      patterns: ['Shuffle one column, measure the score drop'],
      domains: ['General ML'],
      summary: 'Model-agnostic feature importance with seeded shuffles, checked on a fitted linear model.',
      description: md('Fit `LinearRegression()` on X, y. Baseline score = R² on X. For each feature j and each of `n_repeats`, shuffle column j with `rng.permutation` (one `rng = np.random.default_rng(seed)` shared across all features, features in order, repeats inner) and record baseline − R². Return `[[j, mean_drop, std_drop]…]` sorted by mean_drop descending (ties → lower j), 4 decimals, std with ddof=0.'),
      hints: ['Copy X before shuffling a column; restore it for the next feature.'],
      signature: 'perm_importance(X: list[list[float]], y: list[float], n_repeats: int, seed: int) -> list',
      solution: code`import numpy as np
from sklearn.linear_model import LinearRegression

def perm_importance(X, y, n_repeats, seed):
    X, y = np.asarray(X, float), np.asarray(y, float)
    m = LinearRegression().fit(X, y)
    base = m.score(X, y)
    rng = np.random.default_rng(seed)
    rows = []
    for j in range(X.shape[1]):
        drops = []
        for _ in range(n_repeats):
            Xp = X.copy()
            Xp[:, j] = rng.permutation(Xp[:, j])
            drops.append(base - m.score(Xp, y))
        rows.append([j, round(float(np.mean(drops)), 4), round(float(np.std(drops)), 4)])
    return sorted(rows, key=lambda r: (-r[1], r[0]))
`,
      explanation: md('Permutation importance breaks one feature’s link to the target and measures the damage — it works for any model, unlike coefficient size or impurity importance (which is biased toward high-cardinality features). Correlated features share credit, so both can look unimportant.'),
      tests: [
        ex('Example', [[1, 5, 0.3], [2, 3, 0.1], [3, 8, 0.4], [4, 1, 0.9], [5, 7, 0.2], [6, 2, 0.8], [7, 6, 0.5], [8, 4, 0.7]], [3.1, 5.2, 6.8, 9.1, 10.9, 13.2, 14.8, 17.1], 5, 0),
        hid('Two equal features', [[1, 1], [2, 2], [3, 3], [4, 5], [5, 4]], [2, 4, 6, 9, 9], 3, 1),
        hid('Single feature', [[0], [1], [2], [3]], [0, 2, 4, 6], 4, 2),
      ],
    }),

    mlai({
      id: 'ml-cyclical-lag-features',
      title: 'Cyclical Time Encodings and Per-Entity Lags',
      difficulty: 'Medium',
      topics: [...FE],
      patterns: ['sin/cos encoding; groupby().shift() for lags'],
      domains: ['Forecasting'],
      summary: 'Encode hour and weekday on the circle and add leakage-free lag and rolling features per store.',
      description: md('Rows are `[store, "YYYY-MM-DD HH:MM", sales]`. For each row (output in input order) return `[hour_sin, hour_cos, dow_sin, dow_cos, lag_1, roll_mean_3]` (4 decimals): hour/24 and Monday=0 weekday/7 mapped to sin/cos of 2π·fraction; `lag_1` = the store’s previous sales by time (null for its first row); `roll_mean_3` = mean of the store’s previous up-to-3 sales (excluding the current row; null if none).'),
      hints: ['Sort by store and time, compute with `groupby().shift(1)` and `shift(1).rolling(3, min_periods=1)`, then restore the original order.'],
      signature: 'time_features(rows: list[list]) -> list[list]',
      solution: code`import numpy as np
import pandas as pd

def time_features(rows):
    df = pd.DataFrame(rows, columns=["store", "ts", "sales"])
    df["ts"] = pd.to_datetime(df.ts)
    df["order"] = range(len(df))
    df = df.sort_values(["store", "ts", "order"])
    g = df.groupby("store")["sales"]
    df["lag_1"] = g.shift(1)
    df["roll"] = g.transform(lambda s: s.shift(1).rolling(3, min_periods=1).mean())
    h, d = df.ts.dt.hour / 24, df.ts.dt.dayofweek / 7
    feats = pd.DataFrame({"hs": np.sin(2 * np.pi * h), "hc": np.cos(2 * np.pi * h), "ds": np.sin(2 * np.pi * d), "dc": np.cos(2 * np.pi * d),
                          "lag": df.lag_1, "roll": df.roll, "order": df.order}).sort_values("order").round(4)
    return [[None if pd.isna(v) else float(v) for v in r] for r in feats.drop(columns="order").itertuples(index=False)]
`,
      explanation: md('Hour 23 and hour 0 are adjacent; as integers they are 23 apart. sin/cos places them next to each other on a circle. Lags and rolling stats must be shifted so a row never sees its own target, and grouped so one store never sees another’s history.'),
      tests: [
        ex('Example', [['a', '2024-01-01 23:00', 10], ['a', '2024-01-02 00:00', 12], ['b', '2024-01-01 12:00', 5], ['a', '2024-01-02 01:00', 9], ['a', '2024-01-02 02:00', 15], ['b', '2024-01-07 06:00', 7]]),
        hid('Unsorted input', [['s', '2024-03-05 10:00', 3], ['s', '2024-03-04 10:00', 1]]),
        hid('Single row', [['z', '2024-06-15 18:00', 4]]),
      ],
    }),
  ],
};
