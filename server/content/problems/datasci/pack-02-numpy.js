// Data Science pack 02 — NumPy: broadcasting, vectorised replacements for
// loops, masking, sliding windows, histograms, linear algebra (solve, least
// squares, eigen/SVD sanity) and numerically careful statistics.
import { datasci, md, code, ex, hid } from './define.js';

const NP = ['NumPy Arrays & Broadcasting'];

export default {
  problems: [
    datasci({
      id: 'ds-np-pairwise-distances',
      title: 'Pairwise Euclidean Distances Without a Loop',
      difficulty: 'Medium',
      topics: NP,
      patterns: ['Broadcasting (n,1,d) − (1,m,d)'],
      domains: ['Geospatial'],
      summary: 'Distance from every point in A to every point in B in one expression.',
      description: md('Given point lists `a` (n × d) and `b` (m × d), return the n × m matrix of Euclidean distances (4 decimals) and, for each row of `a`, the index of its nearest point in `b`. No Python loops over points.'),
      hints: ['`diff = a[:, None, :] - b[None, :, :]` has shape (n, m, d); sum squares over the last axis.'],
      signature: 'pairwise(a: list[list[float]], b: list[list[float]]) -> list',
      solution: code`import numpy as np

def pairwise(a, b):
    A, B = np.asarray(a, float), np.asarray(b, float)
    d = np.sqrt(((A[:, None, :] - B[None, :, :]) ** 2).sum(axis=-1))
    return [np.round(d, 4).tolist(), d.argmin(axis=1).tolist()]
`,
      explanation: md('Broadcasting inserts length-1 axes so every pair is computed in C. The memory cost is n·m·d; for large inputs use `‖a‖² + ‖b‖² − 2a·bᵀ` (one matrix multiply) instead.'),
      tests: [
        ex('Example', [[0, 0], [3, 4]], [[0, 0], [6, 8], [3, 0]]),
        hid('One dimension', [[1], [5]], [[2], [4], [10]]),
        hid('Ties pick the first', [[0, 0]], [[1, 0], [0, 1]]),
      ],
    }),

    datasci({
      id: 'ds-np-standardize-columns',
      title: 'Standardise Columns, Safely',
      difficulty: 'Easy',
      topics: NP,
      patterns: ['Column-wise mean/std with axis'],
      domains: ['Feature preparation'],
      summary: 'z-score each column; constant columns become 0 instead of NaN.',
      description: md('Return the matrix with each column standardised `(x − mean) / std` (population std, `ddof=0`), rounded to 4. Columns with zero variance become all zeros.'),
      hints: ['`X.mean(axis=0)`, `X.std(axis=0)`; replace zero std with 1 before dividing.'],
      signature: 'standardize(rows: list[list[float]]) -> list[list[float]]',
      solution: code`import numpy as np

def standardize(rows):
    X = np.asarray(rows, float)
    mu, sd = X.mean(axis=0), X.std(axis=0)
    sd = np.where(sd == 0, 1.0, sd)
    return np.round((X - mu) / sd, 4).tolist()
`,
      explanation: md('`axis=0` reduces down the rows, giving one statistic per column that broadcasts back. Guarding zero variance avoids NaNs that silently poison every downstream model.'),
      tests: [
        ex('Example', [[1, 10, 5], [2, 20, 5], [3, 30, 5]]),
        hid('Single row', [[4, 4]]),
        hid('Negative values', [[-1, 2], [1, -2]]),
      ],
    }),

    datasci({
      id: 'ds-np-moving-average',
      title: 'Moving Average with cumsum (O(n))',
      difficulty: 'Easy',
      topics: [...NP, 'Time Series'],
      patterns: ['Prefix sums'],
      domains: ['IoT / Telemetry'],
      summary: 'Trailing window means for every full window.',
      description: md('Return the trailing moving average of window `k` for every position where a full window exists (length n − k + 1), 4 decimals. Use prefix sums, not a loop.'),
      hints: ['`c = np.cumsum(np.insert(x, 0, 0))`; window sums are `c[k:] - c[:-k]`.'],
      signature: 'moving_average(x: list[float], k: int) -> list[float]',
      solution: code`import numpy as np

def moving_average(x, k):
    c = np.cumsum(np.insert(np.asarray(x, float), 0, 0.0))
    return np.round((c[k:] - c[:-k]) / k, 4).tolist()
`,
      explanation: md('Prefix sums turn every window sum into one subtraction: O(n) regardless of k. `np.convolve(x, np.ones(k)/k, "valid")` gives the same result.'),
      tests: [
        ex('Example', [1, 2, 3, 4, 5], 2),
        hid('Window equals length', [2, 4, 6], 3),
        hid('k = 1', [5, 7], 1),
      ],
    }),

    datasci({
      id: 'ds-np-one-hot',
      title: 'One-Hot Encode Labels by Fancy Indexing',
      difficulty: 'Easy',
      topics: NP,
      patterns: ['np.eye(n)[labels]'],
      domains: ['Feature preparation'],
      summary: 'Map string labels to sorted indices and build the one-hot matrix.',
      description: md('Return `[classes, matrix]`: the sorted distinct labels and the one-hot matrix (ints) with one row per input label.'),
      hints: ['`np.unique(labels, return_inverse=True)` gives classes and indices in one call.'],
      signature: 'one_hot(labels: list[str]) -> list',
      solution: code`import numpy as np

def one_hot(labels):
    classes, idx = np.unique(np.asarray(labels), return_inverse=True)
    return [classes.tolist(), np.eye(len(classes), dtype=int)[idx].tolist()]
`,
      explanation: md('Indexing an identity matrix with an index array selects one row per label — no loop, no dictionary.'),
      tests: [
        ex('Example', ['cat', 'dog', 'cat', 'bird']),
        hid('Single class', ['x', 'x']),
        hid('Numbers as strings sort lexically', ['10', '9', '2']),
      ],
    }),

    datasci({
      id: 'ds-np-topk-rows',
      title: 'Top-k Columns per Row with argpartition',
      difficulty: 'Medium',
      topics: NP,
      patterns: ['argpartition + argsort on k'],
      domains: ['Recommendations'],
      summary: 'Indices of the k largest scores in each row, in descending score order.',
      description: md('For a score matrix, return for each row the indices of its `k` largest values ordered by score descending (ties: smaller index first).'),
      hints: ['Stable sort on negative scores: `np.argsort(-s, axis=1, kind="stable")[:, :k]`. For huge rows, `argpartition` first then sort only k.'],
      signature: 'topk(scores: list[list[float]], k: int) -> list[list[int]]',
      solution: code`import numpy as np

def topk(scores, k):
    s = np.asarray(scores, float)
    return np.argsort(-s, axis=1, kind="stable")[:, :k].tolist()
`,
      explanation: md('A stable sort on negated values gives descending order with ties broken by position. `argpartition` is O(n) per row when only the top k matter.'),
      tests: [
        ex('Example', [[0.1, 0.9, 0.5], [3, 1, 2]], 2),
        hid('Ties', [[1, 1, 1, 0]], 3),
        hid('k equals width', [[5, 6]], 2),
      ],
    }),

    datasci({
      id: 'ds-np-clip-replace',
      title: 'Winsorise Outliers with Masks',
      difficulty: 'Easy',
      topics: [...NP, 'Descriptive Statistics'],
      patterns: ['np.percentile + np.clip'],
      domains: ['Data quality'],
      summary: 'Clip values to the 5th–95th percentile and count how many changed.',
      description: md('Clip `x` to `[p5, p95]` (NumPy default linear percentiles). Return `[clipped (4 decimals), changed_count, p5, p95]` with p5 / p95 rounded to 4.'),
      hints: ['`lo, hi = np.percentile(x, [5, 95])`, `np.clip`, count `x != clipped`.'],
      signature: 'winsorize(x: list[float]) -> list',
      solution: code`import numpy as np

def winsorize(x):
    a = np.asarray(x, float)
    lo, hi = np.percentile(a, [5, 95])
    c = np.clip(a, lo, hi)
    return [np.round(c, 4).tolist(), int((a != c).sum()), round(float(lo), 4), round(float(hi), 4)]
`,
      explanation: md('Winsorising keeps extreme rows but limits their pull on means and regressions — gentler than deleting them.'),
      tests: [
        ex('Example', [1, 2, 3, 4, 5, 6, 7, 8, 9, 100]),
        hid('No outliers', [5, 5, 5]),
        hid('Negative tail', [-50, 0, 1, 2, 3]),
      ],
    }),

    datasci({
      id: 'ds-np-sliding-windows',
      title: 'Sliding-Window Max and Mean with sliding_window_view',
      difficulty: 'Medium',
      topics: [...NP, 'Time Series'],
      patterns: ['Strided window views'],
      domains: ['IoT / Telemetry'],
      summary: 'Window statistics with a zero-copy view instead of Python slicing.',
      description: md('Return `[max_per_window, mean_per_window (4 decimals)]` for windows of length `k` with step 1.'),
      hints: ['`np.lib.stride_tricks.sliding_window_view(x, k)` returns an (n−k+1, k) view.'],
      signature: 'windows(x: list[float], k: int) -> list',
      solution: code`import numpy as np
from numpy.lib.stride_tricks import sliding_window_view

def windows(x, k):
    w = sliding_window_view(np.asarray(x, float), k)
    return [w.max(axis=1).tolist(), np.round(w.mean(axis=1), 4).tolist()]
`,
      explanation: md('A strided view re-reads the same memory with different strides — no copying — so any reduction along axis 1 is a window statistic.'),
      tests: [
        ex('Example', [1, 3, 2, 5, 4], 3),
        hid('k = 1', [9, 8], 1),
        hid('Whole array', [2, 4], 2),
      ],
    }),

    datasci({
      id: 'ds-np-histogram',
      title: 'Bin Ages into Brackets (digitize vs histogram)',
      difficulty: 'Easy',
      topics: [...NP, 'Descriptive Statistics'],
      patterns: ['np.digitize / np.histogram'],
      domains: ['Marketing'],
      summary: 'Assign each age to a bracket and count per bracket.',
      description: md('Brackets are `[0,18)`, `[18,35)`, `[35,60)`, `[60,∞)` labelled 0–3. Return `[bracket_per_age, counts_per_bracket]`.'),
      hints: ['`np.digitize(ages, [18, 35, 60])` gives 0–3; `np.bincount(..., minlength=4)` counts.'],
      signature: 'brackets(ages: list[int]) -> list',
      solution: code`import numpy as np

def brackets(ages):
    b = np.digitize(np.asarray(ages), [18, 35, 60])
    return [b.tolist(), np.bincount(b, minlength=4).tolist()]
`,
      explanation: md('`digitize` uses right-open bins by default, so an age of exactly 18 lands in bracket 1 — boundaries are where binning bugs live.'),
      tests: [
        ex('Example', [5, 18, 34, 35, 59, 60, 90]),
        hid('All children', [1, 2]),
        hid('Boundaries only', [18, 35, 60]),
      ],
    }),

    datasci({
      id: 'ds-np-solve-system',
      title: 'Solve a Linear System — and Detect When You Can’t',
      difficulty: 'Medium',
      topics: ['Linear Algebra'],
      patterns: ['np.linalg.solve + rank check'],
      domains: ['Operations research'],
      summary: 'Return the unique solution, or say whether there are none or infinitely many.',
      description: md('For each `[A, b]`, return the solution (4 decimals) if `A x = b` has exactly one solution, otherwise `"none"` or `"infinite"`. Use rank comparisons (`matrix_rank`) for square or rectangular A.'),
      hints: ['Unique iff rank(A) = rank([A|b]) = number of unknowns; inconsistent iff rank(A) < rank([A|b]).'],
      signature: 'solve_systems(cases: list[list]) -> list',
      solution: code`import numpy as np

def solve_systems(cases):
    out = []
    for A, b in cases:
        A, b = np.asarray(A, float), np.asarray(b, float)
        ra = np.linalg.matrix_rank(A)
        rab = np.linalg.matrix_rank(np.column_stack([A, b]))
        if ra < rab:
            out.append("none")
        elif ra < A.shape[1]:
            out.append("infinite")
        else:
            x = np.linalg.lstsq(A, b, rcond=None)[0]
            out.append(np.round(x, 4).tolist())
    return out
`,
      explanation: md('Rouché–Capelli: comparing ranks classifies every linear system. Never invert a matrix to solve — `solve` / `lstsq` are faster and numerically stabler.'),
      tests: [
        ex('Example', [[[[2, 1], [1, 3]], [3, 5]], [[[1, 1], [2, 2]], [1, 3]], [[[1, 1], [2, 2]], [1, 2]]]),
        hid('Overdetermined but consistent', [[[[1, 0], [0, 1], [1, 1]], [2, 3, 5]]]),
        hid('3 × 3', [[[[1, 2, 3], [0, 1, 4], [5, 6, 0]], [14, 14, 17]]]),
      ],
    }),

    datasci({
      id: 'ds-np-least-squares',
      title: 'Fit a Line by Least Squares and Report R²',
      difficulty: 'Medium',
      topics: ['Linear Algebra', 'Regression Analysis'],
      patterns: ['Design matrix + lstsq'],
      domains: ['Forecasting'],
      summary: 'Intercept, slope and R² from the normal equations — no sklearn.',
      description: md('Fit `y ≈ b0 + b1·x` by least squares. Return `[b0, b1, r2]` rounded to 4.'),
      hints: ['Design matrix `X = np.column_stack([np.ones(n), x])`; `np.linalg.lstsq(X, y)`; R² = 1 − SS_res / SS_tot.'],
      signature: 'fit_line(x: list[float], y: list[float]) -> list[float]',
      solution: code`import numpy as np

def fit_line(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    X = np.column_stack([np.ones_like(x), x])
    beta = np.linalg.lstsq(X, y, rcond=None)[0]
    res = y - X @ beta
    r2 = 1 - (res @ res) / ((y - y.mean()) @ (y - y.mean()))
    return [round(float(beta[0]), 4), round(float(beta[1]), 4), round(float(r2), 4)]
`,
      explanation: md('Least squares minimises ‖Xβ − y‖². The column of ones is the intercept; R² compares residual error to the error of predicting the mean.'),
      tests: [
        ex('Example', [1, 2, 3, 4], [3, 5, 7, 9]),
        hid('Noisy', [0, 1, 2, 3, 4], [1, 2.9, 5.2, 7.1, 8.8]),
        hid('Negative slope', [10, 20, 30], [5, 3, 2]),
      ],
    }),

    datasci({
      id: 'ds-np-cosine-matrix',
      title: 'Cosine Similarity Matrix with Zero-Vector Guards',
      difficulty: 'Medium',
      topics: [...NP, 'Linear Algebra'],
      patterns: ['Row-normalise then matmul'],
      domains: ['Search'],
      summary: 'All-pairs cosine similarity; zero vectors have similarity 0 with everything.',
      description: md('Return the n × n cosine-similarity matrix of the rows (4 decimals). Rows that are all zero get similarity `0.0` with every row, including themselves.'),
      hints: ['Divide each row by its norm (replace 0 norms by 1), then `U @ U.T`.'],
      signature: 'cosine_matrix(rows: list[list[float]]) -> list[list[float]]',
      solution: code`import numpy as np

def cosine_matrix(rows):
    X = np.asarray(rows, float)
    n = np.linalg.norm(X, axis=1, keepdims=True)
    U = X / np.where(n == 0, 1.0, n)
    return np.round(U @ U.T, 4).tolist()
`,
      explanation: md('Normalising once and multiplying is O(n²d) in BLAS — the same trick embedding search uses. Without a guard, a zero vector yields NaNs that spread through the matrix.'),
      tests: [
        ex('Example', [[1, 0], [1, 1], [0, 2]]),
        hid('Zero vector', [[0, 0], [3, 4]]),
        hid('Opposite', [[1, 2], [-1, -2]]),
      ],
    }),

    datasci({
      id: 'ds-np-nan-aware-stats',
      title: 'Column Stats That Ignore Missing Values',
      difficulty: 'Easy',
      topics: [...NP, 'Descriptive Statistics'],
      patterns: ['nanmean / nanstd / count of finite values'],
      domains: ['Data quality'],
      summary: 'Per-column count, mean and sample std skipping NaNs.',
      description: md('`rows` may contain `null` (→ NaN). For each column return `[count, mean, std]` where std is the **sample** std (`ddof=1`); mean/std rounded to 4, `null` when not enough values.'),
      hints: ['`np.array(rows, dtype=float)` turns None into NaN; `np.nanmean`, `np.nanstd(ddof=1)`, `np.isfinite(...).sum(axis=0)`.'],
      signature: 'nan_stats(rows: list[list]) -> list[list]',
      solution: code`import numpy as np
import warnings

def nan_stats(rows):
    X = np.array(rows, dtype=float)
    out = []
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for j in range(X.shape[1]):
            col = X[:, j]
            n = int(np.isfinite(col).sum())
            mean = round(float(np.nanmean(col)), 4) if n >= 1 else None
            std = round(float(np.nanstd(col, ddof=1)), 4) if n >= 2 else None
            out.append([n, mean, std])
    return out
`,
      explanation: md('`np.mean` returns NaN as soon as one value is missing; the `nan*` family skips them. Sample std needs at least two values — say so instead of returning NaN.'),
      tests: [
        ex('Example', [[1, null, 5], [3, 4, null], [5, null, null]]),
        hid('All present', [[2, 4], [4, 8]]),
        hid('Column all missing', [[null, 1], [null, 2]]),
      ],
    }),
  ],
};
