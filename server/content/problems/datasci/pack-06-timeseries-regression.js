// Data Science pack 06 — time series and regression analysis: resampling,
// rolling anomalies, seasonality, autocorrelation, smoothing forecasts,
// leakage-free backtests and forecast metrics; OLS inference by hand,
// multicollinearity, interactions and logistic odds ratios.
import { datasci, frame, md, code, ex, hid } from './define.js';

const TS = ['Time Series'];
const REG = ['Regression Analysis'];

export default {
  problems: [
    frame({
      id: 'ds-weekly-resample',
      title: 'Weekly Revenue with Empty Days Filled',
      difficulty: 'Easy',
      topics: [...TS, 'Datetime', 'Missing Data'],
      patterns: ['set_index + resample'],
      domains: ['E-commerce'],
      ordered: true,
      summary: 'Resample irregular orders to Monday-start weeks; count active days.',
      description: md('Return `week (YYYY-MM-DD, the Monday), revenue, orders, active_days` for every week from the first to the last order (including weeks with no orders, zero-filled), revenue rounded to 2. `active_days` = days in that week with at least one order.'),
      hints: ['`resample("W-MON", label="left", closed="left")` — or `to_period("W-SUN").start_time` and reindex a full `date_range(freq="W-MON")`.'],
      schema: { orders: 'id INTEGER Order, placed_at TIMESTAMP When, amount DOUBLE Amount' },
      solution: `def solve(orders):
    o = orders.assign(week=orders.placed_at.dt.to_period("W-SUN").dt.start_time, day=orders.placed_at.dt.normalize())
    g = o.groupby("week").agg(revenue=("amount", "sum"), orders=("id", "size"), active_days=("day", "nunique"))
    weeks = pd.date_range(g.index.min(), g.index.max(), freq="W-MON")
    g = g.reindex(weeks, fill_value=0)
    return pd.DataFrame({"week": weeks.strftime("%Y-%m-%d"), "revenue": g.revenue.round(2).values,
                         "orders": g.orders.astype(int).values, "active_days": g.active_days.astype(int).values})
`,
      explanation: md('Time series need a complete, regular index: a missing week is a zero, not an absent row, otherwise rolling means and lags silently skip it.'),
      tests: [
        { name: 'Example', tables: { orders: [[1, '2024-01-01 09:00:00', 20], [2, '2024-01-01 18:00:00', 5.5], [3, '2024-01-06 10:00:00', 12], [4, '2024-01-22 11:00:00', 40]] } },
        { name: 'Sunday belongs to the previous week', hidden: true, tables: { orders: [[1, '2024-03-10 23:59:00', 1], [2, '2024-03-11 00:00:00', 2]] } },
        { name: 'Single order', hidden: true, tables: { orders: [[1, '2024-07-17 12:00:00', 9.99]] } },
      ],
    }),

    frame({
      id: 'ds-rolling-anomaly',
      title: 'Rolling z-Score Anomalies (No Peeking at Today)',
      difficulty: 'Medium',
      topics: [...TS, 'Window & Rolling'],
      patterns: ['shift(1) before rolling to avoid leakage'],
      domains: ['Observability'],
      ordered: true,
      summary: 'Flag days whose value is > 3σ from the trailing 7-day mean (excluding the day itself).',
      description: md('`daily(day, signups)` is complete and sorted. For each day compute the mean and std (ddof=1) of the **previous** 7 days (require all 7), z = (x − mean)/std, and `anomaly` = |z| > 3. Return `day (YYYY-MM-DD), signups, z (2 decimals, null without a full window or zero std), anomaly`.'),
      hints: ['`s.shift(1).rolling(7).mean()` — including today in its own baseline dampens the very spike you want to catch.'],
      schema: { daily: 'day DATE Day, signups INTEGER Signups' },
      solution: `def solve(daily):
    d = daily.sort_values("day").reset_index(drop=True)
    prev = d.signups.shift(1).rolling(7)
    mean, std = prev.mean(), prev.std()
    z = (d.signups - mean) / std.where(std > 0)
    return pd.DataFrame({"day": d.day.dt.strftime("%Y-%m-%d"), "signups": d.signups, "z": z.round(2), "anomaly": z.abs().gt(3).fillna(False).astype(bool)})
`,
      explanation: md('A baseline that includes the current point shrinks z for exactly the outliers you care about; shifting first makes the detector causal — what you could have computed that morning.'),
      tests: [
        { name: 'Example', tables: { daily: [['2024-01-01', 100], ['2024-01-02', 104], ['2024-01-03', 98], ['2024-01-04', 101], ['2024-01-05', 99], ['2024-01-06', 103], ['2024-01-07', 97], ['2024-01-08', 160], ['2024-01-09', 102]] } },
        { name: 'Flat baseline', hidden: true, tables: { daily: [['2024-02-01', 5], ['2024-02-02', 5], ['2024-02-03', 5], ['2024-02-04', 5], ['2024-02-05', 5], ['2024-02-06', 5], ['2024-02-07', 5], ['2024-02-08', 9]] } },
        { name: 'Drop anomaly', hidden: true, tables: { daily: [['2024-03-01', 50], ['2024-03-02', 52], ['2024-03-03', 49], ['2024-03-04', 51], ['2024-03-05', 50], ['2024-03-06', 48], ['2024-03-07', 52], ['2024-03-08', 10]] } },
      ],
    }),

    frame({
      id: 'ds-yoy-by-month',
      title: 'Year-over-Year Growth by Month',
      difficulty: 'Medium',
      topics: [...TS, 'Datetime', 'Reshaping (Pivot / Melt)'],
      patterns: ['Monthly period index + shift(12)'],
      domains: ['Retail'],
      ordered: true,
      summary: 'Monthly totals and growth vs the same month last year (null when that month is missing).',
      description: md('Return `month (YYYY-MM), sales, yoy` for every month from the first to the last sale (missing months have sales 0), where yoy = sales / sales 12 months earlier − 1 (4 decimals; null when the earlier month is outside the data or 0).'),
      hints: ['`dt.to_period("M")`, reindex a full `period_range`, then `shift(12)` on the complete series.'],
      schema: { sales: 'id INTEGER Sale, sold_on DATE Day, amount DOUBLE Amount' },
      solution: `def solve(sales):
    m = sales.groupby(sales.sold_on.dt.to_period("M"))["amount"].sum()
    idx = pd.period_range(m.index.min(), m.index.max(), freq="M")
    m = m.reindex(idx, fill_value=0.0)
    prev = m.shift(12)
    yoy = (m / prev.where(prev > 0) - 1).round(4)
    return pd.DataFrame({"month": idx.strftime("%Y-%m"), "sales": m.round(2).values, "yoy": yoy.values})
`,
      explanation: md('YoY compares like with like and cancels seasonality; `shift(12)` is only correct on a gap-free monthly index — on the raw grouped series a missing month would shift everything by one.'),
      tests: [
        { name: 'Example', tables: { sales: [[1, '2023-01-15', 100], [2, '2023-02-03', 80], [3, '2023-03-09', 90], [4, '2024-01-20', 130], [5, '2024-02-11', 60], [6, '2024-03-01', 45], [7, '2024-03-30', 45]] } },
        { name: 'Gap year', hidden: true, tables: { sales: [[1, '2022-06-01', 10], [2, '2023-08-01', 5], [3, '2023-06-15', 12]] } },
        { name: 'Zero last year', hidden: true, tables: { sales: [[1, '2023-01-01', 0], [2, '2024-01-01', 7]] } },
      ],
    }),

    datasci({
      id: 'ds-autocorrelation',
      title: 'Autocorrelation and the Weekly Cycle',
      difficulty: 'Medium',
      topics: [...TS, 'NumPy Arrays & Broadcasting'],
      patterns: ['Sample ACF'],
      domains: ['Observability'],
      summary: 'Compute the ACF up to a lag and report the dominant seasonal lag.',
      description: md('Return `[acf, best_lag]`: `acf` is the sample autocorrelation for lags 1..`max_lag` (4 decimals) using the standard estimator r_k = Σ(x_t − x̄)(x_{t+k} − x̄) / Σ(x_t − x̄)², and `best_lag` the lag ≥ 2 with the largest r_k (smallest lag on ties).'),
      hints: ['Centre once; `np.dot(c[:-k], c[k:]) / np.dot(c, c)`.'],
      signature: 'acf(x: list[float], max_lag: int) -> list',
      solution: code`import numpy as np

def acf(x, max_lag):
    c = np.asarray(x, float) - np.mean(x)
    den = np.dot(c, c)
    r = [round(float(np.dot(c[:-k], c[k:]) / den), 4) for k in range(1, max_lag + 1)]
    best = max(range(2, max_lag + 1), key=lambda k: (r[k - 1], -k))
    return [r, best]
`,
      explanation: md('Peaks in the ACF reveal seasonality (lag 7 for daily data with a weekly cycle); slow decay reveals trend. It is the first diagnostic before choosing a forecasting model or a seasonal period.'),
      tests: [
        ex('Example', [10, 12, 11, 13, 30, 31, 9, 11, 12, 12, 14, 29, 33, 10, 10, 13, 11, 12, 31, 30, 9], 8),
        hid('Alternating', [1, -1, 1, -1, 1, -1, 1, -1], 4),
        hid('Trend', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3),
      ],
    }),

    datasci({
      id: 'ds-holt-forecast',
      title: 'Exponential Smoothing and Holt’s Linear Trend',
      difficulty: 'Medium',
      topics: [...TS],
      patterns: ['Recursive level / trend updates'],
      domains: ['Supply chain'],
      summary: 'Implement SES and Holt’s method and forecast h steps ahead.',
      description: md('Return `{"ses": [...], "holt": [...]}` — h-step forecasts (4 decimals). SES: level₀ = x₀, ℓ = αx + (1−α)ℓ, forecast = final ℓ for every step. Holt: ℓ₀ = x₀, b₀ = x₁ − x₀; for t ≥ 1: ℓₜ = αxₜ + (1−α)(ℓₜ₋₁ + bₜ₋₁), bₜ = β(ℓₜ − ℓₜ₋₁) + (1−β)bₜ₋₁; forecast k = ℓ + k·b.'),
      hints: ['Loop once over the series; SES ignores trend, so it lags behind a growing series.'],
      signature: 'smooth_forecast(x: list[float], alpha: float, beta: float, h: int) -> dict',
      solution: code`def smooth_forecast(x, alpha, beta, h):
    lvl = x[0]
    for v in x[1:]:
        lvl = alpha * v + (1 - alpha) * lvl
    ses = [round(lvl, 4)] * h
    l, b = x[0], x[1] - x[0]
    for v in x[1:]:
        prev = l
        l = alpha * v + (1 - alpha) * (l + b)
        b = beta * (l - prev) + (1 - beta) * b
    return {"ses": ses, "holt": [round(l + k * b, 4) for k in range(1, h + 1)]}
`,
      explanation: md('Smoothing weights recent observations geometrically. SES forecasts a flat line; Holt adds a smoothed slope so trending demand isn’t systematically under-forecast. Holt–Winters adds a seasonal term on top.'),
      tests: [
        ex('Example', [10, 12, 13, 15, 16, 18], 0.5, 0.3, 3),
        hid('Flat series', [5, 5, 5, 5], 0.2, 0.2, 2),
        hid('Noisy decline', [100, 96, 97, 90, 88, 85, 86, 80], 0.4, 0.2, 4),
      ],
    }),

    datasci({
      id: 'ds-backtest-splits',
      title: 'Rolling-Origin Backtest Splits (No Future Leakage)',
      difficulty: 'Medium',
      topics: [...TS],
      patterns: ['Expanding window with a gap'],
      domains: ['Forecasting'],
      summary: 'Generate train/test index ranges for time-series cross-validation with a gap.',
      description: md('Given `n` observations, `initial` training size, `horizon` test size, `step` and `gap`, return a list of `[train_start, train_end, test_start, test_end]` (end exclusive). Expanding window: train always starts at 0 and ends at `initial + i·step`; the test starts `gap` after the train end; stop when the test would run past `n`. If `window` is not null use a sliding window of that length instead.'),
      hints: ['Compare with `sklearn.model_selection.TimeSeriesSplit(gap=...)` — same idea, different parametrisation.'],
      signature: 'backtest_splits(n: int, initial: int, horizon: int, step: int, gap: int, window: int | None) -> list[list[int]]',
      solution: code`def backtest_splits(n, initial, horizon, step, gap, window):
    out, end = [], initial
    while end + gap + horizon <= n:
        start = 0 if window is None else max(0, end - window)
        out.append([start, end, end + gap, end + gap + horizon])
        end += step
    return out
`,
      explanation: md('Shuffled k-fold leaks the future into training for time series. Rolling-origin evaluation mimics production (train on the past, predict the next horizon), and a gap prevents leakage through lagged features.'),
      tests: [
        ex('Example', 12, 6, 2, 2, 0, null),
        hid('With gap and window', 20, 8, 3, 3, 1, 5),
        hid('Too short', 5, 4, 2, 1, 0, null),
      ],
    }),

    datasci({
      id: 'ds-forecast-metrics',
      title: 'MAE, RMSE, MAPE, sMAPE and MASE — and When Each Breaks',
      difficulty: 'Medium',
      topics: [...TS],
      patterns: ['Scale-free metrics, zero handling'],
      domains: ['Forecasting'],
      summary: 'Compute five forecast metrics, skipping zero actuals for MAPE.',
      description: md('Given `actual`, `forecast` and the in-sample `history` (for MASE’s naive scale), return `{"mae", "rmse", "mape", "smape", "mase"}` rounded to 4. MAPE: mean |a − f|/|a| × 100 over non-zero actuals (null if none). sMAPE: mean 200·|a − f|/(|a| + |f|), counting 0 when both are 0. MASE: MAE / mean |historyₜ − historyₜ₋₁|.'),
      hints: ['Mask with `a != 0`; use `np.where` for the sMAPE denominator.'],
      signature: 'forecast_metrics(actual: list[float], forecast: list[float], history: list[float]) -> dict',
      solution: code`import numpy as np

def forecast_metrics(actual, forecast, history):
    a, f, h = (np.asarray(v, float) for v in (actual, forecast, history))
    e = np.abs(a - f)
    nz = a != 0
    denom = np.abs(a) + np.abs(f)
    smape = np.where(denom == 0, 0.0, 200 * e / np.where(denom == 0, 1, denom)).mean()
    r = lambda v: round(float(v), 4)
    return {"mae": r(e.mean()), "rmse": r(np.sqrt((e ** 2).mean())),
            "mape": r((e[nz] / np.abs(a[nz])).mean() * 100) if nz.any() else None,
            "smape": r(smape), "mase": r(e.mean() / np.abs(np.diff(h)).mean())}
`,
      explanation: md('MAPE explodes near zero and punishes over-forecasts asymmetrically; RMSE punishes big misses; MASE < 1 means you beat the naive forecast — the honest baseline for intermittent demand.'),
      tests: [
        ex('Example', [100, 120, 80, 90], [110, 115, 70, 95], [90, 95, 100, 98, 105]),
        hid('Zero actuals', [0, 0, 5], [0, 2, 4], [1, 0, 2, 1]),
        hid('Perfect', [3, 4], [3, 4], [1, 2, 3]),
      ],
    }),

    frame({
      id: 'ds-asof-price-join',
      title: 'Price at the Time of Each Trade (merge_asof)',
      difficulty: 'Medium',
      topics: [...TS, 'Merge & Join'],
      patterns: ['Backward as-of join by key with tolerance'],
      domains: ['Finance'],
      ordered: true,
      summary: 'Attach the latest quote at or before each trade, per symbol, within 5 minutes.',
      description: md('For each trade return `trade_id, symbol, qty, price, notional` where `price` is the most recent quote for the same symbol at or before the trade time, at most 5 minutes old (else null), and `notional` = qty × price rounded to 2. Sorted by trade_id.'),
      hints: ['`pd.merge_asof(trades.sort_values("ts"), quotes.sort_values("ts"), on="ts", by="symbol", tolerance=pd.Timedelta("5min"))`.'],
      schema: {
        trades: 'trade_id INTEGER Trade, symbol VARCHAR Symbol, ts TIMESTAMP Time, qty INTEGER Quantity',
        quotes: 'symbol VARCHAR Symbol, ts TIMESTAMP Time, price DOUBLE Quote',
      },
      solution: `def solve(trades, quotes):
    m = pd.merge_asof(trades.sort_values("ts"), quotes.sort_values("ts"), on="ts", by="symbol",
                      tolerance=pd.Timedelta("5min"), direction="backward")
    m["notional"] = (m.qty * m.price).round(2)
    return m.sort_values("trade_id")[["trade_id", "symbol", "qty", "price", "notional"]].reset_index(drop=True)
`,
      explanation: md('An equality join on timestamps almost never matches; the as-of join takes the latest earlier row, `by` keeps symbols apart, and the tolerance stops stale quotes from being used after a feed outage.'),
      tests: [
        { name: 'Example', tables: {
          trades: [[1, 'AAA', '2024-01-02 09:31:00', 10], [2, 'BBB', '2024-01-02 09:32:30', 5], [3, 'AAA', '2024-01-02 09:45:00', 2]],
          quotes: [['AAA', '2024-01-02 09:30:00', 101.5], ['BBB', '2024-01-02 09:32:30', 55.25], ['AAA', '2024-01-02 09:31:00', 101.75], ['BBB', '2024-01-02 09:20:00', 54]],
        } },
        { name: 'Trade before any quote', hidden: true, tables: { trades: [[1, 'X', '2024-01-01 10:00:00', 3]], quotes: [['X', '2024-01-01 10:00:01', 9]] } },
        { name: 'Exactly five minutes', hidden: true, tables: { trades: [[1, 'Y', '2024-01-01 10:05:00', 4]], quotes: [['Y', '2024-01-01 10:00:00', 2.5]] } },
      ],
    }),

    datasci({
      id: 'ds-ols-inference',
      title: 'OLS by Hand: Coefficients, Standard Errors, p-values, R²',
      difficulty: 'Hard',
      topics: [...REG, 'Linear Algebra'],
      patterns: ['β = (XᵀX)⁻¹Xᵀy, Var β = σ²(XᵀX)⁻¹'],
      domains: ['Marketing'],
      summary: 'The regression table statsmodels prints, computed with NumPy and SciPy.',
      description: md('`X` is a list of feature rows (no intercept column); add an intercept. Return `{"coef", "se", "p", "r2", "adj_r2"}` (lists in order intercept, x1, x2…; 4 decimals). σ² = RSS/(n − p) where p counts the intercept; two-sided p-values from the t distribution with n − p df.'),
      hints: ['Use `np.linalg.solve(X.T @ X, X.T @ y)`; adj R² = 1 − (1 − R²)(n − 1)/(n − p).'],
      signature: 'ols(X: list[list[float]], y: list[float]) -> dict',
      solution: code`import numpy as np
from scipy.stats import t

def ols(X, y):
    X = np.column_stack([np.ones(len(X)), np.asarray(X, float)])
    y = np.asarray(y, float)
    n, p = X.shape
    XtX_inv = np.linalg.inv(X.T @ X)
    beta = XtX_inv @ X.T @ y
    resid = y - X @ beta
    rss = resid @ resid
    sigma2 = rss / (n - p)
    se = np.sqrt(np.diag(XtX_inv) * sigma2)
    pv = 2 * t.sf(np.abs(beta / se), n - p)
    r2 = 1 - rss / ((y - y.mean()) @ (y - y.mean()))
    r = lambda v: np.round(v, 4).tolist()
    return {"coef": r(beta), "se": r(se), "p": r(pv), "r2": round(float(r2), 4), "adj_r2": round(float(1 - (1 - r2) * (n - 1) / (n - p)), 4)}
`,
      explanation: md('Interviewers ask what each column of a regression table means: the coefficient is the effect holding other features fixed, its SE comes from residual noise and feature spread, and adjusted R² penalises useless features.'),
      tests: [
        ex('Example', [[1, 3], [2, 1], [3, 4], [4, 2], [5, 5], [6, 3], [7, 6]], [5.1, 5.9, 9.2, 9.8, 13.1, 13.7, 17.2]),
        hid('One feature', [[1], [2], [3], [4], [5]], [2.2, 3.9, 6.1, 8.0, 9.8]),
        hid('Noise feature', [[1, 0.3], [2, -0.2], [3, 0.5], [4, 0.1], [5, -0.4], [6, 0.2]], [1, 2.1, 2.9, 4.2, 5, 5.9]),
      ],
    }),

    datasci({
      id: 'ds-vif',
      title: 'Detect Multicollinearity with VIF',
      difficulty: 'Medium',
      topics: [...REG],
      patterns: ['Regress each feature on the others'],
      domains: ['Real estate'],
      summary: 'Variance inflation factor per feature and the features to drop iteratively.',
      description: md('VIFⱼ = 1/(1 − R²ⱼ) where R²ⱼ is from regressing feature j on the others (with intercept). Return `[vifs, dropped]`: the initial VIFs (2 decimals; `null` for perfect collinearity) and the features removed by repeatedly dropping the highest-VIF feature while any VIF > `threshold` (feature names from `names`).'),
      hints: ['`np.linalg.lstsq` handles the auxiliary regressions; R² ≥ 1 − 1e-12 means perfect collinearity → infinite VIF.'],
      signature: 'vif(X: list[list[float]], names: list[str], threshold: float) -> list',
      solution: code`import numpy as np

def _vifs(X):
    out = []
    for j in range(X.shape[1]):
        y = X[:, j]
        A = np.column_stack([np.ones(len(X)), np.delete(X, j, axis=1)])
        beta = np.linalg.lstsq(A, y, rcond=None)[0]
        resid = y - A @ beta
        r2 = 1 - resid @ resid / ((y - y.mean()) @ (y - y.mean()))
        out.append(float("inf") if r2 >= 1 - 1e-12 else 1 / (1 - r2))
    return out

def vif(X, names, threshold):
    X = np.asarray(X, float)
    first = [None if v == float("inf") else round(v, 2) for v in _vifs(X)]
    names, dropped = list(names), []
    while X.shape[1] > 1:
        v = _vifs(X)
        j = int(np.argmax(v))
        if v[j] <= threshold:
            break
        dropped.append(names.pop(j))
        X = np.delete(X, j, axis=1)
    return [first, dropped]
`,
      explanation: md('Correlated features don’t hurt predictions but make individual coefficients unstable and their SEs huge — fatal when the model is used for interpretation. VIF > 5–10 is the usual alarm.'),
      tests: [
        ex('Example', [[1, 2.1, 5], [2, 3.9, 3], [3, 6.2, 6], [4, 8.1, 2], [5, 9.8, 7], [6, 12.2, 4]], ['sqft', 'rooms', 'age'], 5),
        hid('Perfect collinearity', [[1, 2, 1], [2, 4, 0], [3, 6, 1], [4, 8, 1], [5, 10, 0]], ['a', 'b', 'c'], 10),
        hid('Independent features', [[1, 5], [2, 3], [3, 4], [4, 1], [5, 2]], ['x', 'y'], 5),
      ],
    }),

    datasci({
      id: 'ds-logistic-odds',
      title: 'Logistic Regression Odds Ratios for a Churn Model',
      difficulty: 'Medium',
      topics: [...REG],
      patterns: ['exp(β) as an odds ratio'],
      domains: ['SaaS'],
      summary: 'Fit a logistic regression and translate coefficients into odds ratios for stakeholders.',
      description: md('Fit `sklearn.linear_model.LogisticRegression(C=1.0, max_iter=5000)` (default L2 penalty — an unpenalised fit diverges when classes are nearly separable) on standardised features (z-score with ddof=0). Return `[[name, coef, odds_ratio], ...]` sorted by |coef| descending (4 decimals), followed by the predicted churn probability for `new_user` (raw feature values, standardised with the training mean/std).'),
      hints: ['Odds ratio = exp(β): the multiplicative change in churn odds per one-SD increase.'],
      signature: 'churn_odds(X: list[list[float]], y: list[int], names: list[str], new_user: list[float]) -> list',
      solution: code`import numpy as np
from sklearn.linear_model import LogisticRegression

def churn_odds(X, y, names, new_user):
    X = np.asarray(X, float)
    mu, sd = X.mean(axis=0), X.std(axis=0)
    m = LogisticRegression(C=1.0, max_iter=5000).fit((X - mu) / sd, y)
    rows = sorted(zip(names, m.coef_[0]), key=lambda t: -abs(t[1]))
    table = [[n, round(float(c), 4), round(float(np.exp(c)), 4)] for n, c in rows]
    p = m.predict_proba(((np.asarray(new_user, float) - mu) / sd).reshape(1, -1))[0, 1]
    return [table, round(float(p), 4)]
`,
      explanation: md('Coefficients live in log-odds; exp(β) converts them to "odds multiply by 1.8 per SD", which stakeholders understand. Standardising makes magnitudes comparable across features with different units.'),
      tests: [
        ex('Example', [[2, 30], [1, 5], [8, 40], [0, 2], [6, 25], [1, 3], [9, 50], [3, 8], [7, 20], [2, 4]], [1, 0, 1, 0, 1, 0, 1, 1, 0, 0], ['tickets', 'days_inactive'], [5, 15]),
        hid('One strong feature', [[0], [1], [2], [3], [4], [5], [6], [7]], [0, 0, 1, 0, 1, 1, 0, 1], ['logins'], [3.5]),
        hid('Three features', [[1, 0, 5], [2, 1, 3], [3, 0, 4], [4, 1, 1], [5, 0, 2], [6, 1, 0], [2, 1, 4], [5, 0, 1]], [0, 0, 0, 1, 1, 1, 0, 1], ['a', 'b', 'c'], [3, 1, 2]),
      ],
    }),

    datasci({
      id: 'ds-interaction-effect',
      title: 'Does the Discount Work Differently on Mobile? (Interaction Terms)',
      difficulty: 'Hard',
      topics: [...REG, 'A/B Testing & Experiments'],
      patterns: ['y ~ a + b + a:b'],
      domains: ['E-commerce'],
      summary: 'Fit a regression with an interaction and read the conditional effects.',
      description: md('`discount` and `mobile` are 0/1, `spend` continuous. Fit OLS spend ~ 1 + discount + mobile + discount·mobile. Return `[coefs, effect_desktop, effect_mobile]` (4 decimals): the four coefficients in that order, the discount effect on desktop (β_discount) and on mobile (β_discount + β_interaction).'),
      hints: ['`np.linalg.lstsq` on the design matrix `[1, d, m, d*m]`. With binary features this equals the four cell means.'],
      signature: 'interaction(discount: list[int], mobile: list[int], spend: list[float]) -> list',
      solution: code`import numpy as np

def interaction(discount, mobile, spend):
    d, m, y = (np.asarray(v, float) for v in (discount, mobile, spend))
    X = np.column_stack([np.ones_like(d), d, m, d * m])
    b = np.linalg.lstsq(X, y, rcond=None)[0]
    return [np.round(b, 4).tolist(), round(float(b[1]), 4), round(float(b[1] + b[3]), 4)]
`,
      explanation: md('Without the interaction the model forces one average discount effect on every platform. With it, β_discount is the desktop effect and β_interaction is how much the effect differs on mobile — heterogeneous treatment effects in their simplest form.'),
      tests: [
        ex('Example', [0, 0, 1, 1, 0, 0, 1, 1], [0, 0, 0, 0, 1, 1, 1, 1], [50, 54, 60, 62, 40, 42, 41, 43]),
        hid('No interaction', [0, 1, 0, 1, 0, 1, 0, 1], [0, 0, 1, 1, 0, 0, 1, 1], [10, 15, 20, 25, 11, 16, 21, 26]),
        hid('Opposite effects', [0, 1, 0, 1], [0, 0, 1, 1], [5, 9, 9, 5]),
      ],
    }),
  ],
};
