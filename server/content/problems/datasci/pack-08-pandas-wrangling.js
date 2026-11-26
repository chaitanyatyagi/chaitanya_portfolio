// Data Science pack 08 — pandas wrangling II. Several are the pandas twins of
// SQL / PySpark staples (sessionisation, latest record per key, running
// distinct counts) because interviews often let you answer in either. Also:
// parsing messy strings, explode, melt, binning and dense ranks. Company tags
// cite the question type. (Amenities, first scroll, moving revenue and
// winning streaks already exist as the original pandas problems.)
import { frame, md } from './define.js';
import { ss, tag } from './sources.js';

export default {
  problems: [
    frame({
      id: 'ds-department-salary-gap',
      title: 'Salary Gap Between Two Departments',
      difficulty: 'Easy',
      topics: ['Merge & Join', 'GroupBy & Aggregation'],
      patterns: ['Join, filter, aggregate per group, subtract'],
      domains: ['HR'],
      ...tag(ss('Dropbox', 'Salaries Differences', 'coding')),
      summary: 'Absolute difference between the top salaries of the engineering and marketing departments.',
      description: md('Join `employees` to `departments`. Return one row `difference` = |max salary in `engineering` − max salary in `marketing`| (department names compared case-insensitively, trimmed). If either department has no employees return `null`.'),
      hints: ['`str.strip().str.lower()` on the department name, then `groupby().max()` and `.get()`.'],
      schema: {
        employees: 'id INTEGER Employee, dept_id INTEGER Department, salary DOUBLE Salary',
        departments: 'id INTEGER Department, name VARCHAR Name',
      },
      solution: `def solve(employees, departments):
    d = departments.assign(name=departments.name.str.strip().str.lower())
    m = employees.merge(d, left_on="dept_id", right_on="id", suffixes=("", "_d"))
    top = m.groupby("name")["salary"].max()
    a, b = top.get("engineering"), top.get("marketing")
    diff = None if a is None or b is None else abs(a - b)
    return pd.DataFrame({"difference": [diff]})
`,
      explanation: md('Normalising category labels before grouping is half the job in real data ("Marketing " ≠ "marketing"); handling a missing group explicitly avoids a KeyError in production.'),
      tests: [
        { name: 'Example', tables: { employees: [[1, 1, 120000], [2, 1, 135000], [3, 2, 98000], [4, 2, 101000], [5, 3, 70000]], departments: [[1, 'Engineering'], [2, 'Marketing '], [3, 'Sales']] } },
        { name: 'Missing department', hidden: true, tables: { employees: [[1, 1, 5]], departments: [[1, 'engineering'], [2, 'marketing']] } },
        { name: 'Marketing earns more', hidden: true, tables: { employees: [[1, 1, 50], [2, 2, 80]], departments: [[1, 'ENGINEERING'], [2, 'marketing']] } },
      ],
    }),

    frame({
      id: 'ds-latest-record-per-key',
      title: 'Keep Only Each Employee’s Latest Record',
      difficulty: 'Easy',
      topics: ['Deduplication', 'Sorting & Ranking'],
      patterns: ['sort + drop_duplicates(keep="last")'],
      domains: ['HR'],
      ...tag(ss('Microsoft', 'Finding Updated Records', 'coding')),
      ordered: true,
      summary: 'Salary history has several rows per employee; return the current one.',
      description: md('Each salary change appends a row with an increasing `version` per employee. Return `employee_id, name, salary` from each employee’s highest version, sorted by employee_id. Where two rows share the top version, keep the one with the higher salary.'),
      hints: ['`sort_values(["employee_id", "version", "salary"]).drop_duplicates("employee_id", keep="last")`.'],
      schema: { salaries: 'employee_id INTEGER Employee, name VARCHAR Name, version INTEGER Version, salary DOUBLE Salary' },
      solution: `def solve(salaries):
    s = salaries.sort_values(["employee_id", "version", "salary"]).drop_duplicates("employee_id", keep="last")
    return s[["employee_id", "name", "salary"]].reset_index(drop=True)
`,
      explanation: md('"Latest row per key" is the most common dedup in analytics (SCD type 2 tables, CDC logs). The sort order encodes both "latest" and the tie-break; `max(salary)` alone would be wrong when pay goes down.'),
      tests: [
        { name: 'Example', tables: { salaries: [[1, 'Ana', 1, 70000], [1, 'Ana', 2, 76000], [2, 'Bo', 1, 90000], [2, 'Bo', 2, 85000], [3, 'Cy', 1, 50000]] } },
        { name: 'Duplicate top version', hidden: true, tables: { salaries: [[4, 'Di', 3, 10], [4, 'Di', 3, 12], [4, 'Di', 1, 99]] } },
        { name: 'Unsorted input', hidden: true, tables: { salaries: [[9, 'Z', 2, 5], [8, 'Y', 1, 4], [9, 'Z', 1, 6]] } },
      ],
    }),

    frame({
      id: 'ds-housing-units-by-year',
      title: 'Housing Units Built per Year (Wide by Type)',
      difficulty: 'Medium',
      topics: ['Reshaping (Pivot / Melt)', 'GroupBy & Aggregation', 'Datetime'],
      patterns: ['pivot_table with fill_value and a total column'],
      domains: ['Real estate'],
      ...tag(ss('Airbnb', 'Total Number of Housing Units', 'coding')),
      ordered: true,
      summary: 'Units completed per year with one column per property type and a total.',
      description: md('`property_type` is one of `condo`, `house`, `loft`. Return one row per completion year from `projects` with columns `year, condo, house, loft, total` — every type column is always present (0 when a year has none of that type). Ignore rows with null `completed_on`. Sorted by year.'),
      hints: ['`pivot_table(index=year, columns="property_type", values="units", aggfunc="sum", fill_value=0)`, then `reindex(columns=[...], fill_value=0)` so absent types still get a column; `columns.name = None`.'],
      schema: { projects: 'id INTEGER Project, property_type VARCHAR Type, units INTEGER Units, completed_on DATE Completed (nullable)' },
      solution: `def solve(projects):
    p = projects.dropna(subset=["completed_on"])
    t = p.pivot_table(index=p.completed_on.dt.year.rename("year"), columns="property_type", values="units", aggfunc="sum", fill_value=0)
    t = t.reindex(columns=["condo", "house", "loft"], fill_value=0)
    t["total"] = t.sum(axis=1)
    t.columns.name = None
    return t.reset_index().astype(int)
`,
      explanation: md('Wide tables are for humans (one row per year, one column per type); long tables are for computation. `pivot_table` goes long → wide and `fill_value=0` keeps the grid complete.'),
      tests: [
        { name: 'Example', tables: { projects: [[1, 'condo', 120, '2021-03-01'], [2, 'house', 40, '2021-07-15'], [3, 'condo', 80, '2022-01-10'], [4, 'loft', 12, '2022-11-30'], [5, 'house', 25, null]] } },
        { name: 'One type', hidden: true, tables: { projects: [[1, 'house', 3, '2020-01-01'], [2, 'house', 4, '2020-12-31']] } },
        { name: 'Year with mixed types', hidden: true, tables: { projects: [[1, 'loft', 1, '2019-05-05'], [2, 'condo', 2, '2019-06-06'], [3, 'condo', 3, '2023-01-01']] } },
      ],
    }),

    frame({
      id: 'ds-rank-guests-by-age',
      title: 'Dense-Rank Guests by Age',
      difficulty: 'Easy',
      topics: ['Sorting & Ranking'],
      patterns: ['rank(method="dense", ascending=False)'],
      domains: ['Travel / Hospitality'],
      ...tag(ss('Airbnb', 'Rank Guests Based on Their Ages', 'coding')),
      ordered: true,
      summary: 'Oldest guest gets rank 1; equal ages share a rank with no gaps.',
      description: md('Return `guest_id, age, rank` where rank is the dense rank by age descending (oldest = 1), sorted by rank then guest_id. Guests with missing age are listed last with a null rank.'),
      hints: ['`age.rank(method="dense", ascending=False)` leaves NaN for missing ages; sort with `na_position="last"`.'],
      schema: { guests: 'guest_id INTEGER Guest, age INTEGER Age (nullable)' },
      solution: `def solve(guests):
    g = guests.assign(rank=guests.age.rank(method="dense", ascending=False).astype("Int64"))
    return g.sort_values(["rank", "guest_id"], na_position="last").reset_index(drop=True)
`,
      explanation: md('pandas’ `rank` methods mirror SQL: `min` ≈ RANK, `dense` ≈ DENSE_RANK, `first` ≈ ROW_NUMBER. Nullable `Int64` keeps integer ranks while allowing missing values.'),
      tests: [
        { name: 'Example', tables: { guests: [[1, 34], [2, 51], [3, 34], [4, 22], [5, null], [6, 51]] } },
        { name: 'All same age', hidden: true, tables: { guests: [[3, 40], [1, 40], [2, 40]] } },
        { name: 'All missing', hidden: true, tables: { guests: [[1, null], [2, null]] } },
      ],
    }),

    frame({
      id: 'ds-explode-tags',
      title: 'Most Common Tags per Category (explode)',
      difficulty: 'Medium',
      topics: ['String Methods', 'Reshaping (Pivot / Melt)', 'Sorting & Ranking'],
      patterns: ['split → explode → value counts per group'],
      domains: ['Content'],
      ordered: true,
      summary: 'Comma-separated tags: normalise, explode and keep the top 2 per category.',
      description: md('`posts.tags` is comma-separated with stray spaces and mixed case (may be null or empty). Normalise to lowercase trimmed tags, count each tag once per post, and return `category, tag, posts` for the top 2 tags per category by post count (ties: tag ascending), sorted by category then rank.'),
      hints: ['`str.lower().str.split(",")`, `explode`, `str.strip`, drop empties, `drop_duplicates(["id","tag"])`, then `groupby(...).size()` and `groupby("category").head(2)` after sorting.'],
      schema: { posts: 'id INTEGER Post, category VARCHAR Category, tags VARCHAR Comma-separated tags (nullable)' },
      solution: `def solve(posts):
    t = posts.assign(tag=posts.tags.fillna("").str.lower().str.split(",")).explode("tag")
    t["tag"] = t.tag.str.strip()
    t = t[t.tag != ""].drop_duplicates(["id", "tag"])
    c = t.groupby(["category", "tag"]).size().rename("posts").reset_index()
    c = c.sort_values(["category", "posts", "tag"], ascending=[True, False, True])
    return c.groupby("category").head(2).reset_index(drop=True)
`,
      explanation: md('`explode` is pandas’ LATERAL VIEW / UNNEST. Deduplicating per post stops "python, Python" from counting twice, and sorting before `groupby().head(n)` is the idiomatic top-N per group.'),
      tests: [
        { name: 'Example', tables: { posts: [[1, 'tech', 'Python, pandas'], [2, 'tech', 'python,SQL'], [3, 'tech', 'sql , python, python'], [4, 'food', 'vegan'], [5, 'food', 'Vegan, baking'], [6, 'food', null]] } },
        { name: 'Empty strings', hidden: true, tables: { posts: [[1, 'x', ''], [2, 'x', ' , a']] } },
        { name: 'Ties', hidden: true, tables: { posts: [[1, 'c', 'b,a,c'], [2, 'c', 'c']] } },
      ],
    }),

    frame({
      id: 'ds-melt-survey',
      title: 'Wide Survey to Long: Average Score per Question',
      difficulty: 'Medium',
      topics: ['Reshaping (Pivot / Melt)', 'Missing Data', 'GroupBy & Aggregation'],
      patterns: ['melt with id_vars, then aggregate'],
      domains: ['Research'],
      ordered: true,
      summary: 'Columns q1..qN hold 1–5 scores; reshape long and summarise each question.',
      description: md('`survey` has `respondent, segment, q1, q2, q3` (scores 1–5, nullable). Return `question, segment, responses, mean, top2_share` — non-null responses, mean score (2 decimals) and share of 4s and 5s (4 decimals) — sorted by question then segment.'),
      hints: ['`melt(id_vars=["respondent","segment"], var_name="question", value_name="score").dropna()`.'],
      schema: { survey: 'respondent INTEGER Respondent, segment VARCHAR Segment, q1 INTEGER Q1 (nullable), q2 INTEGER Q2 (nullable), q3 INTEGER Q3 (nullable)' },
      solution: `def solve(survey):
    long = survey.melt(id_vars=["respondent", "segment"], var_name="question", value_name="score").dropna(subset=["score"])
    g = long.assign(top=long.score >= 4).groupby(["question", "segment"])
    out = g.agg(responses=("score", "size"), mean=("score", "mean"), top2_share=("top", "mean")).reset_index()
    out["mean"] = out["mean"].round(2)
    out["top2_share"] = out.top2_share.round(4)
    return out.sort_values(["question", "segment"]).reset_index(drop=True)
`,
      explanation: md('Survey tools export one column per question; analysis wants one row per answer. After `melt`, every question gets the same groupby — no copy-pasted column code — and "top-2 box" is just a boolean mean.'),
      tests: [
        { name: 'Example', tables: { survey: [[1, 'free', 5, 3, null], [2, 'free', 4, 2, 1], [3, 'paid', 2, 5, 4], [4, 'paid', 5, 4, 5], [5, 'paid', null, 4, 3]] } },
        { name: 'All missing for a question', hidden: true, tables: { survey: [[1, 'a', 3, null, null], [2, 'a', 4, null, 5]] } },
        { name: 'Single respondent', hidden: true, tables: { survey: [[1, 's', 1, 2, 3]] } },
      ],
    }),

    frame({
      id: 'ds-clean-messy-orders',
      title: 'Clean a Messy Orders Export',
      difficulty: 'Hard',
      topics: ['Data Cleaning', 'String Methods', 'Datetime', 'Missing Data'],
      patterns: ['Regex extraction, coercion with errors="coerce"'],
      domains: ['E-commerce'],
      ordered: true,
      summary: 'Parse "$1,234.50" amounts, mixed date formats and messy country names; report what was dropped.',
      description: md(`Clean \`raw\` and return \`id, order_date (YYYY-MM-DD), amount, country\` sorted by id:
- \`amount\`: strip currency symbols, spaces and thousands separators; \`(12.50)\` means −12.50. Unparseable → row dropped.
- \`order_date\`: accepts \`YYYY-MM-DD\`, \`DD/MM/YYYY\` and \`Mon DD, YYYY\` (e.g. \`Mar 05, 2024\`). Unparseable → row dropped.
- \`country\`: trimmed, title case; \`usa\`, \`u.s.\`, \`united states\` → \`US\`; \`uk\`, \`u.k.\` → \`UK\`. Null stays null.
- Duplicate ids: keep the first row.`),
      hints: ['Try each date format with `pd.to_datetime(s, format=..., errors="coerce")` and `combine_first`.', '`str.replace(r"[^0-9.()-]", "", regex=True)`.'],
      schema: { raw: 'id INTEGER Order, order_date VARCHAR Date text, amount VARCHAR Amount text, country VARCHAR Country (nullable)' },
      solution: `ALIASES = {"usa": "US", "u.s.": "US", "united states": "US", "uk": "UK", "u.k.": "UK"}


def solve(raw):
    r = raw.drop_duplicates("id", keep="first").copy()
    a = r.amount.str.replace(r"[^0-9.()\\-]", "", regex=True)
    neg = a.str.startswith("(") & a.str.endswith(")")
    num = pd.to_numeric(a.str.strip("()"), errors="coerce")
    r["amount"] = num.where(~neg, -num)
    d = pd.to_datetime(r.order_date, format="%Y-%m-%d", errors="coerce")
    d = d.combine_first(pd.to_datetime(r.order_date, format="%d/%m/%Y", errors="coerce"))
    d = d.combine_first(pd.to_datetime(r.order_date, format="%b %d, %Y", errors="coerce"))
    r["order_date"] = d
    c = r.country.str.strip()
    r["country"] = c.str.lower().map(ALIASES).fillna(c.str.title())
    r = r.dropna(subset=["amount", "order_date"])
    r["order_date"] = r.order_date.dt.strftime("%Y-%m-%d")
    return r.sort_values("id")[["id", "order_date", "amount", "country"]].reset_index(drop=True)
`,
      explanation: md('Real exports mix formats. Parse each known format explicitly with `errors="coerce"` and combine — `dayfirst` guessing silently swaps months and days. Map known aliases before title-casing, or "USA" becomes "Usa".'),
      tests: [
        { name: 'Example', tables: { raw: [[1, '2024-03-05', '$1,234.50', ' usa '], [2, '05/03/2024', '€ 99', 'germany'], [3, 'Mar 05, 2024', '(12.50)', 'U.K.'], [4, 'yesterday', '10', 'France'], [5, '2024-02-30', '5', 'Spain'], [2, '2024-01-01', '1', 'dup'], [6, '2024-12-31', 'n/a', null]] } },
        { name: 'Null country kept', hidden: true, tables: { raw: [[1, '2024-01-02', '3', null]] } },
        { name: 'Thousands and negatives', hidden: true, tables: { raw: [[1, 'Jan 31, 2023', '12,000,000', 'united states'], [2, '31/01/2023', '(1,000)', 'uk']] } },
      ],
    }),

    frame({
      id: 'ds-sessionize-clicks',
      title: 'Sessionise a Click Stream (30-Minute Timeout)',
      difficulty: 'Hard',
      topics: ['Window & Rolling', 'Datetime', 'GroupBy & Aggregation'],
      patterns: ['diff > timeout → cumsum session ids'],
      domains: ['Web analytics'],
      ordered: true,
      summary: 'The pandas version of the classic SQL sessionisation: assign session ids and summarise.',
      description: md('A new session starts on a user’s first event or after more than 30 minutes of inactivity. Return `user_id, session, start (YYYY-MM-DD HH:MM:SS), events, duration_s` — session numbered from 1 per user — sorted by user_id then session.'),
      hints: ['Sort; `gap = ts.diff()` within user (`groupby().diff()`); `new = gap.isna() | (gap > 30min)`; `session = new.groupby(user).cumsum()`.'],
      schema: { clicks: 'user_id INTEGER User, ts TIMESTAMP Click time' },
      solution: `def solve(clicks):
    c = clicks.sort_values(["user_id", "ts"]).copy()
    gap = c.groupby("user_id").ts.diff()
    c["session"] = (gap.isna() | (gap > pd.Timedelta(minutes=30))).groupby(c.user_id).cumsum()
    g = c.groupby(["user_id", "session"]).ts
    out = pd.DataFrame({"start": g.min(), "events": g.size(), "duration_s": (g.max() - g.min()).dt.total_seconds().astype(int)}).reset_index()
    out["start"] = out.start.dt.strftime("%Y-%m-%d %H:%M:%S")
    return out[["user_id", "session", "start", "events", "duration_s"]]
`,
      explanation: md('Same algorithm as SQL `LAG` + running `SUM`: flag the first row of each session, cumulative-sum the flags into ids. Exactly 30 minutes stays in the same session ("more than").'),
      tests: [
        { name: 'Example', tables: { clicks: [[1, '2024-01-01 10:00:00'], [1, '2024-01-01 10:10:00'], [1, '2024-01-01 10:45:00'], [1, '2024-01-01 11:10:00'], [2, '2024-01-01 09:00:00'], [2, '2024-01-01 12:00:00']] } },
        { name: 'Exactly thirty minutes', hidden: true, tables: { clicks: [[3, '2024-01-01 00:00:00'], [3, '2024-01-01 00:30:00'], [3, '2024-01-01 01:00:01']] } },
        { name: 'Unsorted', hidden: true, tables: { clicks: [[4, '2024-01-01 08:20:00'], [4, '2024-01-01 08:00:00'], [4, '2024-01-01 07:00:00']] } },
      ],
    }),

    frame({
      id: 'ds-running-new-users',
      title: 'Running Count of New vs Returning Users',
      difficulty: 'Medium',
      topics: ['Window & Rolling', 'Deduplication', 'Datetime'],
      patterns: ['First-seen date per user + cumulative sum'],
      domains: ['Consumer apps'],
      ordered: true,
      summary: 'Per day: active users, how many are new, and cumulative distinct users so far.',
      description: md('Return `day (YYYY-MM-DD), active, new, returning, cumulative_users` for each day with activity, sorted by day. A user is new on the day of their first activity.'),
      hints: ['`first = groupby("user_id").day.transform("min")`; `new = nunique where day == first`; cumulative = `new.cumsum()`.'],
      schema: { activity: 'user_id INTEGER User, day DATE Day' },
      solution: `def solve(activity):
    a = activity.drop_duplicates().copy()
    a["is_new"] = a.day == a.groupby("user_id").day.transform("min")
    g = a.groupby("day").agg(active=("user_id", "nunique"), new=("is_new", "sum")).sort_index()
    g["returning"] = g.active - g.new
    g["cumulative_users"] = g.new.cumsum()
    g = g.reset_index()
    g["day"] = g.day.dt.strftime("%Y-%m-%d")
    return g.astype({"new": int, "cumulative_users": int})
`,
      explanation: md('Cumulative distinct users cannot be a cumulative sum of daily actives (people repeat); it is the cumulative sum of *first appearances* — the same idea as COUNT(DISTINCT) over an expanding window in Spark.'),
      tests: [
        { name: 'Example', tables: { activity: [[1, '2024-01-01'], [2, '2024-01-01'], [1, '2024-01-02'], [3, '2024-01-02'], [2, '2024-01-04'], [1, '2024-01-04'], [4, '2024-01-04']] } },
        { name: 'Duplicate rows', hidden: true, tables: { activity: [[1, '2024-03-01'], [1, '2024-03-01'], [1, '2024-03-02']] } },
        { name: 'All new', hidden: true, tables: { activity: [[1, '2024-01-01'], [2, '2024-01-02'], [3, '2024-01-03']] } },
      ],
    }),

    frame({
      id: 'ds-age-buckets',
      title: 'Bucket Customers by Age with pd.cut',
      difficulty: 'Easy',
      topics: ['Data Cleaning', 'GroupBy & Aggregation'],
      patterns: ['pd.cut with explicit edges and labels'],
      domains: ['Marketing'],
      ordered: true,
      summary: 'Age bands with right-open edges; share of customers and average spend per band.',
      description: md('Bands are `18-24`, `25-34`, `35-49`, `50+` (lower bound inclusive). Ages under 18 or missing go to `unknown`. Return `band, customers, share (4 decimals), avg_spend (2 decimals)` for all five bands in that order (empty bands have 0 customers, share 0 and null spend).'),
      hints: ['`pd.cut(age, [18, 25, 35, 50, np.inf], right=False, labels=[...])`, then `cat.add_categories("unknown").fillna("unknown")`; `groupby(observed=False)` keeps empty bands.'],
      schema: { customers: 'id INTEGER Customer, age INTEGER Age (nullable), spend DOUBLE Spend' },
      solution: `LABELS = ["18-24", "25-34", "35-49", "50+"]


def solve(customers):
    band = pd.cut(customers.age, [18, 25, 35, 50, np.inf], right=False, labels=LABELS)
    band = band.cat.add_categories("unknown").fillna("unknown")
    g = customers.groupby(band, observed=False)["spend"]
    out = pd.DataFrame({"customers": g.size(), "avg_spend": g.mean().round(2)})
    out["share"] = (out.customers / len(customers)).round(4)
    out = out.reset_index().rename(columns={"age": "band"})
    out["band"] = out.band.astype(str)
    return out[["band", "customers", "share", "avg_spend"]]
`,
      explanation: md('`right=False` makes 25 fall into "25-34" — off-by-one bins are a classic silent bug. Keeping empty categories (`observed=False`) produces a stable report shape for dashboards.'),
      tests: [
        { name: 'Example', tables: { customers: [[1, 19, 40], [2, 25, 120], [3, 34, 80], [4, 35, 200], [5, 61, 55], [6, 16, 10], [7, null, 30], [8, 24, 60]] } },
        { name: 'Empty bands', hidden: true, tables: { customers: [[1, 50, 9], [2, 80, 11]] } },
        { name: 'Boundaries', hidden: true, tables: { customers: [[1, 18, 1], [2, 49, 2], [3, 17, 3]] } },
      ],
    }),
  ],
};
