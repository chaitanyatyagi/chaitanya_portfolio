// Shell pack 03 — awk as a language and multi-file text work: group-by with
// several aggregates, two-file lookups (NR==FNR), join / paste / comm,
// quoted CSV fields, pivoting, running totals, percentiles from sorted
// input, fixed-width reports and column alignment.
import { shell, md, code, ex, hid, lines } from './define.js';
import { src, tag } from './sources.js';

export default {
  problems: [
    shell({
      id: 'sh-awk-group-stats',
      title: 'Count, Sum, Min and Max per Group in One awk Pass',
      difficulty: 'Medium',
      topics: ['awk Programming', 'CSV Processing', 'Report Formatting (printf / column)'],
      patterns: ['Several associative arrays keyed by group'],
      domains: ['E-commerce / Sales'],
      summary: 'Per category: orders, revenue, smallest and largest order — formatted.',
      description: md('`sales.csv` has a header `order_id,category,amount`. For each category print `<category> n=<count> sum=<total> min=<min> max=<max>` with amounts to two decimals, categories in ascending order.'),
      hints: ['Initialise min/max on the first row of each group: `if (!(c in n))` before incrementing.'],
      solution: code`awk -F, 'NR > 1 {
  c = $2; a = $3 + 0
  if (!(c in n)) { mn[c] = a; mx[c] = a }
  n[c]++; s[c] += a
  if (a < mn[c]) mn[c] = a
  if (a > mx[c]) mx[c] = a
}
END { for (c in n) printf "%s n=%d sum=%.2f min=%.2f max=%.2f\n", c, n[c], s[c], mn[c], mx[c] }' sales.csv | sort
`,
      explanation: md('Initialising min/max from the first value (not 0) is what makes negative or all-large amounts work. `(c in n)` tests membership without creating the key.'),
      tests: [
        ex('Example', { 'sales.csv': lines('order_id,category,amount', '1,toys,10', '2,books,7.5', '3,toys,32.25', '4,books,12') }),
        hid('Negative refunds', { 'sales.csv': lines('order_id,category,amount', '1,x,-5', '2,x,-1') }),
        hid('Single row', { 'sales.csv': lines('order_id,category,amount', '9,solo,3') }),
      ],
    }),

    shell({
      id: 'sh-two-file-lookup',
      title: 'Enrich Orders from a Lookup File (NR==FNR)',
      difficulty: 'Medium',
      topics: ['awk Programming', 'Text Joins (join / paste / comm)', 'CSV Processing'],
      patterns: ['Load first file into a map, stream the second'],
      domains: ['E-commerce / Sales'],
      summary: 'Attach the customer’s country to each order; unknown customers get "??".',
      description: md('`customers.csv` (`id,country`) and `orders.csv` (`order_id,customer_id,amount`), no headers. Print each order as `order_id,customer_id,country,amount` in the original order; customers missing from the lookup get country `??`.'),
      hints: ['`awk -F, \'NR == FNR { cc[$1] = $2; next } …\' customers.csv orders.csv` — assign a value (`cc[$1] = $2`), not just reference the key.'],
      solution: code`awk -F, 'NR == FNR { cc[$1] = $2; next }
{ print $1 "," $2 "," (($2 in cc) ? cc[$2] : "??") "," $3 }' customers.csv orders.csv
`,
      explanation: md('`NR == FNR` is true only while reading the first file, which turns awk into a hash join: build on the small side, probe with the big side, no sorting required (unlike `join`).'),
      tests: [
        ex('Example', { 'customers.csv': lines('1,IN', '2,US'), 'orders.csv': lines('o1,2,10', 'o2,3,5', 'o3,1,7') }),
        hid('Duplicate lookup rows — last wins', { 'customers.csv': lines('1,DE', '1,FR'), 'orders.csv': lines('x,1,1') }),
        hid('No matches', { 'customers.csv': lines('9,JP'), 'orders.csv': lines('a,1,2', 'b,2,3') }),
      ],
    }),

    shell({
      id: 'sh-join-command',
      title: 'Inner and Left Joins with the join Command',
      difficulty: 'Medium',
      topics: ['Text Joins (join / paste / comm)', 'Sorting & Counting'],
      patterns: ['Sort both sides on the key, then join'],
      domains: ['Data warehousing'],
      summary: 'Inner join, then a left join that marks missing matches.',
      description: md('`left.txt` and `right.txt` are space-separated `key value` lines (unsorted). Print the inner join `key left right` sorted by key, then `--`, then a left join where unmatched left keys show `NULL` as the right value.'),
      hints: ['`join` requires both inputs sorted on the join field: `join <(sort left.txt) <(sort right.txt)`.', 'Left join: `join -a1` keeps unpaired left lines; fill the missing column with awk (`NF == 2 { $3 = "NULL" } 1`). GNU join can also do it with `-e NULL -o auto`.'],
      solution: code`join <(sort left.txt) <(sort right.txt)
echo --
join -a1 <(sort left.txt) <(sort right.txt) | awk 'NF == 2 { $3 = "NULL" } 1'
`,
      explanation: md('`join` is a merge join, so unsorted input silently drops matches. `-a1` keeps unpaired lines from file 1; a short awk step fills the missing value (GNU `join -e NULL -o auto` does the same, but `-o` field specs vary between implementations).'),
      tests: [
        ex('Example', { 'left.txt': lines('b 2', 'a 1', 'c 3'), 'right.txt': lines('c z', 'a x') }),
        hid('No overlap', { 'left.txt': lines('p 1'), 'right.txt': lines('q 2') }),
        hid('All match', { 'left.txt': lines('k1 v1', 'k2 v2'), 'right.txt': lines('k2 w2', 'k1 w1') }),
      ],
    }),

    shell({
      id: 'sh-comm-set-ops',
      title: 'Set Difference and Intersection with comm',
      difficulty: 'Easy',
      topics: ['Text Joins (join / paste / comm)', 'Sorting & Counting'],
      patterns: ['comm -12 / -23 / -13'],
      domains: ['Data quality'],
      summary: 'Which ids are only in yesterday’s extract, only in today’s, and in both?',
      description: md('Print three sections from `yesterday.txt` and `today.txt` (one id per line, possibly unsorted, possibly with duplicates): `removed:` then ids only in yesterday, `added:` then ids only in today, `kept:` then ids in both — each section sorted and de-duplicated.'),
      hints: ['`comm` needs sorted, de-duplicated input: `sort -u`.', '`-23` = only in file 1, `-13` = only in file 2, `-12` = in both.'],
      solution: code`a=$(sort -u yesterday.txt); b=$(sort -u today.txt)
echo removed:; comm -23 <(echo "$a") <(echo "$b")
echo added:;   comm -13 <(echo "$a") <(echo "$b")
echo kept:;    comm -12 <(echo "$a") <(echo "$b")
`,
      explanation: md('`comm` compares two sorted files line by line in three columns; suppressing columns gives every set operation. It is the fastest way to diff two id lists on the command line.'),
      tests: [
        ex('Example', { 'yesterday.txt': lines('c', 'a', 'b', 'a'), 'today.txt': lines('d', 'b', 'c') }),
        hid('Identical', { 'yesterday.txt': lines('x', 'y'), 'today.txt': lines('y', 'x') }),
        hid('Disjoint', { 'yesterday.txt': lines('1'), 'today.txt': lines('2') }),
      ],
    }),

    shell({
      id: 'sh-paste-columns',
      title: 'Zip Files Side by Side and Rows into One Line',
      difficulty: 'Easy',
      topics: ['Text Joins (join / paste / comm)', 'Pipes & Redirection'],
      patterns: ['paste -d / paste -s'],
      domains: ['Reporting'],
      summary: 'Combine two column files into CSV, then join a list into one comma line.',
      description: md('Print `names.txt` and `scores.txt` side by side as `name,score` lines. Then print all names on one line separated by `;`.'),
      hints: ['`paste -d, names.txt scores.txt`', '`paste -s -d\';\' names.txt` (give `-s` and `-d` separately for portability).'],
      solution: code`paste -d, names.txt scores.txt
paste -s -d';' names.txt
`,
      explanation: md('`paste` is the column-wise counterpart of `cat`. With `-s` it serialises one file into a single line — a quick way to build an `IN (…)` list.'),
      tests: [
        ex('Example', { 'names.txt': lines('ann', 'bob', 'cy'), 'scores.txt': lines('90', '75', '88') }),
        hid('Uneven lengths', { 'names.txt': lines('a', 'b'), 'scores.txt': lines('1') }),
        hid('Single name', { 'names.txt': lines('solo'), 'scores.txt': lines('1') }),
      ],
    }),

    shell({
      id: 'sh-quoted-csv',
      title: 'Sum a Column When Some Fields Contain Commas',
      difficulty: 'Hard',
      topics: ['CSV Processing', 'awk Programming', 'Regular Expressions'],
      patterns: ['Quote-aware field splitting'],
      domains: ['Data ingestion'],
      summary: 'Fields may be quoted and contain commas; sum the third column correctly.',
      description: md('`items.csv` (header `id,name,price`) follows CSV quoting: a field may be wrapped in double quotes and then contain commas. No field contains a quote or newline. Print the total `price` with two decimals and the number of rows.'),
      hints: ['A naive `-F,` splits `"Pen, blue"` into two fields.', 'Walk each line character by character in awk, toggling an `inq` flag on `"` — or replace commas inside quotes first.'],
      solution: code`awk 'NR > 1 {
  n = 0; f = ""; inq = 0
  for (i = 1; i <= length($0); i++) {
    ch = substr($0, i, 1)
    if (ch == "\"") inq = !inq
    else if (ch == "," && !inq) { fld[++n] = f; f = "" }
    else f = f ch
  }
  fld[++n] = f
  total += fld[3]; rows++
}
END { printf "total=%.2f rows=%d\n", total, rows }' items.csv
`,
      explanation: md('CSV is not "split on commas". A tiny state machine (inside quotes or not) splits correctly; gawk’s `FPAT` does the same declaratively but isn’t portable — and real tools (`csvkit`, `mlr`, `duckdb`) are the right answer at scale.'),
      tests: [
        ex('Example', { 'items.csv': lines('id,name,price', '1,"Pen, blue",1.50', '2,Pad,3.25', '3,"Ink, black, large",10') }),
        hid('Quoted numbers', { 'items.csv': lines('id,name,price', '1,"a","2.00"', '2,"b,c","3"') }),
        hid('Header only', { 'items.csv': lines('id,name,price') }),
      ],
    }),

    shell({
      id: 'sh-pivot-month',
      title: 'Pivot Monthly Revenue into Columns',
      difficulty: 'Hard',
      topics: ['awk Programming', 'Report Formatting (printf / column)', 'CSV Processing'],
      patterns: ['2-D aggregation + dynamic header'],
      domains: ['Reporting'],
      summary: 'Rows per region, one column per month present, zeros for gaps.',
      description: md('`rev.csv` (header `date,region,amount`, dates `YYYY-MM-DD`). Output a CSV with header `region,<month1>,<month2>…` (months `YYYY-MM` present in the data, ascending) and one row per region (ascending) with that month’s total (integers), `0` where missing.'),
      hints: ['Collect months and regions as array keys, sort them by piping through `sort` inside awk is unsupported here — collect, then sort in bash, or build sorted lists with a simple insertion sort in awk.'],
      solution: code`months=$(tail -n +2 rev.csv | cut -c1-7 | sort -u | paste -s -d, -)
tail -n +2 rev.csv | awk -F, -v months="$months" '
  { t[$2 "," substr($1, 1, 7)] += $3; r[$2] = 1 }
  END {
    nm = split(months, m, ",")
    printf "region"; for (i = 1; i <= nm; i++) printf ",%s", m[i]; print ""
    for (reg in r) {
      line = reg
      for (i = 1; i <= nm; i++) line = line "," (t[reg "," m[i]] + 0)
      print line
    }
  }' | { IFS= read -r head; echo "$head"; sort; }
`,
      explanation: md('Pivoting needs the column list up front, so it is computed first (sorted, unique months) and passed in with `-v`. Rows come out of a hash in arbitrary order, so the body is sorted while the header line is read off first.'),
      tests: [
        ex('Example', { 'rev.csv': lines('date,region,amount', '2024-01-05,EU,10', '2024-02-01,EU,5', '2024-01-20,US,7', '2024-01-21,EU,1') }),
        hid('Gap month', { 'rev.csv': lines('date,region,amount', '2024-01-01,A,1', '2024-03-01,B,2') }),
        hid('Single cell', { 'rev.csv': lines('date,region,amount', '2023-12-31,X,9') }),
      ],
    }),

    shell({
      id: 'sh-running-total',
      title: 'Running Total and Percent of Total',
      difficulty: 'Medium',
      topics: ['awk Programming', 'Report Formatting (printf / column)'],
      patterns: ['Two passes over one file'],
      domains: ['Finance'],
      summary: 'For each day print the amount, the running total and the share of the grand total.',
      description: md('`daily.txt` has `date amount` lines in date order. Print `date amount running pct%` where `pct` is the running total as a percentage of the grand total with one decimal.'),
      hints: ['Read the file twice: `awk \'NR == FNR { total += $2; next } …\' daily.txt daily.txt`.'],
      solution: code`awk 'NR == FNR { total += $2; next } { run += $2; printf "%s %d %d %.1f%%\n", $1, $2, run, 100 * run / total }' daily.txt daily.txt
`,
      explanation: md('The share of total needs the total before the first output line. Reading the file twice keeps memory constant (no buffering), and `%%` prints a literal percent sign.'),
      tests: [
        ex('Example', { 'daily.txt': lines('2024-01-01 10', '2024-01-02 30', '2024-01-03 60') }),
        hid('Single day', { 'daily.txt': lines('d 5') }),
        hid('Uneven', { 'daily.txt': lines('a 1', 'b 1', 'c 1') }),
      ],
    }),

    shell({
      id: 'sh-percentile-sorted',
      title: 'p50, p90 and p99 Latency from a Log',
      difficulty: 'Hard',
      topics: ['awk Programming', 'Sorting & Counting', 'Log Analysis'],
      patterns: ['Nearest-rank percentile on sorted values'],
      domains: ['Web server logs'],
      summary: 'Nearest-rank percentiles of the last field, computed with sort + awk.',
      description: md('The last field of each line in `latency.log` is a latency in ms. Print `p50=<v> p90=<v> p99=<v> max=<v>` using the **nearest-rank** method: the value at position `ceil(p/100 × n)` of the ascending sorted list.'),
      hints: ['`awk \'{print $NF}\' | sort -n` then load into an array; ceil(x) = `int(x) + (x > int(x))` for positive x.'],
      solution: code`awk '{ print $NF }' latency.log | sort -n | awk '
  { v[NR] = $1 }
  function rank(p,   x) { x = p / 100 * NR; return (x == int(x)) ? x : int(x) + 1 }
  END { printf "p50=%s p90=%s p99=%s max=%s\n", v[rank(50)], v[rank(90)], v[rank(99)], v[NR] }'
`,
      explanation: md('Nearest rank never interpolates, so the answer is always an observed value — what most SLO dashboards report. Sorting numerically (`-n`) matters: lexical order puts 1000 before 200.'),
      tests: [
        ex('Example', { 'latency.log': lines(...[120, 80, 300, 95, 110, 2000, 105, 90, 100, 130].map((ms, i) => `GET /x ${i} ${ms}`)) }),
        hid('Single request', { 'latency.log': lines('GET / 42') }),
        hid('Hundred values', { 'latency.log': lines(...Array.from({ length: 100 }, (_, i) => `r ${100 - i}`)) }),
      ],
    }),

    shell({
      id: 'sh-fixed-width-report',
      title: 'A Fixed-Width Report with a Totals Line',
      difficulty: 'Medium',
      topics: ['Report Formatting (printf / column)', 'awk Programming'],
      patterns: ['printf widths + footer'],
      domains: ['Reporting'],
      summary: 'Left-aligned names, right-aligned numbers, separator and total.',
      description: md('`team.csv` (no header) has `name,hours`. Print a report: header `Name       Hours` (name column width 10, hours width 6 right-aligned, one space between), a line of 17 dashes, each row formatted the same way with hours to 1 decimal, the dashes again, and `Total` with the sum.'),
      hints: ['`printf "%-10s %6.1f\\n"` for rows; `%6s` for the header text.'],
      solution: code`awk -F, '
  BEGIN { printf "%-10s %6s\n", "Name", "Hours"; line = "-----------------" ; print line }
  { printf "%-10s %6.1f\n", $1, $2; t += $2 }
  END { print line; printf "%-10s %6.1f\n", "Total", t }' team.csv
`,
      explanation: md('`%-10s` left-pads names to a column; `%6.1f` right-aligns numbers with fixed decimals — so columns line up regardless of value length.'),
      tests: [
        ex('Example', { 'team.csv': lines('ann,7.5', 'bob,8', 'christina,12.2') }),
        hid('Single row', { 'team.csv': lines('x,0') }),
        hid('Large numbers', { 'team.csv': lines('a,1000', 'b,234.57') }),
      ],
    }),

    shell({
      id: 'sh-column-align',
      title: 'Align a Ragged Table with column',
      difficulty: 'Easy',
      topics: ['Report Formatting (printf / column)'],
      patterns: ['column -t -s'],
      domains: ['Reporting'],
      summary: 'Pretty-print a comma-separated table with aligned columns.',
      description: md('Print `inventory.csv` as an aligned table: columns separated by at least two spaces, using `column`.'),
      hints: ['`column -t -s,`'],
      solution: code`column -t -s, inventory.csv
`,
      explanation: md('`column -t` computes widths from the data — the fastest way to make CSV readable in a terminal. Empty fields can collapse in some implementations; fill them first if layout matters.'),
      tests: [
        ex('Example', { 'inventory.csv': lines('sku,name,qty', 'A1,Widget,10', 'B22,Gadget Pro,3') }),
        hid('Single column', { 'inventory.csv': lines('x', 'yy') }),
        hid('Wide values', { 'inventory.csv': lines('k,v', 'a-very-long-key,1') }),
      ],
    }),

    shell({
      id: 'sh-group-concat',
      title: 'Group Values into One Line per Key',
      difficulty: 'Medium',
      topics: ['awk Programming', 'Sorting & Counting'],
      patterns: ['String aggregation in awk'],
      domains: ['Data warehousing'],
      summary: 'customer → sorted, distinct product list (like GROUP_CONCAT).',
      description: md('`purchases.txt` has `customer product` lines. Print `customer: p1,p2,…` per customer with distinct products in ascending order, customers ascending.'),
      hints: ['`sort -u` on whole lines orders by customer then product and drops repeats; then concatenate with awk when the key changes.'],
      solution: code`sort -u purchases.txt | awk '
  $1 != cur { if (cur != "") print cur ": " list; cur = $1; list = $2; next }
  { list = list "," $2 }
  END { if (cur != "") print cur ": " list }'
`,
      explanation: md('Sorting first turns grouping into a streaming "control break": emit the previous group whenever the key changes. Memory stays O(one group).'),
      tests: [
        ex('Example', { 'purchases.txt': lines('bob pen', 'ann ink', 'bob cap', 'ann ink', 'ann pad') }),
        hid('Single customer', { 'purchases.txt': lines('z a') }),
        hid('Products repeat across customers', { 'purchases.txt': lines('b x', 'a x', 'b y', 'a x') }),
      ],
    }),

    shell({
      id: 'sh-file-permissions',
      title: 'Decode a Permission String into Octal',
      difficulty: 'Medium',
      topics: ['awk Programming', 'File Operations'],
      patterns: ['Character mapping with weights'],
      domains: ['Platform / Ops'],
      ...tag(src('gs-3', 'Write a Perl and awk script to get the permissions of a file or a directory')),
      summary: 'Turn `ls -l` style strings like -rwxr-x--- into 750 and a type label.',
      description: md('`listing.txt` has lines `<mode> <name>` where mode is 10 characters like `drwxr-x---`. Print `<name> <type> <octal>` where type is `dir`, `file` or `link` (`d`, `-`, `l`), and octal is the 3-digit permission (r=4, w=2, x=1 per triad).'),
      hints: ['For each triad, add 4/2/1 when the character is not `-`.'],
      solution: code`awk '{
  m = $1; t = substr(m, 1, 1)
  type = (t == "d") ? "dir" : (t == "l") ? "link" : "file"
  o = ""
  for (k = 0; k < 3; k++) {
    v = 0
    if (substr(m, 2 + 3 * k, 1) != "-") v += 4
    if (substr(m, 3 + 3 * k, 1) != "-") v += 2
    if (substr(m, 4 + 3 * k, 1) != "-") v += 1
    o = o v
  }
  print $2, type, o
}' listing.txt
`,
      explanation: md('Permission bits are three octal digits, one per triad; each letter is a bit with weight 4, 2 or 1. On a real system `stat -c %a` prints this directly, but the decoding is the classic interview exercise.'),
      tests: [
        ex('Example', { 'listing.txt': lines('-rwxr-x--- run.sh', 'drwxr-xr-x data', 'lrwxrwxrwx latest') }),
        hid('No permissions', { 'listing.txt': lines('---------- locked') }),
        hid('Write only', { 'listing.txt': lines('--w--w--w- odd') }),
      ],
    }),
  ],
};
