// Data Science pack 01 — pandas core, modelled on question TYPES that
// StrataScratch attributes to companies (titles cited in each source; data,
// wording and twists are original): selection, groupby, transform, joins,
// anti-joins, string filters, ranking and simple time arithmetic.
import { frame, md } from './define.js';
import { ss, tag } from './sources.js';

export default {
  problems: [
    frame({
      id: 'ds-unique-neighbourhoods',
      title: 'Every Neighbourhood With a Listing',
      difficulty: 'Easy',
      topics: ['Selection & Filtering', 'Deduplication', 'Missing Data'],
      patterns: ['dropna + unique'],
      domains: ['Travel / Hospitality'],
      ...tag(ss('Airbnb', 'Find all neighborhoods present in this dataset', 'pandas1')),
      ordered: true,
      summary: 'Distinct, non-missing neighbourhood names, alphabetically.',
      description: md('Return one column `neighbourhood` with each distinct non-null neighbourhood in `listings`, trimmed of surrounding spaces and sorted alphabetically. Blank strings count as missing.'),
      hints: ['`str.strip()`, replace `""` with `pd.NA`, `dropna()`, `drop_duplicates()`, `sort_values()`.'],
      schema: { listings: 'id INTEGER Listing, city VARCHAR City, neighbourhood VARCHAR Neighbourhood (nullable)' },
      solution: `def solve(listings):
    n = listings["neighbourhood"].str.strip().replace("", pd.NA).dropna()
    return pd.DataFrame({"neighbourhood": sorted(n.unique())})
`,
      explanation: md('Real-world categoricals carry stray spaces and empty strings; normalise before deduplicating or `"Soho"` and `"Soho "` count twice.'),
      tests: [
        { name: 'Example', tables: { listings: [[1, 'NYC', 'Soho'], [2, 'NYC', 'Soho '], [3, 'NYC', null], [4, 'SF', 'Mission'], [5, 'SF', '']] } },
        { name: 'All missing but one', hidden: true, tables: { listings: [[1, 'A', null], [2, 'A', '  '], [3, 'B', 'Zed']] } },
        { name: 'Case is kept distinct', hidden: true, tables: { listings: [[1, 'A', 'east'], [2, 'A', 'East']] } },
      ],
    }),

    frame({
      id: 'ds-top-ranked-tracks',
      title: 'Top-Ranked Tracks with Deterministic Ties',
      difficulty: 'Easy',
      topics: ['Sorting & Ranking', 'GroupBy & Aggregation'],
      patterns: ['Aggregate then multi-key sort + head'],
      domains: ['Music / Streaming'],
      ...tag(ss('Spotify', 'Top 10 Ranked Songs', 'pandas1')),
      ordered: true,
      summary: 'Tracks that reached position 1 most often — top 3, ties by name.',
      description: md('`charts` has one row per track per day with its chart `position`. Return `track` and `days_at_one` (days at position 1) for the 3 tracks with the most days at #1, ordered by `days_at_one` descending then `track` ascending. Tracks never at #1 are excluded.'),
      hints: ['Filter `position == 1`, `value_counts()` or `groupby().size()`, then `sort_values([...], ascending=[False, True]).head(3)`.'],
      schema: { charts: 'day DATE Chart day, track VARCHAR Track, position INTEGER Position' },
      solution: `def solve(charts):
    top = charts[charts["position"] == 1].groupby("track").size().reset_index(name="days_at_one")
    return top.sort_values(["days_at_one", "track"], ascending=[False, True]).head(3).reset_index(drop=True)
`,
      explanation: md('Ranking questions hinge on tie-breaking: sorting by several keys with per-key direction makes the answer deterministic.'),
      tests: [
        { name: 'Example', tables: { charts: [['2024-01-01', 'Echo', 1], ['2024-01-02', 'Echo', 1], ['2024-01-03', 'Drift', 1], ['2024-01-01', 'Drift', 2], ['2024-01-04', 'Bloom', 1], ['2024-01-05', 'Alto', 1], ['2024-01-06', 'Drift', 1]] } },
        { name: 'Fewer than three', hidden: true, tables: { charts: [['2024-02-01', 'Solo', 1], ['2024-02-01', 'Other', 2]] } },
        { name: 'Ties at the cut', hidden: true, tables: { charts: [['2024-03-01', 'C', 1], ['2024-03-02', 'B', 1], ['2024-03-03', 'A', 1], ['2024-03-04', 'D', 1]] } },
      ],
    }),

    frame({
      id: 'ds-cheapest-per-city',
      title: 'Cheapest Listing per City (with Its Id)',
      difficulty: 'Easy',
      topics: ['GroupBy & Aggregation', 'Sorting & Ranking'],
      patterns: ['idxmin per group'],
      domains: ['Travel / Hospitality'],
      ...tag(ss('Airbnb', 'Cheapest Properties', 'pandas1')),
      summary: 'Return the minimum price per city and which listing has it (lowest id on ties).',
      description: md('Return `city`, `min_price` and `listing_id` — the cheapest listing in each city (ties: lowest `id`). Listings with a missing price are ignored.'),
      hints: ['Sort by `[city, price, id]` and `drop_duplicates("city")`, or `groupby().idxmin()` after sorting by id.'],
      schema: { listings: 'id INTEGER Listing, city VARCHAR City, price DOUBLE Nightly price (nullable)' },
      solution: `def solve(listings):
    l = listings.dropna(subset=["price"]).sort_values(["city", "price", "id"])
    first = l.drop_duplicates("city")
    return first.rename(columns={"price": "min_price", "id": "listing_id"})[["city", "min_price", "listing_id"]]
`,
      explanation: md('"Min value plus the row it came from" is arg-min per group; sorting and keeping the first row per key is the most readable way, and the sort order encodes the tie-break.'),
      tests: [
        { name: 'Example', tables: { listings: [[1, 'Rome', 120], [2, 'Rome', 95.5], [3, 'Oslo', 210], [4, 'Rome', 95.5], [5, 'Oslo', null]] } },
        { name: 'City with only missing prices', hidden: true, tables: { listings: [[1, 'X', null], [2, 'Y', 10]] } },
        { name: 'Single listing', hidden: true, tables: { listings: [[7, 'Lima', 33.3]] } },
      ],
    }),

    frame({
      id: 'ds-salary-vs-dept-avg',
      title: 'Each Salary Next to Its Department Average',
      difficulty: 'Medium',
      topics: ['GroupBy & Aggregation', 'Apply & Vectorization'],
      patterns: ['groupby().transform()'],
      domains: ['HR / People'],
      ...tag(ss('Salesforce', 'Average Salaries', 'pandas1')),
      summary: 'Keep every employee row and add department average and the gap to it.',
      description: md('Return `department`, `name`, `salary`, `dept_avg` (department mean, 2 decimals) and `vs_avg` (`salary − dept_avg`, 2 decimals) for every employee.'),
      hints: ['`groupby("department")["salary"].transform("mean")` broadcasts the group mean back to each row.'],
      schema: { employees: 'name VARCHAR Name, department VARCHAR Department, salary DOUBLE Salary' },
      solution: `def solve(employees):
    e = employees.copy()
    e["dept_avg"] = e.groupby("department")["salary"].transform("mean").round(2)
    e["vs_avg"] = (e["salary"] - e["dept_avg"]).round(2)
    return e[["department", "name", "salary", "dept_avg", "vs_avg"]]
`,
      explanation: md('`transform` returns a result aligned to the original rows — pandas’ equivalent of `AVG(...) OVER (PARTITION BY …)` — avoiding an aggregate-then-merge round trip.'),
      tests: [
        { name: 'Example', tables: { employees: [['Ann', 'Eng', 120], ['Bob', 'Eng', 100], ['Cy', 'Ops', 70], ['Dee', 'Eng', 95]] } },
        { name: 'Single-person department', hidden: true, tables: { employees: [['Q', 'Solo', 50]] } },
        { name: 'Non-terminating mean', hidden: true, tables: { employees: [['a', 'X', 1], ['b', 'X', 1], ['c', 'X', 2]] } },
      ],
    }),

    frame({
      id: 'ds-channel-cost-per-customer',
      title: 'Cost per Acquired Customer by Channel',
      difficulty: 'Medium',
      topics: ['GroupBy & Aggregation', 'Selection & Filtering', 'Sorting & Ranking'],
      patterns: ['Filter years, sum, ratio'],
      domains: ['Marketing'],
      ...tag(ss('Uber', 'Advertising Channel Effectiveness', 'pandas1')),
      ordered: true,
      summary: 'Spend ÷ customers per channel over 2017–2018, most efficient first.',
      description: md('Using only years 2017 and 2018, return `channel` and `cost_per_customer` (total spend ÷ total customers acquired, 2 decimals), ordered from cheapest to most expensive. Channels that acquired no customers in those years are excluded.'),
      hints: ['`isin([2017, 2018])`, `groupby().sum()`, divide, filter out zero denominators.'],
      schema: { ads: 'year INTEGER Year, channel VARCHAR Channel, spend DOUBLE Spend, customers INTEGER Customers acquired' },
      solution: `def solve(ads):
    a = ads[ads["year"].isin([2017, 2018])].groupby("channel")[["spend", "customers"]].sum().reset_index()
    a = a[a["customers"] > 0]
    a["cost_per_customer"] = (a["spend"] / a["customers"]).round(2)
    return a.sort_values(["cost_per_customer", "channel"])[["channel", "cost_per_customer"]]
`,
      explanation: md('Ratio of sums, not mean of ratios: averaging yearly cost-per-customer would weight a tiny year as much as a big one.'),
      tests: [
        { name: 'Example', tables: { ads: [[2016, 'tv', 900, 3], [2017, 'tv', 500, 10], [2018, 'tv', 700, 20], [2017, 'radio', 100, 2], [2018, 'search', 300, 0]] } },
        { name: 'Ratio of sums', hidden: true, tables: { ads: [[2017, 'x', 10, 1], [2018, 'x', 1000, 99]] } },
        { name: 'Ties by name', hidden: true, tables: { ads: [[2017, 'b', 10, 1], [2017, 'a', 20, 2]] } },
      ],
    }),

    frame({
      id: 'ds-latest-page-state',
      title: 'Which Pages Are Active Right Now?',
      difficulty: 'Medium',
      topics: ['Sorting & Ranking', 'Deduplication', 'Datetime'],
      patterns: ['Latest row per key'],
      domains: ['Content platforms'],
      summary: 'From a log of status changes, keep pages whose most recent status is "on".',
      description: md('`changes` logs `page_id`, `changed_at` and `status` (`on`/`off`). Return `page_id` for pages whose latest change is `on`, sorted ascending. Ties on time go to the later row (higher `seq`).'),
      hints: ['Sort by `[page_id, changed_at, seq]`, keep the last row per page.'],
      schema: { changes: 'seq INTEGER Log order, page_id INTEGER Page, changed_at TIMESTAMP When, status VARCHAR on / off' },
      solution: `def solve(changes):
    last = changes.sort_values(["page_id", "changed_at", "seq"]).drop_duplicates("page_id", keep="last")
    return last[last["status"] == "on"][["page_id"]].sort_values("page_id")
`,
      explanation: md('Current state from an event log = latest event per key. A sequence column breaks timestamp ties deterministically, which real logs need.'),
      tests: [
        { name: 'Example', tables: { changes: [[1, 1, '2024-01-01 10:00:00', 'on'], [2, 1, '2024-01-02 10:00:00', 'off'], [3, 2, '2024-01-01 09:00:00', 'off'], [4, 2, '2024-01-03 09:00:00', 'on'], [5, 3, '2024-01-01 00:00:00', 'on']] } },
        { name: 'Same-second flip', hidden: true, tables: { changes: [[1, 9, '2024-05-05 05:05:05', 'off'], [2, 9, '2024-05-05 05:05:05', 'on']] } },
        { name: 'All off', hidden: true, tables: { changes: [[1, 4, '2024-01-01 00:00:00', 'on'], [2, 4, '2024-01-01 00:00:01', 'off'], [3, 5, '2024-01-01 00:00:00', 'on']] } },
      ],
    }),

    frame({
      id: 'ds-earnings-weekday-hour',
      title: 'Average Earnings by Weekday and Hour',
      difficulty: 'Medium',
      topics: ['Datetime', 'GroupBy & Aggregation'],
      patterns: ['dt accessors as group keys'],
      domains: ['Delivery / Logistics'],
      ...tag(ss('DoorDash', 'Avg Earnings per Weekday and Hour', 'pandas2')),
      ordered: true,
      summary: 'Earnings = order total + tip − discount; average it per (weekday, hour).',
      description: md('Each delivery earns `order_total + tip − discount`. Return `weekday` (0 = Monday), `hour` (of `delivered_at`) and `avg_earnings` (2 decimals), ordered by weekday then hour.'),
      hints: ['`dt.dayofweek`, `dt.hour`; compute the earning column first.'],
      schema: { deliveries: 'id INTEGER Delivery, delivered_at TIMESTAMP Delivered, order_total DOUBLE Order total, tip DOUBLE Tip, discount DOUBLE Discount' },
      solution: `def solve(deliveries):
    d = deliveries.copy()
    d["earn"] = d["order_total"] + d["tip"] - d["discount"]
    d["weekday"] = d["delivered_at"].dt.dayofweek
    d["hour"] = d["delivered_at"].dt.hour
    out = d.groupby(["weekday", "hour"])["earn"].mean().round(2).reset_index(name="avg_earnings")
    return out.sort_values(["weekday", "hour"])
`,
      explanation: md('Deriving time keys with the `.dt` accessor turns "per weekday per hour" into a two-key groupby. Weekday numbering conventions differ (pandas: Monday = 0), so state it.'),
      tests: [
        { name: 'Example', tables: { deliveries: [[1, '2024-03-04 12:10:00', 30, 5, 0], [2, '2024-03-04 12:50:00', 20, 0, 5], [3, '2024-03-10 18:00:00', 40, 4, 4]] } },
        { name: 'Midnight', hidden: true, tables: { deliveries: [[1, '2024-03-05 00:00:00', 10, 1, 1]] } },
        { name: 'Same slot different weeks', hidden: true, tables: { deliveries: [[1, '2024-03-06 09:00:00', 10, 0, 0], [2, '2024-03-13 09:30:00', 20, 0, 0]] } },
      ],
    }),

    frame({
      id: 'ds-account-growth-rate',
      title: 'Month-over-Month Active-User Growth per Account',
      difficulty: 'Medium',
      topics: ['Datetime', 'GroupBy & Aggregation', 'Reshaping (Pivot / Melt)'],
      patterns: ['Count distinct per period, pivot periods to columns'],
      domains: ['SaaS'],
      ...tag(ss('Salesforce', 'User Growth Rate', 'pandas2')),
      summary: 'Distinct active users in February ÷ January per account.',
      description: md('Return `account_id` and `growth` = distinct active users in **February 2024** ÷ distinct active users in **January 2024** (2 decimals) for accounts active in January. Accounts with no February users get `0.0`.'),
      hints: ['Filter both months, `groupby([account, month]).user_id.nunique()`, `unstack()` months into columns, fill missing with 0.'],
      schema: { activity: 'account_id INTEGER Account, user_id INTEGER User, active_on DATE Day' },
      solution: `def solve(activity):
    a = activity.copy()
    a["m"] = a["active_on"].dt.strftime("%Y-%m")
    a = a[a["m"].isin(["2024-01", "2024-02"])]
    u = a.groupby(["account_id", "m"])["user_id"].nunique().unstack(fill_value=0)
    for col in ["2024-01", "2024-02"]:
        if col not in u.columns:
            u[col] = 0
    u = u[u["2024-01"] > 0]
    out = (u["2024-02"] / u["2024-01"]).round(2).reset_index(name="growth")
    return out[["account_id", "growth"]]
`,
      explanation: md('Pivoting periods into columns makes period-over-period ratios a column division. `nunique` matters: a user active on many January days is still one user.'),
      tests: [
        { name: 'Example', tables: { activity: [[1, 10, '2024-01-02'], [1, 11, '2024-01-05'], [1, 10, '2024-01-20'], [1, 10, '2024-02-01'], [1, 12, '2024-02-02'], [1, 13, '2024-02-03'], [2, 20, '2024-01-07']] } },
        { name: 'February only is excluded', hidden: true, tables: { activity: [[3, 1, '2024-02-10'], [4, 2, '2024-01-10'], [4, 2, '2024-02-10']] } },
        { name: 'Other months ignored', hidden: true, tables: { activity: [[5, 1, '2023-12-31'], [5, 1, '2024-01-01'], [5, 2, '2024-03-01']] } },
      ],
    }),

    frame({
      id: 'ds-driver-churn-yoy',
      title: 'Driver Churn per Year and Its Direction',
      difficulty: 'Hard',
      topics: ['Datetime', 'GroupBy & Aggregation', 'Window & Rolling'],
      patterns: ['Count per year + shift for direction'],
      domains: ['Mobility'],
      ...tag(ss('Uber', 'Year Over Year Churn', 'pandas2')),
      ordered: true,
      summary: 'Count drivers who left each year and say whether churn rose or fell.',
      description: md('`drivers` has `driver_id`, `joined` and `left` (null if still active). Return `year`, `churned` (drivers whose `left` falls in that year) and `trend`: `"first"` for the earliest year with churn, then `"increase"`, `"decrease"` or `"same"` versus the previous **listed** year. Ordered by year.'),
      hints: ['`left.dt.year.value_counts().sort_index()`, then compare with `.shift()`; `np.select` for the labels.'],
      schema: { drivers: 'driver_id INTEGER Driver, joined DATE Joined, left DATE Left (nullable)' },
      solution: `def solve(drivers):
    c = drivers.dropna(subset=["left"])["left"].dt.year.value_counts().sort_index().reset_index()
    c.columns = ["year", "churned"]
    prev = c["churned"].shift()
    c["trend"] = np.select(
        [prev.isna(), c["churned"] > prev, c["churned"] < prev],
        ["first", "increase", "decrease"], default="same")
    return c
`,
      explanation: md('`shift()` lines each row up with the previous one, the pandas version of `LAG`. `np.select` maps several conditions to labels in one vectorised step instead of a row-wise `apply`.'),
      tests: [
        { name: 'Example', tables: { drivers: [[1, '2019-01-01', '2020-05-01'], [2, '2019-03-01', '2021-01-01'], [3, '2020-01-01', '2021-06-01'], [4, '2020-02-01', null], [5, '2020-03-01', '2022-01-10']] } },
        { name: 'Flat churn', hidden: true, tables: { drivers: [[1, '2020-01-01', '2021-01-01'], [2, '2020-01-01', '2022-01-01']] } },
        { name: 'Gap year listed as previous', hidden: true, tables: { drivers: [[1, '2018-01-01', '2019-01-01'], [2, '2018-01-01', '2019-02-01'], [3, '2018-01-01', '2023-01-01']] } },
      ],
    }),

    frame({
      id: 'ds-email-activity-correlation',
      title: 'Do More Emails Mean More Workouts? (Pearson r)',
      difficulty: 'Medium',
      topics: ['Merge & Join', 'GroupBy & Aggregation', 'Descriptive Statistics'],
      patterns: ['Aggregate both sides per (user, day), join, corr'],
      domains: ['Health / Fitness'],
      ...tag(ss('Google', 'Correlation Between Emails And Activity Time', 'pandas2')),
      summary: 'Per user-day email counts vs exercise minutes; return the correlation.',
      description: md('Count emails received per (user, day) and total exercise minutes per (user, day). Inner-join the two and return one row `r` — the Pearson correlation between the two measures, 4 decimals.'),
      hints: ['`groupby([...]).size()` and `.sum()`, `merge`, then `Series.corr()`.'],
      schema: {
        emails: 'user_id INTEGER User, day DATE Day',
        workouts: 'user_id INTEGER User, day DATE Day, minutes DOUBLE Minutes',
      },
      solution: `def solve(emails, workouts):
    e = emails.groupby(["user_id", "day"]).size().reset_index(name="n_emails")
    w = workouts.groupby(["user_id", "day"])["minutes"].sum().reset_index()
    m = e.merge(w, on=["user_id", "day"])
    return pd.DataFrame({"r": [round(m["n_emails"].corr(m["minutes"]), 4)]})
`,
      explanation: md('Both tables must be brought to the same grain (user × day) before joining; joining raw rows multiplies minutes by the email count. Correlation says nothing about causation, which interviewers usually ask next.'),
      tests: [
        { name: 'Example', tables: { emails: [[1, '2024-01-01'], [1, '2024-01-01'], [1, '2024-01-02'], [2, '2024-01-01'], [2, '2024-01-01'], [2, '2024-01-01']], workouts: [[1, '2024-01-01', 30], [1, '2024-01-02', 50], [2, '2024-01-01', 10], [2, '2024-01-01', 5]] } },
        { name: 'Perfect negative', hidden: true, tables: { emails: [[1, '2024-02-01'], [1, '2024-02-02'], [1, '2024-02-02'], [1, '2024-02-03'], [1, '2024-02-03'], [1, '2024-02-03']], workouts: [[1, '2024-02-01', 30], [1, '2024-02-02', 20], [1, '2024-02-03', 10]] } },
        { name: 'Days without both are dropped', hidden: true, tables: { emails: [[1, '2024-03-01'], [1, '2024-03-02'], [1, '2024-03-02'], [2, '2024-03-05']], workouts: [[1, '2024-03-01', 10], [1, '2024-03-02', 25], [3, '2024-03-01', 99]] } },
      ],
    }),

    frame({
      id: 'ds-mom-percent-change',
      title: 'Month-over-Month Revenue Change (%)',
      difficulty: 'Medium',
      topics: ['Datetime', 'Window & Rolling', 'GroupBy & Aggregation'],
      patterns: ['resample/group by month + pct_change'],
      domains: ['E-commerce / Sales'],
      ...tag(ss('Amazon', 'Monthly Percentage Difference', 'coding')),
      ordered: true,
      summary: 'Monthly revenue and its % change from the previous calendar month (gaps count as 0).',
      description: md('Return `month` (`YYYY-MM`), `revenue` and `pct_change` (2 decimals, `null` for the first month or when the previous month’s revenue is 0) for **every** calendar month from the first to the last month with sales (months without sales have revenue 0).'),
      hints: ['`set_index(ts).resample("MS").sum()` fills missing months with 0.', '`pct_change()` gives inf after a 0 — replace with NaN.'],
      schema: { sales: 'id INTEGER Sale, sold_at TIMESTAMP When, amount DOUBLE Amount' },
      solution: `def solve(sales):
    m = sales.set_index("sold_at")["amount"].resample("MS").sum()
    prev = m.shift()
    pct = ((m - prev) / prev * 100).where(prev > 0).round(2)
    return pd.DataFrame({"month": m.index.strftime("%Y-%m"), "revenue": m.round(2).values, "pct_change": pct.values})
`,
      explanation: md('`resample` creates the full monthly calendar, so a month with no sales shows as 0 rather than silently disappearing (which would make the next change compare against the wrong month).'),
      tests: [
        { name: 'Example', tables: { sales: [[1, '2024-01-05 10:00:00', 100], [2, '2024-01-20 10:00:00', 50], [3, '2024-02-03 10:00:00', 120], [4, '2024-04-01 10:00:00', 60]] } },
        { name: 'Single month', hidden: true, tables: { sales: [[1, '2024-05-05 00:00:00', 10]] } },
        { name: 'Decline', hidden: true, tables: { sales: [[1, '2023-11-01 00:00:00', 200], [2, '2023-12-01 00:00:00', 50]] } },
      ],
    }),

    frame({
      id: 'ds-budget-per-employee',
      title: 'Project Budget per Assigned Employee',
      difficulty: 'Easy',
      topics: ['Merge & Join', 'GroupBy & Aggregation', 'Sorting & Ranking'],
      patterns: ['Count members per project, join, divide'],
      domains: ['HR / People'],
      ...tag(ss('Microsoft', 'Expensive Projects', 'coding')),
      ordered: true,
      summary: 'Budget ÷ number of people on each project, highest first.',
      description: md('Return `title` and `budget_per_employee` (rounded down to an integer) for projects with at least one assigned employee, ordered descending then by title.'),
      hints: ['`assignments.groupby("project_id").size()`, merge to projects, floor-divide.'],
      schema: {
        projects: 'id INTEGER Project, title VARCHAR Title, budget INTEGER Budget',
        assignments: 'project_id INTEGER Project, emp_id INTEGER Employee',
      },
      solution: `def solve(projects, assignments):
    n = assignments.groupby("project_id").size().reset_index(name="n")
    m = projects.merge(n, left_on="id", right_on="project_id")
    m["budget_per_employee"] = (m["budget"] // m["n"]).astype(int)
    return m.sort_values(["budget_per_employee", "title"], ascending=[False, True])[["title", "budget_per_employee"]]
`,
      explanation: md('An inner merge drops projects with no assignees, which avoids dividing by zero.'),
      tests: [
        { name: 'Example', tables: { projects: [[1, 'Atlas', 30000], [2, 'Beacon', 10000], [3, 'Comet', 5000]], assignments: [[1, 10], [1, 11], [1, 12], [2, 13]] } },
        { name: 'Rounding down', hidden: true, tables: { projects: [[1, 'X', 10]], assignments: [[1, 1], [1, 2], [1, 3]] } },
        { name: 'Tie by title', hidden: true, tables: { projects: [[1, 'b', 10], [2, 'a', 10]], assignments: [[1, 1], [2, 2]] } },
      ],
    }),

    frame({
      id: 'ds-session-length',
      title: 'Average Session Length per User',
      difficulty: 'Medium',
      topics: ['Datetime', 'Merge & Join', 'GroupBy & Aggregation'],
      patterns: ['Pair each load with the next exit'],
      domains: ['Product analytics'],
      ...tag(ss('Meta', 'Users by Average Session Time', 'product')),
      summary: 'A session is a page_load followed by the next page_exit the same day; average the durations.',
      description: md('For each user and day, pair the **latest** `page_load` with the **earliest** `page_exit` after it (sessions defined per day). Return `user_id` and `avg_seconds` (mean duration across their days, 1 decimal). Days without a valid pair are ignored.'),
      hints: ['Per (user, day): max load time, then min exit time strictly after it — a merge followed by a filter and groupby.'],
      schema: { events: 'user_id INTEGER User, ts TIMESTAMP When, action VARCHAR page_load / page_exit / scroll' },
      solution: `def solve(events):
    e = events.copy()
    e["day"] = e["ts"].dt.date
    loads = e[e["action"] == "page_load"].groupby(["user_id", "day"])["ts"].max().reset_index(name="load")
    exits = e[e["action"] == "page_exit"][["user_id", "day", "ts"]].rename(columns={"ts": "exit"})
    m = loads.merge(exits, on=["user_id", "day"])
    m = m[m["exit"] > m["load"]].groupby(["user_id", "day"])["exit"].min().reset_index().merge(loads, on=["user_id", "day"])
    m["sec"] = (m["exit"] - m["load"]).dt.total_seconds()
    return m.groupby("user_id")["sec"].mean().round(1).reset_index(name="avg_seconds")
`,
      explanation: md('Defining a session precisely (latest load, first exit after it, per day) is the whole problem. Taking the latest load avoids counting a reload as a long session.'),
      tests: [
        { name: 'Example', tables: { events: [[1, '2024-01-01 10:00:00', 'page_load'], [1, '2024-01-01 10:05:00', 'page_load'], [1, '2024-01-01 10:15:00', 'page_exit'], [1, '2024-01-02 09:00:00', 'page_load'], [1, '2024-01-02 09:10:00', 'page_exit'], [2, '2024-01-01 08:00:00', 'page_exit']] } },
        { name: 'Exit before load ignored', hidden: true, tables: { events: [[3, '2024-02-01 12:00:00', 'page_exit'], [3, '2024-02-01 12:01:00', 'page_load'], [3, '2024-02-01 12:03:30', 'page_exit']] } },
        { name: 'Two exits keeps the first', hidden: true, tables: { events: [[4, '2024-03-01 00:00:00', 'page_load'], [4, '2024-03-01 00:01:00', 'scroll'], [4, '2024-03-01 00:02:00', 'page_exit'], [4, '2024-03-01 00:09:00', 'page_exit']] } },
      ],
    }),

    frame({
      id: 'ds-messenger-top-users',
      title: 'Most Active Messenger Users (Sent + Received)',
      difficulty: 'Easy',
      topics: ['Reshaping (Pivot / Melt)', 'GroupBy & Aggregation', 'Sorting & Ranking'],
      patterns: ['Stack both endpoints, then count'],
      domains: ['Social network'],
      ...tag(ss('Meta', 'Most Active Users On Messenger', 'product')),
      ordered: true,
      summary: 'Each conversation row credits both users; top 3 by total messages.',
      description: md('`threads` has `user_a`, `user_b` and `messages` exchanged. Credit each conversation’s messages to both users. Return the top 3 `user` by `total` messages, ties by user name.'),
      hints: ['`pd.concat` the two user columns into one long frame (a melt), then group.'],
      schema: { threads: 'user_a VARCHAR User, user_b VARCHAR User, messages INTEGER Messages' },
      solution: `def solve(threads):
    long = pd.concat([
        threads[["user_a", "messages"]].rename(columns={"user_a": "user"}),
        threads[["user_b", "messages"]].rename(columns={"user_b": "user"}),
    ])
    t = long.groupby("user")["messages"].sum().reset_index(name="total")
    return t.sort_values(["total", "user"], ascending=[False, True]).head(3)
`,
      explanation: md('Symmetric relationships stored as (a, b) pairs must be unpivoted so each endpoint gets its own row; otherwise one side is never counted.'),
      tests: [
        { name: 'Example', tables: { threads: [['ann', 'bob', 10], ['bob', 'cy', 5], ['dee', 'ann', 2], ['eve', 'cy', 1]] } },
        { name: 'Ties', hidden: true, tables: { threads: [['z', 'y', 4], ['x', 'w', 4]] } },
        { name: 'Self-thread counts twice', hidden: true, tables: { threads: [['solo', 'solo', 3], ['a', 'b', 5]] } },
      ],
    }),

    frame({
      id: 'ds-customers-without-orders',
      title: 'Customers Who Never Ordered (Anti-Join)',
      difficulty: 'Easy',
      topics: ['Merge & Join', 'Missing Data'],
      patterns: ['merge(indicator=True) / isin'],
      domains: ['E-commerce / Sales'],
      ...tag(ss('Amazon', 'Find the Number of Customers Without an Order', 'coding')),
      summary: 'Customers with no order at all — and the count.',
      description: md('Return `customer_id` and `name` of customers with no rows in `orders`, plus nothing else. (Orders may reference unknown customers; ignore those.)'),
      hints: ['`customers[~customers["id"].isin(orders["customer_id"])]` or a left merge with `indicator=True`.'],
      schema: {
        customers: 'id INTEGER Customer, name VARCHAR Name',
        orders: 'order_id INTEGER Order, customer_id INTEGER Customer (nullable)',
      },
      solution: `def solve(customers, orders):
    m = customers.merge(orders, left_on="id", right_on="customer_id", how="left", indicator=True)
    none = m[m["_merge"] == "left_only"].drop_duplicates("id")
    return none[["id", "name"]].rename(columns={"id": "customer_id"})
`,
      explanation: md('A left merge with `indicator=True` labels each row `both` / `left_only`, an explicit anti-join that also works on composite keys. Beware `NOT IN` semantics with nulls in SQL; `isin` simply ignores them.'),
      tests: [
        { name: 'Example', tables: { customers: [[1, 'Ann'], [2, 'Bob'], [3, 'Cy']], orders: [[10, 1], [11, 1], [12, 99], [13, null]] } },
        { name: 'Everyone ordered', hidden: true, tables: { customers: [[1, 'x']], orders: [[1, 1]] } },
        { name: 'No orders', hidden: true, tables: { customers: [[5, 'p'], [6, 'q']], orders: [] } },
      ],
    }),

    frame({
      id: 'ds-pizza-businesses',
      title: 'Count Businesses Whose Categories Mention Pizza',
      difficulty: 'Easy',
      topics: ['String Methods', 'Selection & Filtering'],
      patterns: ['str.contains with case and na handling'],
      domains: ['Local services'],
      ...tag(ss('Yelp', 'Find the Number of Yelp Businesses That Sell Pizza', 'coding')),
      summary: 'Case-insensitive category match per city, missing categories ignored.',
      description: md('`categories` is a `;`-separated list (may be null). Return `city` and `pizza_places` (businesses whose categories contain the **whole category** `pizza`, any case) per city, cities with none excluded, sorted by city.'),
      hints: ['Split on `;`, strip, lower, then check membership — `str.contains("pizza")` would also match "Pizzeria Supplies".'],
      schema: { businesses: 'id INTEGER Business, city VARCHAR City, categories VARCHAR Categories (nullable)' },
      solution: `def solve(businesses):
    b = businesses.copy()
    cats = b["categories"].fillna("").str.lower().str.split(";")
    b["pizza"] = cats.apply(lambda xs: "pizza" in [x.strip() for x in xs])
    out = b[b["pizza"]].groupby("city").size().reset_index(name="pizza_places")
    return out.sort_values("city")
`,
      explanation: md('Substring matching is the classic false positive. Splitting a delimited field and comparing whole tokens matches what the business actually sells.'),
      tests: [
        { name: 'Example', tables: { businesses: [[1, 'Austin', 'Pizza; Italian'], [2, 'Austin', 'Pizzeria Supplies'], [3, 'Boston', 'Bars;pizza'], [4, 'Boston', null]] } },
        { name: 'Upper case and spaces', hidden: true, tables: { businesses: [[1, 'X', '  PIZZA  '], [2, 'X', 'pizza;pizza']] } },
        { name: 'None', hidden: true, tables: { businesses: [[1, 'Y', 'Sushi']] } },
      ],
    }),

    frame({
      id: 'ds-generous-reviewers',
      title: 'Which Group Gives the Most Generous Reviews?',
      difficulty: 'Easy',
      topics: ['Merge & Join', 'GroupBy & Aggregation'],
      patterns: ['Join attribute, group, compare means'],
      domains: ['Travel / Hospitality'],
      ...tag(ss('Airbnb', 'Gender With Generous Reviews', 'product')),
      summary: 'Average review score per reviewer segment, highest first.',
      description: md('Join `reviews` to `guests` on the reviewer and return `segment` and `avg_score` (2 decimals) for every segment, ordered by `avg_score` descending then segment. Reviews from unknown guests are dropped.'),
      hints: ['merge on `reviewer_id == guest_id`, `groupby("segment").score.mean()`.'],
      schema: {
        reviews: 'review_id INTEGER Review, reviewer_id INTEGER Guest, score INTEGER Score 1–10',
        guests: 'guest_id INTEGER Guest, segment VARCHAR Segment',
      },
      ordered: true,
      solution: `def solve(reviews, guests):
    m = reviews.merge(guests, left_on="reviewer_id", right_on="guest_id")
    out = m.groupby("segment")["score"].mean().round(2).reset_index(name="avg_score")
    return out.sort_values(["avg_score", "segment"], ascending=[False, True])
`,
      explanation: md('Comparing group means is the first step; a good answer adds the counts per group and a test of whether the difference is significant (see the hypothesis-testing problems).'),
      tests: [
        { name: 'Example', tables: { reviews: [[1, 10, 9], [2, 11, 7], [3, 10, 10], [4, 12, 8], [5, 99, 1]], guests: [[10, 'business'], [11, 'leisure'], [12, 'leisure']] } },
        { name: 'Single segment', hidden: true, tables: { reviews: [[1, 1, 5]], guests: [[1, 'x']] } },
        { name: 'Tie', hidden: true, tables: { reviews: [[1, 1, 6], [2, 2, 6]], guests: [[1, 'b'], [2, 'a']] } },
      ],
    }),

    frame({
      id: 'ds-score-spread',
      title: 'Spread Between the Best and Worst Student',
      difficulty: 'Easy',
      topics: ['GroupBy & Aggregation', 'Reshaping (Pivot / Melt)'],
      patterns: ['Row totals, then max − min'],
      domains: ['Education'],
      ...tag(ss('Box', 'Class Performance', 'coding')),
      summary: 'Total each student’s assignments and return the max − min total.',
      description: md('`scores` is long-format (`student`, `assignment`, `score`). Return one row `spread` = highest student total − lowest student total.'),
      hints: ['`groupby("student").score.sum()`, then `.max() - .min()`.'],
      schema: { scores: 'student VARCHAR Student, assignment VARCHAR Assignment, score INTEGER Score' },
      solution: `def solve(scores):
    t = scores.groupby("student")["score"].sum()
    return pd.DataFrame({"spread": [int(t.max() - t.min())]})
`,
      explanation: md('Totals first, then the range — computing max/min on raw rows would compare single assignments.'),
      tests: [
        { name: 'Example', tables: { scores: [['a', 'hw1', 50], ['a', 'hw2', 40], ['b', 'hw1', 90], ['b', 'hw2', 85], ['c', 'hw1', 60]] } },
        { name: 'One student', hidden: true, tables: { scores: [['x', 'h', 1]] } },
        { name: 'Negative adjustments', hidden: true, tables: { scores: [['p', 'h', 10], ['p', 'pen', -5], ['q', 'h', 3]] } },
      ],
    }),
  ],
};
