// Shell pack 05 — DataDrill Originals, Extreme tier. Each needs real program
// design in awk/bash rather than a one-liner: folds whose state depends on
// earlier decisions, two-pointer windows, schedulers, string arithmetic,
// text justification, cron matching, path resolution and collision-free
// renames. Solutions avoid the just-bash differences listed in
// docs/ARCHITECTURE.md §13.2 so they also run on real bash/awk.
import { shell, md, code, ex, hid, lines } from './define.js';

const X = { difficulty: 'Extreme', original: true, roles: ['Data Engineer'] };

export default {
  problems: [
    shell({
      ...X,
      id: 'xh-sessionize-capped',
      title: 'Sessions with an Inactivity Gap and a Hard Length Cap',
      topics: ['awk Programming', 'Log Analysis', 'Sorting & Counting'],
      patterns: ['Sorted control-break fold'],
      domains: ['Product analytics'],
      summary: 'New session after 30 min idle OR once 60 min have passed since the session started.',
      description: md(
        '`clicks.txt` lines are `user epoch_seconds page`, unsorted. Per user, in time order, an event starts a **new session** when it is more than 1800 s after the previous event **or** at least 3600 s after the current session’s first event.',
        '',
        'Print `user session start end events distinct_pages` for every session, users ascending, sessions in order (numbered from 1 per user).',
      ),
      hints: ['Sort by user then time; carry `start`, `last`, counts and a per-session set of pages.', 'The cap is measured from the session start, not from the previous event — that’s what makes it a fold.'],
      solution: code`sort -k1,1 -k2,2n clicks.txt | awk '
function flush() { if (cur != "") print cur, sn, st, en, ev, dp }
$1 != cur { flush(); cur = $1; sn = 0; en = "" }
{
  if (en == "" || $2 - en > 1800 || $2 - st >= 3600) {
    if (en != "") flush()
    sn++; st = $2; ev = 0; dp = 0; delete seen
  }
  en = $2; ev++
  if (!($3 in seen)) { seen[$3] = 1; dp++ }
}
END { flush() }'
`,
      explanation: md('Gap-only sessionisation can be done with window functions, but a cap measured from the session *start* depends on where the previous session started — a fold over sorted events, which awk expresses naturally. `delete seen` empties the per-session set (POSIX awk since 2024 and every common awk).'),
      tests: [
        ex('Example', { 'clicks.txt': lines('u1 0 home', 'u1 600 search', 'u1 4000 home', 'u2 100 cart', 'u1 1200 search', 'u1 3600 item', 'u1 3700 item') }),
        hid('Cap splits a busy session', { 'clicks.txt': lines('a 0 p', 'a 1000 q', 'a 2000 p', 'a 3000 r', 'a 3599 s', 'a 3600 t', 'a 4000 t') }),
        hid('Exactly 30 minutes apart stays together', { 'clicks.txt': lines('z 0 x', 'z 1800 y', 'z 3601 y') }),
        hid('Single event', { 'clicks.txt': lines('solo 42 home') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-sliding-window-peak',
      title: 'Peak Requests in Any 60-Second Window per IP',
      topics: ['awk Programming', 'Log Analysis'],
      patterns: ['Two pointers over sorted times'],
      domains: ['Security'],
      summary: 'Max requests an IP made within any window [t, t+59] — a moving window, not fixed minutes.',
      description: md('`requests.txt` lines are `epoch_seconds ip`, unsorted. For each IP report the maximum number of its requests whose timestamps fit in some window of 60 consecutive seconds (`last − first ≤ 59`). Print `ip max`, sorted by max descending then IP ascending.'),
      hints: ['Sort by IP then time. For each new time t, move the left pointer forward while times[left] ≤ t − 60.', 'Bucketing by `int(t/60)` is wrong: a burst across a minute boundary gets split.'],
      solution: code`sort -k2,2 -k1,1n requests.txt | awk '
$2 != ip { if (ip != "") print ip, best; ip = $2; l = 1; n = 0; best = 0 }
{
  t[++n] = $1
  while (t[l] <= $1 - 60) l++
  if (n - l + 1 > best) best = n - l + 1
}
END { if (ip != "") print ip, best }' | sort -k2,2nr -k1,1
`,
      explanation: md('Fixed buckets miss bursts that straddle a boundary; a sliding window over sorted timestamps doesn’t. Each timestamp enters and leaves the window once, so it is O(n) after the sort.'),
      tests: [
        ex('Example', { 'requests.txt': lines('50 1.1.1.1', '70 1.1.1.1', '119 1.1.1.1', '120 1.1.1.1', '10 2.2.2.2', '200 2.2.2.2') }),
        hid('Boundary of 59 seconds', { 'requests.txt': lines('0 a', '59 a', '60 a') }),
        hid('Unsorted burst', { 'requests.txt': lines('5 x', '1 x', '3 x', '2 x', '100 y') }),
        hid('Identical timestamps', { 'requests.txt': lines('7 q', '7 q', '7 q') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-snapshot-diff',
      title: 'Diff Two CSV Snapshots by Key, Column by Column',
      topics: ['awk Programming', 'CSV Processing', 'Text Joins (join / paste / comm)'],
      patterns: ['Hash old snapshot, stream the new one'],
      domains: ['Data warehousing'],
      summary: 'Added, removed and changed rows — with the names of the changed columns.',
      description: md(
        '`old.csv` and `new.csv` share the header `id,…`. Compare rows by `id`. Print one line per differing id, ids ascending (numeric):',
        '',
        '- `<id> +` added in new; `<id> -` removed; `<id> ~ <col>,<col>` changed, listing changed column names in header order.',
        '',
        'Unchanged rows print nothing. If nothing differs, print `no changes`.',
      ),
      hints: ['Read old into a map (NR == FNR), record which ids appear in new, and emit removed ids in END.', 'Compare field by field with `split(old[id], o, ",")`.'],
      solution: code`out=$(awk -F, '
FNR == 1 { for (i = 1; i <= NF; i++) h[i] = $i; nf = NF; next }
NR == FNR { old[$1] = $0; next }
{
  seen[$1] = 1
  if (!($1 in old)) print $1, "+"
  else if (old[$1] != $0) {
    split(old[$1], o, ",")
    ch = ""
    for (i = 2; i <= nf; i++) if (o[i] != $i) { if (ch != "") ch = ch ","; ch = ch h[i] }
    print $1, "~", ch
  }
}
END { for (k in old) if (!(k in seen)) print k, "-" }' old.csv new.csv | sort -k1,1n)
if [ -n "$out" ]; then echo "$out"; else echo "no changes"; fi
`,
      explanation: md('Snapshot comparison is a full outer join on the key. Holding the old side in a hash and streaming the new side gives added/changed in one pass; whatever was never matched is the removed set.'),
      tests: [
        ex('Example', {
          'old.csv': lines('id,name,email,plan', '1,Ann,a@x,free', '2,Bob,b@x,pro', '3,Cy,c@x,free'),
          'new.csv': lines('id,name,email,plan', '1,Ann,ann@x,pro', '3,Cy,c@x,free', '10,Dee,d@x,free'),
        }),
        hid('Identical', { 'old.csv': lines('id,v', '1,a'), 'new.csv': lines('id,v', '1,a') }),
        hid('Everything replaced', { 'old.csv': lines('id,v', '5,a', '6,b'), 'new.csv': lines('id,v', '7,c') }),
        hid('Numeric id order', { 'old.csv': lines('id,v', '9,a', '10,a'), 'new.csv': lines('id,v', '9,b', '10,b') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-task-order',
      title: 'Order Tasks by Dependencies (and Name the Cycle)',
      topics: ['awk Programming', 'Functions & Scripts'],
      patterns: ['Kahn’s algorithm with smallest-first choice'],
      domains: ['Data pipelines'],
      summary: 'Topological order choosing the alphabetically smallest ready task; report tasks stuck in a cycle.',
      description: md(
        '`deps.txt` lines are either `task` (a task with no dependencies) or `task dep` (task needs dep first). Print `order: t1 t2 …` — at each step run the alphabetically smallest task whose dependencies are all done.',
        '',
        'If some tasks can never run, print `order:` with the tasks that could run, then `stuck: …` with the remaining tasks in alphabetical order.',
      ),
      hints: ['Track indegree per task and the list of dependants per dep; repeatedly pick the minimum ready task.', 'Avoid writing `var (expr)` concatenations — build strings with explicit `if` steps.'],
      solution: code`awk '
function smallest_ready(   k, best) {
  best = ""
  for (k in node) if (!(k in done) && indeg[k] == 0 && (best == "" || k < best)) best = k
  return best
}
{ node[$1] = 1; if (!($1 in indeg)) indeg[$1] = 0 }
NF == 2 { node[$2] = 1; if (!($2 in indeg)) indeg[$2] = 0; indeg[$1]++; deps[$2] = deps[$2] " " $1 }
END {
  order = ""
  while ((t = smallest_ready()) != "") {
    done[t] = 1
    if (order != "") order = order " "
    order = order t
    n = split(deps[t], nx, " ")
    for (i = 1; i <= n; i++) indeg[nx[i]]--
  }
  print "order: " order
  stuck = ""
  while (1) {
    best = ""
    for (k in node) if (!(k in done) && (best == "" || k < best)) best = k
    if (best == "") break
    done[best] = 1
    if (stuck != "") stuck = stuck " "
    stuck = stuck best
  }
  if (stuck != "") print "stuck: " stuck
}' deps.txt
`,
      explanation: md('Kahn’s algorithm runs whatever has no unmet dependencies; choosing the smallest ready task makes the order deterministic (what `tsort` does not promise). Whatever never becomes ready is exactly the set on or behind a cycle.'),
      tests: [
        ex('Example', { 'deps.txt': lines('load extract', 'transform extract', 'load transform', 'report load', 'extract', 'audit') }),
        hid('Cycle', { 'deps.txt': lines('a b', 'b c', 'c b', 'd') }),
        hid('Duplicate edges', { 'deps.txt': lines('x y', 'x y', 'y') }),
        hid('Independent tasks', { 'deps.txt': lines('c', 'a', 'b') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-fifo-stock-awk',
      title: 'FIFO Inventory Ledger in a Single awk Pass',
      topics: ['awk Programming', 'Report Formatting (printf / column)'],
      patterns: ['Queue implemented with head/tail indexes'],
      domains: ['Inventory / Supply chain'],
      summary: 'BUY adds a priced lot; SELL consumes the oldest lots first; report cost per sale and what’s left.',
      description: md(
        '`ledger.txt` lines in time order: `BUY <qty> <unit_price>` or `SELL <qty>`. Sales consume the oldest remaining units first. For each sale print `sell <n> cost=<cost> unfilled=<units>` (cost to 2 decimals; units not covered by stock are unfilled). At the end print `remaining=<units> value=<value>` (value of unsold stock, 2 decimals).',
      ),
      hints: ['Keep lots in arrays `q[i]`, `p[i]` with `head`/`tail` indexes; partially consume the head lot.'],
      solution: code`awk '
$1 == "BUY" { tail++; q[tail] = $2; p[tail] = $3 }
$1 == "SELL" {
  need = $2; cost = 0
  while (need > 0 && head < tail) {
    h = head + 1
    take = need
    if (q[h] < take) take = q[h]
    cost += take * p[h]; q[h] -= take; need -= take
    if (q[h] == 0) head++
  }
  printf "sell %d cost=%.2f unfilled=%d\n", ++ns, cost, need
}
END {
  r = 0; v = 0
  for (i = head + 1; i <= tail; i++) { r += q[i]; v += q[i] * p[i] }
  printf "remaining=%d value=%.2f\n", r, v
}' ledger.txt
`,
      explanation: md('A queue with two indexes is all FIFO needs: the head lot is partially consumed and only popped when empty. Each lot is popped once, so the whole ledger is O(n).'),
      tests: [
        ex('Example', { 'ledger.txt': lines('BUY 10 2.00', 'BUY 5 3.00', 'SELL 8', 'SELL 6', 'BUY 4 1.50', 'SELL 2') }),
        hid('Sell before any stock', { 'ledger.txt': lines('SELL 3', 'BUY 2 5', 'SELL 5') }),
        hid('Exact lot boundaries', { 'ledger.txt': lines('BUY 1 1', 'BUY 1 2', 'BUY 1 3', 'SELL 2', 'SELL 1') }),
        hid('Nothing sold', { 'ledger.txt': lines('BUY 3 0.10') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-throttle-kept',
      title: 'Suppress Repeats Relative to the Last Kept Event',
      topics: ['awk Programming', 'Log Analysis'],
      patterns: ['Fold with per-key "last kept" state'],
      domains: ['Platform / Ops'],
      summary: 'Keep an alert only if ≥ 5 s passed since the last kept alert with the same key; report per-key stats.',
      description: md(
        '`alerts.txt` lines are `epoch_seconds key message…`, in time order. Keep an alert if it is the first for its key or at least 5 seconds after the last **kept** alert for that key (suppressed ones don’t reset the clock).',
        '',
        'Print the kept lines unchanged, then `--`, then `<key> kept=<k> suppressed=<s>` per key in alphabetical order.',
      ),
      hints: ['Comparing with the previous alert (not the previous *kept* one) is the trap.'],
      solution: code`rule='{ k = $2; total[k]++; keep = (!(k in last) || $1 - last[k] >= 5); if (keep) { last[k] = $1; kept[k]++ } }'
awk "$rule"' keep { print }' alerts.txt
echo --
awk "$rule"' END { for (k in total) printf "%s kept=%d suppressed=%d\n", k, kept[k] + 0, total[k] - kept[k] }' alerts.txt | sort
`,
      explanation: md('Whether an alert is kept depends on earlier *decisions*, so it can’t be expressed as "compare with the previous row". The per-key `last` map carries exactly the state the rule needs.'),
      tests: [
        ex('Example', { 'alerts.txt': lines('0 cpu high', '3 cpu high', '6 cpu high', '8 disk full', '9 cpu high', '11 cpu high', '12 disk full') }),
        hid('Burst every second', { 'alerts.txt': lines('0 k a', '1 k a', '2 k a', '3 k a', '4 k a', '5 k a', '6 k a', '10 k a') }),
        hid('Single alert', { 'alerts.txt': lines('42 only one') }),
        hid('Many keys', { 'alerts.txt': lines('0 b x', '0 a x', '4 a x', '5 b x', '9 a x') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-template-render',
      title: 'A Tiny Template Engine with Defaults, Escapes and Errors',
      topics: ['awk Programming', 'Functions & Scripts', 'Conditionals & Exit Codes'],
      patterns: ['Scanner over a line with index/substr'],
      domains: ['Platform / Ops'],
      summary: 'Render {{name}} and {{name|default}} from a .env file; \\{{ is literal; report every missing variable.',
      description: md(
        'Render `template.txt` with values from `values.env` (`key=value`, split on the first `=`). Placeholders: `{{name}}` (spaces around the name allowed) and `{{name|default}}`. A backslash before `{{` makes it literal (`\\{{x}}` prints `{{x}}`).',
        '',
        'If any placeholder has no value and no default, print **only** `error: missing <name> at line <n>` for each one (in order), and the script must exit 1; otherwise print the rendered text and exit 0. Finish with `exit=<status>` on its own line.',
      ),
      hints: ['Scan each line with `index(s, "{{")`, copying text before it; check the character before for a backslash.', 'Collect output lines and errors, decide in END.'],
      solution: code`awk '
NR == FNR { i = index($0, "="); if (i) v[substr($0, 1, i - 1)] = substr($0, i + 1); next }
{
  out = ""; s = $0
  while ((i = index(s, "{{")) > 0) {
    if (i > 1 && substr(s, i - 1, 1) == "\\") {
      out = out substr(s, 1, i - 2) "{{"
      s = substr(s, i + 2)
    } else {
      j = index(substr(s, i + 2), "}}")
      if (j == 0) break
      expr = substr(s, i + 2, j - 1); name = expr; def = ""; hasdef = 0
      k = index(expr, "|")
      if (k) { name = substr(expr, 1, k - 1); def = substr(expr, k + 1); hasdef = 1 }
      gsub(/^ +| +$/, "", name)
      if (name in v) val = v[name]
      else if (hasdef) val = def
      else { err[++ne] = "error: missing " name " at line " FNR; val = "" }
      out = out substr(s, 1, i - 1) val
      s = substr(s, i + j + 3)
    }
  }
  text[++nl] = out s
}
END {
  if (ne) { for (e = 1; e <= ne; e++) print err[e]; exit 1 }
  for (l = 1; l <= nl; l++) print text[l]
}' values.env template.txt
echo "exit=$?"
`,
      explanation: md('A template engine is a scanner: find the next opener, copy what precedes it, parse up to the closer, substitute, continue after it. Buffering the output means a single missing variable produces errors only — never half a config file — and the exit status lets a deploy script stop.'),
      tests: [
        ex('Example', { 'values.env': lines('host=db.internal', 'port=5432', 'url=postgres://u:p@h/db?x=1'), 'template.txt': lines('host={{ host }}:{{port}}', 'dsn={{url}}', 'pool={{pool|10}} literal=\\{{host}}') }),
        hid('Missing variables', { 'values.env': lines('a=1'), 'template.txt': lines('{{a}} {{b}}', 'ok', '{{c}}{{a}}') }),
        hid('Empty default and empty value', { 'values.env': lines('e='), 'template.txt': lines('[{{e}}][{{f|}}]') }),
        hid('Unclosed placeholder stays', { 'values.env': lines('x=1'), 'template.txt': lines('{{x}} and {{y') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-justify-text',
      title: 'Fully Justify a Paragraph to a Given Width',
      topics: ['awk Programming', 'Report Formatting (printf / column)'],
      patterns: ['Greedy line fill + space distribution'],
      domains: ['Documents'],
      summary: 'Greedy word wrap; spread extra spaces evenly, leftmost gaps get the remainder; last line ragged.',
      description: md(
        'Join all words of `text.txt` and wrap them to the width in `width.txt`: put as many words on a line as fit with single spaces. Every line except the last is padded to exactly the width by widening the gaps — evenly, with the leftmost gaps getting one extra space when it doesn’t divide. A line with one word, and the last line, are left-aligned with single spaces. A word longer than the width sits alone on its line.',
      ),
      hints: ['Choose the words for a line first, then compute base = spaces / gaps and extra = spaces % gaps.'],
      solution: code`awk -v W="$(cat width.txt)" '
{ for (i = 1; i <= NF; i++) w[++n] = $i }
END {
  i = 1
  while (i <= n) {
    len = length(w[i]); j = i + 1
    while (j <= n && len + 1 + length(w[j]) <= W) { len += 1 + length(w[j]); j++ }
    gaps = j - i - 1
    line = w[i]
    if (j > n || gaps == 0) {
      for (k = i + 1; k < j; k++) line = line " " w[k]
    } else {
      chars = 0
      for (k = i; k < j; k++) chars += length(w[k])
      spaces = W - chars; base = int(spaces / gaps); extra = spaces % gaps
      for (k = i + 1; k < j; k++) {
        g = base
        if (k - i - 1 < extra) g++
        for (s = 0; s < g; s++) line = line " "
        line = line w[k]
      }
    }
    print line
    i = j
  }
}' text.txt
`,
      explanation: md('Full justification is greedy line breaking plus integer division of the slack: `base = slack / gaps` everywhere and one more space for the first `slack % gaps` gaps. Treating the last line and single-word lines separately is what typesetters do too.'),
      tests: [
        ex('Example', { 'width.txt': '16\n', 'text.txt': lines('This is an example of text', 'justification.') }),
        hid('Long word', { 'width.txt': '10\n', 'text.txt': lines('a supercalifragilistic b c') }),
        hid('Uneven gaps', { 'width.txt': '20\n', 'text.txt': lines('What must be acknowledgment shall be') }),
        hid('Everything fits', { 'width.txt': '80\n', 'text.txt': lines('short text') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-cron-next-run',
      title: 'When Does Each Cron Job Run Next?',
      topics: ['awk Programming', 'Date & Time', 'Functions & Scripts'],
      patterns: ['Field matcher + minute scan'],
      domains: ['Platform / Ops'],
      summary: 'Minute/hour cron fields with *, */n, lists, ranges and stepped ranges — next run after now.',
      description: md(
        '`now.txt` holds `HH:MM`. Each line of `crons.txt` is `<minute> <hour> <label>` where a field is a comma-separated list of `*`, `*/n`, `a`, `a-b` or `a-b/n` (minutes 0–59, hours 0–23).',
        '',
        'For each job print `<label> HH:MM` for its first run **strictly after** now, adding ` +1d` if that is tomorrow. Jobs that can never run print `<label> never`.',
      ),
      hints: ['Write `matches(field, value, max)`: split on commas; each part gives a start, end and step; value matches if start ≤ v ≤ end and (v − start) % step == 0.', 'Then scan minutes from now+1 for 1440 minutes.'],
      solution: code`awk -v now="$(cat now.txt)" '
function part_ok(part, v, maxv,   lo, hi, step, r, n, a) {
  step = 1
  if (index(part, "/")) { n = split(part, a, "/"); part = a[1]; step = a[2] + 0 }
  if (part == "*") { lo = 0; hi = maxv }
  else if (index(part, "-")) { n = split(part, r, "-"); lo = r[1] + 0; hi = r[2] + 0 }
  else { lo = part + 0; hi = lo; if (step > 1) hi = maxv }
  return v >= lo && v <= hi && (v - lo) % step == 0
}
function matches(field, v, maxv,   parts, n, i) {
  n = split(field, parts, ",")
  for (i = 1; i <= n; i++) if (part_ok(parts[i], v, maxv)) return 1
  return 0
}
BEGIN { split(now, t, ":"); start = (t[1] + 0) * 60 + t[2] }
{
  found = ""
  for (d = 1; d <= 1440 && found == ""; d++) {
    m = (start + d) % 1440
    if (matches($1, m % 60, 59) && matches($2, int(m / 60), 23)) {
      found = sprintf("%02d:%02d", int(m / 60), m % 60)
      if (start + d >= 1440) found = found " +1d"
    }
  }
  if (found == "") found = "never"
  print $3, found
}' crons.txt
`,
      explanation: md('Cron fields are unions of arithmetic progressions; one matcher handles all five forms. Scanning at most one day of minutes (1,440 checks) is simpler and safer than solving for the next value field by field, and naturally handles wrap-around to tomorrow.'),
      tests: [
        ex('Example', { 'now.txt': '10:07\n', 'crons.txt': lines('*/15 * quarter', '0 9-17 hourly_business', '30 2 nightly', '5,10 10 twice') }),
        hid('Just after midnight wrap', { 'now.txt': '23:59\n', 'crons.txt': lines('* * every_minute', '0 0 midnight', '59 23 same_minute') }),
        hid('Stepped ranges', { 'now.txt': '00:00\n', 'crons.txt': lines('10-50/20 */6 stepped', '7/10 3 from_seven') }),
        hid('Never', { 'now.txt': '12:00\n', 'crons.txt': lines('60 1 bad_minute', '0 24 bad_hour') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-bigint-arith',
      title: 'Add and Subtract Huge Integers Without bc',
      topics: ['awk Programming', 'Functions & Scripts', 'Data Validation'],
      patterns: ['Digit-by-digit string arithmetic'],
      domains: ['Finance'],
      summary: 'Sum and difference of arbitrarily long non-negative integers, as strings.',
      description: md('Each line of `pairs.txt` has two non-negative integers `a b`, possibly hundreds of digits long and possibly with leading zeros. Print `a+b=<sum> a-b=<difference>` (difference may be negative; no leading zeros; zero is `0`). Floating-point awk numbers lose precision after ~15 digits, so do the arithmetic on strings.'),
      hints: ['Strip leading zeros, compare by length then lexically, and always subtract the smaller from the larger.', 'Add/subtract right to left with a carry/borrow using substr.'],
      solution: code`awk '
function strip(a) { sub(/^0+/, "", a); if (a == "") a = "0"; return a }
function cmp(a, b,   i, x, y) {
  if (length(a) != length(b)) return (length(a) < length(b)) ? -1 : 1
  for (i = 1; i <= length(a); i++) {
    x = substr(a, i, 1) + 0; y = substr(b, i, 1) + 0
    if (x != y) return (x < y) ? -1 : 1
  }
  return 0
}
function add(a, b,   i, j, c, s, r) {
  i = length(a); j = length(b); c = 0; r = ""
  while (i > 0 || j > 0 || c) {
    s = c
    if (i > 0) s += substr(a, i, 1)
    if (j > 0) s += substr(b, j, 1)
    r = (s % 10) r; c = int(s / 10); i--; j--
  }
  return strip(r)
}
function subtract(a, b,   i, j, br, s, r) {
  i = length(a); j = length(b); br = 0; r = ""
  while (i > 0) {
    s = substr(a, i, 1) - br
    if (j > 0) s -= substr(b, j, 1)
    if (s < 0) { s += 10; br = 1 } else br = 0
    r = s r; i--; j--
  }
  return strip(r)
}
{
  x = strip($1); y = strip($2)
  if (cmp(x, y) >= 0) d = subtract(x, y)
  else { d = subtract(y, x); d = "-" d }
  print "a+b=" add(x, y), "a-b=" d
}' pairs.txt
`,
      explanation: md('awk numbers are doubles, exact only up to 2⁵³. Treating numbers as digit strings and doing schoolbook arithmetic is how arbitrary-precision libraries work. Comparison goes by length, then digit by digit — comparing the whole strings would let awk silently convert them to (imprecise) numbers.'),
      tests: [
        ex('Example', { 'pairs.txt': lines('123456789012345678901234567890 987654321098765432109876543210', '1000 1') }),
        hid('Leading zeros and zero', { 'pairs.txt': lines('000 0000', '0005 05') }),
        hid('Carry across many digits', { 'pairs.txt': lines('99999999999999999999999 1', '1 100000000000000000000000') }),
        hid('Equal lengths', { 'pairs.txt': lines('5000000000000000000000000001 4999999999999999999999999999') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-ini-to-json',
      title: 'Convert INI to Typed, Sorted JSON',
      topics: ['JSON (jq)', 'awk Programming', 'Data Validation'],
      patterns: ['Parse to triples, build with jq setpath'],
      domains: ['Platform / Ops'],
      summary: 'Sections become objects, numbers and booleans become JSON types, last key wins.',
      description: md(
        'Convert `app.ini` to JSON: `[section]` headers start an object; `key = value` lines go into the current section (keys before any section go into `"global"`). Values: `true`/`false` → booleans, integers/decimals → numbers, `"quoted"` → the string without quotes (kept as a string even if numeric), anything else → string. Lines starting with `;` or `#` and blank lines are ignored. Duplicate keys: last wins.',
        '',
        'Print compact JSON with keys sorted (`jq -c -S`).',
      ),
      hints: ['Let awk emit `section\\tkey\\tvalue\\tquoted?` lines; build the object in jq with `reduce … setpath([$s, $k]; value)`.', 'jq: `tonumber? // .` converts when possible.'],
      solution: code`awk '
/^[ \t]*([;#]|$)/ { next }
/^[ \t]*\[.*\][ \t]*$/ { s = $0; gsub(/^[ \t]*\[|\][ \t]*$/, "", s); next }
{
  i = index($0, "="); if (!i) next
  k = substr($0, 1, i - 1); v = substr($0, i + 1)
  gsub(/^[ \t]+|[ \t]+$/, "", k); gsub(/^[ \t]+|[ \t]+$/, "", v)
  q = 0
  if (v ~ /^".*"$/) { v = substr(v, 2, length(v) - 2); q = 1 }
  printf "%s\t%s\t%s\t%d\n", (s == "" ? "global" : s), k, v, q
}' app.ini | jq -R -s -c -S '
  split("\n") | map(select(length > 0) | split("\t"))
  | reduce .[] as $r ({}; setpath([$r[0], $r[1]];
      if $r[3] == "1" then $r[2]
      elif $r[2] == "true" then true
      elif $r[2] == "false" then false
      else ($r[2] | tonumber? // .) end))'
`,
      explanation: md('Two tools, each doing what it is best at: awk parses the line-oriented format into clean triples, jq builds and serialises the nested structure (so escaping is always correct). Quoted values stay strings — the reason INI parsers support quotes at all.'),
      tests: [
        ex('Example', { 'app.ini': lines('debug = true', '; comment', '[db]', 'host = db.internal', 'port = 5432', 'ratio=0.75', '', '[api]', 'token = "007"', 'name = my "app"') }),
        hid('Duplicate keys and sections', { 'app.ini': lines('[a]', 'x=1', '[b]', 'y=no', '[a]', 'x=2') }),
        hid('Only comments', { 'app.ini': lines('# nothing', ';', '') }),
        hid('Equals inside value', { 'app.ini': lines('[conn]', 'url = a=b=c', 'off = false') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-normalize-paths',
      title: 'Normalise File Paths Without realpath',
      topics: ['Parameter Expansion & Arrays', 'Functions & Scripts', 'Variables & Loops'],
      patterns: ['Stack of path segments'],
      domains: ['Developer tools'],
      summary: 'Resolve ., .. and repeated slashes for absolute and relative paths, purely lexically.',
      description: md(
        'For each line of `paths.txt` print its normalised form: collapse repeated `/`, drop `.` segments, let `..` remove the previous segment. For absolute paths `..` at the root is dropped (`/..` → `/`); for relative paths leading `..` segments are kept (`a/../../b` → `../b`). An empty result is `.` (relative) or `/` (absolute). No trailing slash except for `/` itself.',
      ),
      hints: ['Split on `/` into an array and push/pop segments on a stack array.', 'Pop only when the top is a real segment (not `..`); otherwise push `..` for relative paths.'],
      solution: code`norm() {
  local p=$1 abs=0 seg out="" n last top
  local -a st=() parts
  [ "\${p:0:1}" = / ] && abs=1
  IFS=/ read -ra parts <<< "$p"
  for seg in "\${parts[@]}"; do
    case "$seg" in
      ""|.) ;;
      ..)
        n=\${#st[@]}; top=""
        if [ "$n" -gt 0 ]; then last=$((n - 1)); top=\${st[$last]}; fi
        if [ "$n" -gt 0 ] && [ "$top" != .. ]; then
          unset "st[$last]"; st=("\${st[@]}")
        elif [ "$abs" -eq 0 ]; then
          st+=("..")
        fi ;;
      *) st+=("$seg") ;;
    esac
  done
  for seg in "\${st[@]}"; do out="$out/$seg"; done
  if [ "$abs" -eq 1 ]; then echo "\${out:-/}"; else out=\${out#/}; echo "\${out:-.}"; fi
}
while IFS= read -r line; do norm "$line"; done < paths.txt
`,
      explanation: md('Lexical normalisation is a stack machine over segments. The two subtle cases are `..` at the root (ignored, since `/` has no parent) and leading `..` in relative paths (kept, since the parent is unknown). This is purely textual — unlike `realpath`, it does not follow symlinks.'),
      tests: [
        ex('Example', { 'paths.txt': lines('/a//b/./c/../d/', 'a/../../b', './x/./y/..', '/..') }),
        hid('Empty results', { 'paths.txt': lines('a/..', '/a/..', '.', '//') }),
        hid('Many parents', { 'paths.txt': lines('../../x/../y', '/x/y/z/../../..') }),
        hid('Already normal', { 'paths.txt': lines('/usr/local/bin', 'rel/path') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-lowercase-collisions',
      title: 'Lower-Case Every File Name Without Clobbering Any',
      topics: ['File Operations', 'Parameter Expansion & Arrays', 'Functions & Scripts'],
      patterns: ['Reserve names, then resolve collisions deterministically'],
      domains: ['File management'],
      summary: 'Readme.MD and README.md can’t both become readme.md — suffix -1, -2 before the extension.',
      description: md(
        'Rename every regular file in the current directory to lower case. Names that are already lower case keep their name. Others are processed in **byte order** of their original names (`A` < `Z` < `a` — what `LC_ALL=C sort` gives on a real system; a plain `sort` uses locale collation, which can interleave cases); if the lower-case name is taken (by an existing file or an earlier rename), insert `-1`, `-2`, … before the **last** extension (or at the end if there is none), using the smallest free number.',
        '',
        'Print `old -> new` for each renamed file in processing order, then the final listing (`printf \'%s\\n\' * | sort`).',
      ),
      hints: ['First mark all already-lower-case names as taken.', '`base=${n%.*}; ext=${n##*.}` (handle the no-dot case) and loop k=1,2,… until free.', 'For a locale-proof byte order, sort on a key of fixed-width character codes (awk can build an ord table with `sprintf("%c", i)`).'],
      solution: code`declare -A taken
# Byte order without trusting the locale: sort on fixed-width ASCII codes.
mapfile -t files < <(ls | awk '
  BEGIN { for (i = 32; i < 127; i++) ord[sprintf("%c", i)] = i }
  { name[NR] = $0; if (length($0) > w) w = length($0) }
  END {
    for (r = 1; r <= NR; r++) {
      k = ""
      for (i = 1; i <= w; i++) {
        c = 0
        if (i <= length(name[r])) c = ord[substr(name[r], i, 1)]
        k = k sprintf("%03d", c)
      }
      print k " " name[r]
    }
  }' | sort | cut -d' ' -f2-)
for f in "\${files[@]}"; do
  lower=$(printf '%s' "$f" | tr 'A-Z' 'a-z')
  [ "$f" = "$lower" ] && taken[$f]=1
done
for f in "\${files[@]}"; do
  [ -f "$f" ] || continue
  lower=$(printf '%s' "$f" | tr 'A-Z' 'a-z')
  [ "$f" = "$lower" ] && continue
  new=$lower
  if [ -n "\${taken[$new]}" ]; then
    if [ "\${lower%.*}" = "$lower" ]; then base=$lower; ext=""; else base=\${lower%.*}; ext=".\${lower##*.}"; fi
    k=1
    while [ -n "\${taken[$base-$k$ext]}" ]; do k=$((k + 1)); done
    new="$base-$k$ext"
  fi
  taken[$new]=1
  mv "$f" "$new"
  echo "$f -> $new"
done
printf '%s\n' * | sort
`,
      explanation: md('A naive `mv "$f" "${f,,}"` silently overwrites one file with another. Reserving existing lower-case names first, processing in a fixed order and probing for the smallest free suffix makes the result collision-free and reproducible.'),
      tests: [
        ex('Example', { 'README.md': '1', 'Readme.MD': '2', 'readme.md': '3', 'Data.CSV': '4', 'notes': '5' }),
        hid('No extension collisions', { 'LICENSE': 'a', 'License': 'b', 'license': 'c' }),
        hid('Nothing to do', { 'a.txt': 'x', 'b': 'y' }),
        hid('Chain of collisions', { 'X.TXT': '1', 'x.Txt': '2', 'x-1.txt': '3' }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-heartbeat-downtime',
      title: 'Downtime Windows and Availability from Heartbeats',
      topics: ['awk Programming', 'Log Analysis', 'Report Formatting (printf / column)'],
      patterns: ['Gaps between consecutive events per key'],
      domains: ['Platform / Ops'],
      summary: 'A gap over 120 s between heartbeats is an outage; report windows and availability per host.',
      description: md(
        '`beats.txt` lines are `epoch_seconds host`, unsorted, possibly duplicated. Per host, any gap between consecutive distinct heartbeat times longer than 120 s is downtime from the earlier beat + 120 to the later beat. Print `<host> down <from> <to> <seconds>` for each window (hosts ascending, windows in time order), then — after all windows — one line per host (ascending) `<host> availability <pct>%` where availability = 1 − downtime / (last − first), to 2 decimals (100.00 if the span is 0).',
      ),
      hints: ['`sort -u` removes duplicate lines, `sort -k2,2 -k1,1n` orders them; then a control break on host.', 'Keep per-host first/last/downtime in arrays keyed by host and print the availability lines in END.'],
      solution: code`sort -u beats.txt | sort -k2,2 -k1,1n | awk '
{
  if ($2 != host) {
    host = $2; nh++; hosts[nh] = host; first[host] = $1; down[host] = 0
  } else if ($1 - last[host] > 120) {
    gap = $1 - last[host]
    print host, "down", last[host] + 120, $1, gap - 120
    down[host] += gap - 120
  }
  last[host] = $1
}
END {
  for (i = 1; i <= nh; i++) {
    h = hosts[i]; span = last[h] - first[h]; pct = 100
    if (span > 0) pct = 100 * (1 - down[h] / span)
    printf "%s availability %.2f%%\n", h, pct
  }
}'
`,
      explanation: md('Outages are gaps between consecutive events — the gaps-and-islands idea again, applied per host after sorting. Deduplicating first keeps repeated heartbeats from creating zero-length gaps, and guarding the zero span avoids a division by zero.'),
      tests: [
        ex('Example', { 'beats.txt': lines('0 web1', '60 web1', '400 web1', '460 web1', '0 db1', '100 db1', '200 db1') }),
        hid('Duplicates and disorder', { 'beats.txt': lines('300 a', '0 a', '0 a', '120 a', '600 a') }),
        hid('Single beat', { 'beats.txt': lines('5 solo') }),
        hid('Exactly 120 s is fine', { 'beats.txt': lines('0 h', '120 h', '241 h') }),
      ],
    }),

    shell({
      ...X,
      id: 'xh-merge-rotated-logs',
      title: 'Merge Rotated Logs and Detect Clock Gaps',
      topics: ['Sorting & Counting', 'Log Analysis', 'File Operations'],
      patterns: ['Stable merge + order-preserving dedupe'],
      domains: ['Application logs'],
      summary: 'Combine app.log, app.log.1 … app.log.N chronologically, drop overlap duplicates, flag silent gaps.',
      description: md(
        'Logs rotate as `app.log` (newest), `app.log.1`, `app.log.2`, … (higher = older; numbers may exceed 9). Lines are `epoch_seconds message…`. Rotation can duplicate a few boundary lines across files.',
        '',
        'Print all lines in chronological order (oldest file first, keeping each file’s own order for equal timestamps), dropping exact duplicate lines (first occurrence wins). Whenever the gap between consecutive printed lines exceeds 300 s, print `-- gap <seconds>s --` before the later line.',
      ),
      hints: ['Order the files numerically by suffix (oldest first): `ls app.log.* | sort -t. -k3,3nr`, then `app.log` last.', 'Concatenate, then `sort -s -k1,1n` (stable) and dedupe with awk.'],
      solution: code`files=$(ls app.log.* 2>/dev/null | sort -t. -k3,3nr)
cat $files app.log | sort -s -k1,1n | awk '
!seen[$0]++ {
  if (n++ && $1 - prev > 300) print "-- gap " $1 - prev "s --"
  prev = $1
  print
}'
`,
      explanation: md('Rotated files must be read oldest-first by **numeric** suffix (`.10` is older than `.9`). A stable sort keeps same-second lines in their original order, and order-preserving dedupe removes the copies rotation leaves at file boundaries.'),
      tests: [
        ex('Example', { 'app.log.2': lines('100 boot', '160 ready'), 'app.log.1': lines('160 ready', '200 job a', '900 job b'), 'app.log': lines('900 job b', '950 job c') }),
        hid('Double-digit rotations', { 'app.log.10': lines('1 oldest'), 'app.log.9': lines('2 older'), 'app.log': lines('3 newest') }),
        hid('Same second keeps order', { 'app.log.1': lines('5 first', '5 second'), 'app.log': lines('5 third') }),
        hid('Only current file', { 'app.log': lines('10 a', '400 b', '401 c') }),
      ],
    }),
  ],
};
