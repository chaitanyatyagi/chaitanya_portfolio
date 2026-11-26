// Data Science pack 07 — visualization with matplotlib and seaborn. You
// return a Figure; the provided describe(fig) inspector (FIG_PRELUDE) turns
// it into titles, labels, scales, line data, bar heights, point counts, tick
// labels, legend entries and text annotations, so a chart is graded on what
// it shows (not colours or pixels). The run() driver builds the DataFrame.
import { datasci, md, code, ex, hid, FIG_PRELUDE } from './define.js';

const VIZ = ['Visualization (matplotlib / seaborn)'];

// Every plot problem: prelude + the user's function + a run() driver.
const viz = (p) => datasci({
  topics: VIZ,
  domains: ['Analytics'],
  prelude: FIG_PRELUDE,
  runSignature: 'run(rows: list[list]) -> list[dict]',
  ...p,
});

export default {
  problems: [
    viz({
      id: 'ds-viz-trend-with-average',
      title: 'Daily Revenue with a 7-Day Rolling Average',
      difficulty: 'Easy',
      patterns: ['Two labelled lines on one Axes'],
      summary: 'Plot raw daily revenue and its rolling mean, with title, axis labels and a legend.',
      description: md('Write `plot_revenue(df)` returning a Figure with one Axes: a line labelled `daily` (x = day index 0..n−1, y = revenue) and a line labelled `7-day avg` (rolling mean, window 7, `min_periods=1`). Title `Revenue`, x label `day`, y label `revenue ($)`, and a legend.'),
      hints: ['`fig, ax = plt.subplots()`; `ax.plot(x, y, label=...)`; `ax.legend()`. Unlabelled lines are ignored by the grader.'],
      signature: 'plot_revenue(df: pd.DataFrame) -> plt.Figure',
      starter: code`import pandas as pd

def plot_revenue(df):
    fig, ax = plt.subplots()
    # Plot df["revenue"] and its 7-day rolling mean
    return fig
`,
      solution: code`import pandas as pd

def plot_revenue(df):
    fig, ax = plt.subplots()
    x = range(len(df))
    ax.plot(x, df["revenue"], label="daily")
    ax.plot(x, df["revenue"].rolling(7, min_periods=1).mean(), label="7-day avg")
    ax.set_title("Revenue")
    ax.set_xlabel("day")
    ax.set_ylabel("revenue ($)")
    ax.legend()
    return fig
`,
      driver: `def run(rows):
    return describe(plot_revenue(pd.DataFrame(rows, columns=["revenue"])))`,
      explanation: md('A rolling average shows the trend behind day-to-day noise; plotting both keeps the raw data honest. Labels, title and legend are what make a chart readable without its author.'),
      tests: [
        ex('Example', [[100], [120], [90], [130], [110], [150], [95], [140], [160]]),
        hid('Short series', [[5], [7]]),
        hid('Flat', [[3], [3], [3], [3], [3], [3], [3], [3]]),
      ],
    }),

    viz({
      id: 'ds-viz-sorted-bars',
      title: 'Top Categories as a Sorted Bar Chart',
      difficulty: 'Easy',
      patterns: ['Aggregate → sort → bar'],
      summary: 'Bar chart of revenue per category, largest first, showing only the top 5.',
      description: md('`plot_top(df)` gets columns `category, revenue` (several rows per category). Sum per category, keep the top 5 by total (ties: category name ascending), and draw vertical bars largest first with the category names as tick labels. Title `Top categories`, y label `revenue`.'),
      hints: ['`groupby().sum().reset_index()`, `sort_values(["revenue","category"], ascending=[False, True]).head(5)`, `ax.bar(names, totals)`.'],
      signature: 'plot_top(df: pd.DataFrame) -> plt.Figure',
      solution: code`import pandas as pd

def plot_top(df):
    t = df.groupby("category", as_index=False)["revenue"].sum()
    t = t.sort_values(["revenue", "category"], ascending=[False, True]).head(5)
    fig, ax = plt.subplots()
    ax.bar(t["category"], t["revenue"])
    ax.set_title("Top categories")
    ax.set_ylabel("revenue")
    return fig
`,
      driver: `def run(rows):
    return describe(plot_top(pd.DataFrame(rows, columns=["category", "revenue"])))`,
      explanation: md('Sorted bars let readers rank at a glance; alphabetical order makes them hunt. Cutting to the top N (and saying so in the title) beats a 40-bar chart nobody can read.'),
      tests: [
        ex('Example', [['books', 120], ['toys', 80], ['books', 30], ['garden', 200], ['music', 60], ['tools', 95], ['games', 95], ['toys', 15]]),
        hid('Fewer than five', [['a', 1], ['b', 2]]),
        hid('Ties at the cut', [['e', 5], ['d', 5], ['c', 5], ['b', 5], ['a', 5], ['f', 5]]),
      ],
    }),

    viz({
      id: 'ds-viz-histogram-bins',
      title: 'Histogram with Fixed Bin Edges',
      difficulty: 'Easy',
      patterns: ['hist with explicit bins'],
      summary: 'Distribution of session lengths with bins of width 5 from 0 to the max.',
      description: md('`plot_sessions(df)` (column `minutes`) draws a histogram with bin edges 0, 5, 10, … up to the first multiple of 5 strictly greater than the maximum. Title `Session length`, x label `minutes`, y label `sessions`.'),
      hints: ['`edges = np.arange(0, (max // 5 + 1) * 5 + 1, 5)`; `ax.hist(values, bins=edges)`.'],
      signature: 'plot_sessions(df: pd.DataFrame) -> plt.Figure',
      solution: code`import numpy as np
import pandas as pd

def plot_sessions(df):
    m = df["minutes"].max()
    edges = np.arange(0, (m // 5 + 1) * 5 + 1, 5)
    fig, ax = plt.subplots()
    ax.hist(df["minutes"], bins=edges)
    ax.set_title("Session length")
    ax.set_xlabel("minutes")
    ax.set_ylabel("sessions")
    return fig
`,
      driver: `def run(rows):
    return describe(plot_sessions(pd.DataFrame(rows, columns=["minutes"])))`,
      explanation: md('Default bin counts change the story with every dataset; explicit, round-number edges make histograms comparable over time and easy to read.'),
      tests: [
        ex('Example', [[1], [3], [4], [6], [7], [8], [12], [14], [22]]),
        hid('Exact multiple', [[0], [5], [10]]),
        hid('Single value', [[2]]),
      ],
    }),

    viz({
      id: 'ds-viz-scatter-fit',
      title: 'Scatter Plot with a Least-Squares Fit Line',
      difficulty: 'Medium',
      patterns: ['scatter + polyfit line'],
      summary: 'Ad spend vs revenue with the fitted line and its equation in the title.',
      description: md('`plot_fit(df)` (columns `spend, revenue`) draws a scatter of all points and a line labelled `fit` evaluated at the minimum and maximum spend (2 points) using `np.polyfit(spend, revenue, 1)`. Title `y = {slope:.2f}x + {intercept:.2f}`; x label `spend`, y label `revenue`; legend.'),
      hints: ['`ax.scatter(...)` is counted in `points`; the fit is a labelled line.'],
      signature: 'plot_fit(df: pd.DataFrame) -> plt.Figure',
      solution: code`import numpy as np
import pandas as pd

def plot_fit(df):
    slope, intercept = np.polyfit(df["spend"], df["revenue"], 1)
    xs = np.array([df["spend"].min(), df["spend"].max()])
    fig, ax = plt.subplots()
    ax.scatter(df["spend"], df["revenue"])
    ax.plot(xs, slope * xs + intercept, label="fit")
    ax.set_title(f"y = {slope:.2f}x + {intercept:.2f}")
    ax.set_xlabel("spend")
    ax.set_ylabel("revenue")
    ax.legend()
    return fig
`,
      driver: `def run(rows):
    return describe(plot_fit(pd.DataFrame(rows, columns=["spend", "revenue"])))`,
      explanation: md('A fit line turns "looks related" into a number; putting the equation in the title saves readers from eyeballing slopes. Two endpoints are enough for a straight line.'),
      tests: [
        ex('Example', [[1, 3.1], [2, 4.9], [3, 7.2], [4, 8.8], [5, 11.1]]),
        hid('Negative slope', [[0, 10], [1, 8], [2, 6.5], [3, 3.9]]),
        hid('Noisy', [[10, 5], [20, 30], [30, 18], [40, 45], [50, 39], [60, 70]]),
      ],
    }),

    viz({
      id: 'ds-viz-small-multiples',
      title: 'Small Multiples: One Panel per Region',
      difficulty: 'Medium',
      patterns: ['subplots(1, n, sharey=True)'],
      summary: 'One line chart per region instead of a spaghetti plot.',
      description: md('`plot_regions(df)` (columns `region, month, users`) draws one Axes per region, regions in alphabetical order, side by side with a shared y axis. Each Axes: title = region name, one line labelled `users` with x = month and y = users (sorted by month), x label `month`. Only the first Axes gets the y label `users`.'),
      hints: ['`fig, axes = plt.subplots(1, n, sharey=True, squeeze=False)`; iterate `zip(axes[0], regions)`.'],
      signature: 'plot_regions(df: pd.DataFrame) -> plt.Figure',
      solution: code`import pandas as pd

def plot_regions(df):
    regions = sorted(df["region"].unique())
    fig, axes = plt.subplots(1, len(regions), sharey=True, squeeze=False)
    for ax, r in zip(axes[0], regions):
        d = df[df["region"] == r].sort_values("month")
        ax.plot(d["month"], d["users"], label="users")
        ax.set_title(r)
        ax.set_xlabel("month")
    axes[0][0].set_ylabel("users")
    return fig
`,
      driver: `def run(rows):
    return describe(plot_regions(pd.DataFrame(rows, columns=["region", "month", "users"])))`,
      explanation: md('Many overlapping series are unreadable; small multiples with a shared scale let readers compare shapes and levels honestly. Shared y avoids every panel looking equally dramatic.'),
      tests: [
        ex('Example', [['EU', 1, 10], ['US', 1, 30], ['EU', 2, 14], ['US', 2, 28], ['EU', 3, 19], ['US', 3, 35], ['APAC', 2, 5], ['APAC', 1, 2], ['APAC', 3, 9]]),
        hid('Single region', [['X', 2, 4], ['X', 1, 3]]),
        hid('Unsorted months', [['B', 3, 1], ['A', 2, 2], ['B', 1, 3], ['A', 1, 4], ['B', 2, 5], ['A', 3, 6]]),
      ],
    }),

    viz({
      id: 'ds-viz-log-scale',
      title: 'When to Use a Log Scale',
      difficulty: 'Easy',
      patterns: ['set_yscale("log") for multiplicative data'],
      summary: 'Plot user growth on a log y axis when values span orders of magnitude.',
      description: md('`plot_growth(df)` (columns `week, users`) draws a line labelled `users`. If max/min of users is ≥ 100 use a log y scale and title `Users (log scale)`, otherwise linear with title `Users`. x label `week`.'),
      hints: ['`ax.set_yscale("log")`; the grader reads `yscale`.'],
      signature: 'plot_growth(df: pd.DataFrame) -> plt.Figure',
      solution: code`import pandas as pd

def plot_growth(df):
    fig, ax = plt.subplots()
    ax.plot(df["week"], df["users"], label="users")
    ax.set_xlabel("week")
    if df["users"].max() / df["users"].min() >= 100:
        ax.set_yscale("log")
        ax.set_title("Users (log scale)")
    else:
        ax.set_title("Users")
    return fig
`,
      driver: `def run(rows):
    return describe(plot_growth(pd.DataFrame(rows, columns=["week", "users"])))`,
      explanation: md('On a linear axis, exponential growth looks flat then vertical; on a log axis a constant growth rate is a straight line, and slowing growth becomes visible. Always say the scale is logarithmic.'),
      tests: [
        ex('Example', [[1, 10], [2, 40], [3, 160], [4, 700], [5, 2900]]),
        hid('Linear range', [[1, 50], [2, 60], [3, 75]]),
        hid('Exactly 100x', [[1, 1], [2, 100]]),
      ],
    }),

    viz({
      id: 'ds-viz-seaborn-bar',
      title: 'seaborn barplot: Totals Without Error Bars',
      difficulty: 'Medium',
      patterns: ['sns.barplot(estimator=..., errorbar=None, order=...)'],
      summary: 'Use seaborn to plot total orders per weekday in calendar order.',
      description: md('`plot_weekdays(df)` (columns `weekday, orders`, weekdays as `Mon`…`Sun`, several rows each) uses `seaborn.barplot` to plot the **sum** of orders per weekday in calendar order Mon → Sun (only weekdays present), with no error bars. Title `Orders by weekday`, x label `weekday`, y label `orders`.'),
      hints: ['seaborn defaults to the mean with a 95% CI: pass `estimator="sum"`, `errorbar=None`, `order=[...]`. Pass `ax=` and return `ax.figure`.'],
      signature: 'plot_weekdays(df: pd.DataFrame) -> plt.Figure',
      solution: code`import pandas as pd
import seaborn as sns

DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

def plot_weekdays(df):
    fig, ax = plt.subplots()
    order = [d for d in DAYS if d in set(df["weekday"])]
    sns.barplot(data=df, x="weekday", y="orders", estimator="sum", errorbar=None, order=order, ax=ax)
    ax.set_title("Orders by weekday")
    ax.set_xlabel("weekday")
    ax.set_ylabel("orders")
    return fig
`,
      driver: `def run(rows):
    return describe(plot_weekdays(pd.DataFrame(rows, columns=["weekday", "orders"])))`,
      explanation: md('seaborn’s barplot is a statistical plot: by default each bar is a mean with a bootstrapped CI — great for experiments, wrong for totals. Categorical order must be stated or you get first-seen order.'),
      tests: [
        ex('Example', [['Wed', 5], ['Mon', 3], ['Mon', 4], ['Sun', 9], ['Fri', 2], ['Wed', 1]]),
        hid('All days', [['Sun', 1], ['Sat', 2], ['Fri', 3], ['Thu', 4], ['Wed', 5], ['Tue', 6], ['Mon', 7]]),
        hid('One day', [['Tue', 8], ['Tue', 2]]),
      ],
    }),

    viz({
      id: 'ds-viz-annotate-peak',
      title: 'Annotate the Peak',
      difficulty: 'Medium',
      patterns: ['ax.annotate with formatted text'],
      summary: 'Draw a line chart and call out the maximum with an annotation.',
      description: md('`plot_peak(df)` (columns `hour, requests`) draws a line labelled `requests` (sorted by hour) and annotates the maximum point (first one on ties) with the text `peak: {requests} at {hour}:00` using `ax.annotate`. Title `Requests per hour`, x label `hour`, y label `requests`.'),
      hints: ['`i = d["requests"].idxmax()`; `ax.annotate(text, xy=(x, y), xytext=(x, y * 1.1), arrowprops={})`.'],
      signature: 'plot_peak(df: pd.DataFrame) -> plt.Figure',
      solution: code`import pandas as pd

def plot_peak(df):
    d = df.sort_values("hour").reset_index(drop=True)
    i = d["requests"].idxmax()
    h, r = int(d.loc[i, "hour"]), int(d.loc[i, "requests"])
    fig, ax = plt.subplots()
    ax.plot(d["hour"], d["requests"], label="requests")
    ax.annotate(f"peak: {r} at {h}:00", xy=(h, r), xytext=(h, r * 1.1), arrowprops={"arrowstyle": "->"})
    ax.set_title("Requests per hour")
    ax.set_xlabel("hour")
    ax.set_ylabel("requests")
    return fig
`,
      driver: `def run(rows):
    return describe(plot_peak(pd.DataFrame(rows, columns=["hour", "requests"])))`,
      explanation: md('Annotations carry the message ("traffic peaks at 14:00") so the reader doesn’t have to find it. Use them sparingly: one callout per insight.'),
      tests: [
        ex('Example', [[9, 120], [10, 180], [11, 240], [12, 210], [13, 260], [14, 190]]),
        hid('Tie keeps the first', [[3, 50], [1, 50], [2, 10]]),
        hid('Single hour', [[0, 7]]),
      ],
    }),

    viz({
      id: 'ds-viz-correlation-heatmap',
      title: 'Annotated Correlation Heatmap',
      difficulty: 'Medium',
      patterns: ['df.corr() → sns.heatmap(annot=True, fmt=".2f")'],
      topics: [...VIZ, 'Descriptive Statistics'],
      summary: 'Pearson correlations of numeric columns as a labelled heatmap.',
      description: md('`plot_corr(df)` draws `seaborn.heatmap` of `df.corr()` (numeric columns, Pearson) with `annot=True`, `fmt=".2f"`, `vmin=-1`, `vmax=1`, `cmap="vlag"`, `cbar=False`. Title `Correlation`. The grader reads the tick labels and the annotation texts.'),
      hints: ['`sns.heatmap(c, annot=True, fmt=".2f", vmin=-1, vmax=1, cmap="vlag", cbar=False, ax=ax)`. A diverging map centred at 0 makes sign obvious.'],
      signature: 'plot_corr(df: pd.DataFrame) -> plt.Figure',
      solution: code`import pandas as pd
import seaborn as sns

def plot_corr(df):
    fig, ax = plt.subplots()
    sns.heatmap(df.corr(numeric_only=True), annot=True, fmt=".2f", vmin=-1, vmax=1, cmap="vlag", cbar=False, ax=ax)
    ax.set_title("Correlation")
    return fig
`,
      driver: `def run(rows):
    return describe(plot_corr(pd.DataFrame(rows[1:], columns=rows[0])))`,
      explanation: md('Fixing the colour range to [−1, 1] with a diverging palette keeps 0.2 from looking as alarming as 0.9; annotating values avoids squinting at a colour bar.'),
      tests: [
        ex('Example', [['price', 'ads', 'sales'], [10, 1, 100], [12, 3, 130], [9, 2, 115], [15, 5, 160], [11, 4, 150]]),
        hid('Perfect negatives', [['a', 'b'], [1, 10], [2, 8], [3, 6]]),
        hid('Three uncorrelated-ish', [['x', 'y', 'z'], [1, 5, 2], [2, 3, 9], [3, 6, 4], [4, 2, 7], [5, 4, 1]]),
      ],
    }),

    viz({
      id: 'ds-viz-stacked-share',
      title: '100% Stacked Bars: Share of Traffic by Channel',
      difficulty: 'Hard',
      patterns: ['Normalise rows, stack with bottom='],
      topics: [...VIZ, 'Reshaping (Pivot / Melt)'],
      summary: 'Per month, each channel’s share of sessions as stacked bars that sum to 1.',
      description: md('`plot_share(df)` (columns `month, channel, sessions`) pivots to month × channel (months sorted, channels alphabetical, missing = 0), normalises each month to shares summing to 1, and draws stacked vertical bars — one `ax.bar` call per channel with `label=channel` and `bottom=` the cumulative share so far — with months as tick labels. Title `Traffic share`, y label `share`, legend.'),
      hints: ['`pivot_table(..., aggfunc="sum", fill_value=0)`; `share = p.div(p.sum(axis=1), axis=0)`; keep a running `bottom` array.'],
      signature: 'plot_share(df: pd.DataFrame) -> plt.Figure',
      solution: code`import numpy as np
import pandas as pd

def plot_share(df):
    p = df.pivot_table(index="month", columns="channel", values="sessions", aggfunc="sum", fill_value=0).sort_index()
    p = p[sorted(p.columns)]
    share = p.div(p.sum(axis=1), axis=0)
    fig, ax = plt.subplots()
    bottom = np.zeros(len(share))
    for ch in share.columns:
        ax.bar(share.index.astype(str), share[ch].values, bottom=bottom, label=ch)
        bottom += share[ch].values
    ax.set_title("Traffic share")
    ax.set_ylabel("share")
    ax.legend()
    return fig
`,
      driver: `def run(rows):
    return describe(plot_share(pd.DataFrame(rows, columns=["month", "channel", "sessions"])))`,
      explanation: md('Stacked absolute bars hide changes in mix when totals move; normalising to 100% isolates composition. The trade-off: only the bottom segment has a common baseline, so keep the channel count small.'),
      tests: [
        ex('Example', [['2024-01', 'ads', 30], ['2024-01', 'seo', 50], ['2024-01', 'email', 20], ['2024-02', 'ads', 60], ['2024-02', 'seo', 40]]),
        hid('One channel', [['2024-05', 'seo', 7], ['2024-04', 'seo', 3]]),
        hid('Duplicates summed', [['m1', 'b', 1], ['m1', 'b', 1], ['m1', 'a', 2]]),
      ],
    }),
  ],
};
