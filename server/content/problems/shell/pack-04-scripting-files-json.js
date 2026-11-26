// Shell pack 04 — bash as a programming language and file/JSON work:
// arrays and associative arrays, parameter expansion, functions with return
// codes, argument-style validation, find + loops for housekeeping (archive,
// move by type, sizes per folder), epoch date arithmetic, and jq for JSON
// lines (filter, group, flatten, convert to CSV).
import { shell, md, code, ex, hid, lines } from './define.js';
import { src, tag } from './sources.js';

export default {
  problems: [
    shell({
      id: 'sh-total-size-by-ext',
      title: 'Total Size of All PDF Files',
      difficulty: 'Easy',
      topics: ['File Operations', 'Variables & Loops'],
      patterns: ['Glob + wc -c sum'],
      domains: ['File management'],
      ...tag(src('amazon-ae-326', 'calculate the total size of all the PDF files in the directory')),
      summary: 'Sum the byte size of every *.pdf in the current directory (case-insensitive extension).',
      description: md('Print `<count> files, <bytes> bytes` for all files in the current directory whose name ends in `.pdf` in any letter case (`.PDF`, `.Pdf`…). Print `0 files, 0 bytes` if there are none.'),
      hints: ['`shopt -s nocaseglob` or match with `case` on a lowercased name; `wc -c < file` gives the size.'],
      solution: code`n=0; total=0
for f in *; do
  [ -f "$f" ] || continue
  lower=$(printf '%s' "$f" | tr 'A-Z' 'a-z')
  case "$lower" in
    *.pdf) size=$(wc -c < "$f"); n=$((n + 1)); total=$((total + size)) ;;
  esac
done
echo "$n files, $total bytes"
`,
      explanation: md('Iterating a glob and summing `wc -c` is portable; on a real system `du -cb *.pdf` or `find -name \'*.pdf\' -printf \'%s\\n\'` are faster. Lower-casing the name makes the match case-insensitive without shell options.'),
      tests: [
        ex('Example', { 'a.pdf': 'x'.repeat(100), 'B.PDF': 'y'.repeat(50), 'c.txt': 'z'.repeat(999), 'notpdf.pdf.bak': 'q' }),
        hid('No PDFs', { 'r.md': 'x' }),
        hid('Spaces in names', { 'my report.Pdf': 'abc' }),
      ],
    }),

    shell({
      id: 'sh-archive-old-logs',
      title: 'Archive Logs Older Than 7 Days',
      difficulty: 'Medium',
      topics: ['File Operations', 'Date & Time', 'Variables & Loops'],
      patterns: ['Date from file name + epoch comparison'],
      domains: ['Platform / Ops'],
      ...tag(src('amazon-ae-237', 'find files older than 7days and zip them and move to specific folder'), src('amazon-ae2', 'group files of particular format and zip and move it to given folder location')),
      summary: 'Gzip logs whose name-date is more than 7 days before a reference date and move them to archive/.',
      description: md(
        'Log files are named `app-YYYY-MM-DD.log`. The reference "today" is in `today.txt`. For every log **more than 7 days** older than today, gzip it into `archive/` (creating the folder) as `archive/<name>.gz` and remove the original.',
        '',
        'Then print the sorted names of the remaining `.log` files, a line `--`, and the sorted contents of `archive/`.',
      ),
      hints: ['Compare epoch seconds: `date -u -d "$d" +%s`; 7 days = 604800 s.', '`gzip -c "$f" > "archive/$f.gz" && rm "$f"`.'],
      solution: code`today=$(date -u -d "$(cat today.txt)" +%s)
mkdir -p archive
for f in app-*.log; do
  [ -e "$f" ] || continue
  d=\${f#app-}; d=\${d%.log}
  age=$(( (today - $(date -u -d "$d" +%s)) / 86400 ))
  if [ "$age" -gt 7 ]; then
    gzip -c "$f" > "archive/$f.gz" && rm "$f"
  fi
done
ls *.log 2>/dev/null | sort
echo --
ls archive | sort
`,
      explanation: md('Relying on mtimes (`find -mtime +7`) is the usual tool, but file names often carry the business date — parsing it with parameter expansion and comparing epochs is deterministic. "More than 7 days" means 8+ whole days.'),
      tests: [
        ex('Example', { 'today.txt': '2024-03-15\n', 'app-2024-03-01.log': 'a', 'app-2024-03-08.log': 'b', 'app-2024-03-07.log': 'c', 'app-2024-03-14.log': 'd', 'other.txt': 'x' }),
        hid('Nothing old', { 'today.txt': '2024-01-10\n', 'app-2024-01-09.log': 'x' }),
        hid('Across a month', { 'today.txt': '2024-03-02\n', 'app-2024-02-22.log': 'x', 'app-2024-02-23.log': 'y' }),
      ],
    }),

    shell({
      id: 'sh-move-by-extension',
      title: 'Sort Files into Folders by Type',
      difficulty: 'Easy',
      topics: ['File Operations', 'Parameter Expansion & Arrays'],
      patterns: ['${f##*.} + mkdir -p + mv'],
      domains: ['File management'],
      ...tag(src('amazon-ae2', 'group files of particular format and zip and move it to given folder location')),
      summary: 'Move each file into a folder named after its lower-cased extension; files without one go to "other".',
      description: md('For every regular file in the current directory, move it into a sub-folder named after its extension in lower case (`photo.JPG` → `jpg/photo.JPG`). Files without an extension go to `other/`. Then print every file path (`find . -type f`), sorted.'),
      hints: ['`ext=${f##*.}` — if it equals `$f` there was no dot.'],
      solution: code`for f in *; do
  [ -f "$f" ] || continue
  ext=\${f##*.}
  if [ "$ext" = "$f" ]; then dir=other; else dir=$(printf '%s' "$ext" | tr 'A-Z' 'a-z'); fi
  mkdir -p "$dir"
  mv "$f" "$dir/"
done
find . -type f | sort
`,
      explanation: md('`${f##*.}` strips everything up to the last dot; when no dot exists the string is unchanged, which is the cheap "no extension" test.'),
      tests: [
        ex('Example', { 'a.csv': '1', 'b.CSV': '2', 'photo.JPG': '3', 'README': '4', 'x.tar.gz': '5' }),
        hid('Single file', { 'only.txt': 'x' }),
        hid('No extensions', { 'Makefile': 'x', 'LICENSE': 'y' }),
      ],
    }),

    shell({
      id: 'sh-folder-sizes',
      title: 'Top Space-Consuming Folders',
      difficulty: 'Medium',
      topics: ['File Operations', 'Sorting & Counting', 'awk Programming'],
      patterns: ['find + awk aggregation by top-level directory'],
      domains: ['Platform / Ops'],
      ...tag(src('amazon-devops', 'report on 10 top space-consuming workspaces (folders) with consumption details')),
      summary: 'Bytes per top-level folder under ws/ (recursive), largest first, top 3.',
      description: md('Under `ws/` every first-level sub-folder is a workspace. Print the 3 largest workspaces by total bytes of all files inside them (recursively) as `<bytes> <name>`, largest first, ties by name.'),
      hints: ['`find ws -type f` lists files; `wc -c` per file; aggregate by the second path segment.'],
      solution: code`find ws -type f | while IFS= read -r f; do
  printf '%s %s\n' "$(wc -c < "$f" | tr -d ' ')" "$(printf '%s' "$f" | cut -d/ -f2)"
done | awk '{ s[$2] += $1 } END { for (k in s) print s[k], k }' | sort -k1,1nr -k2,2 | head -n 3
`,
      explanation: md('On a real box this is `du -s ws/* | sort -nr | head` — `du` counts disk blocks, not bytes. Summing file sizes per top-level folder shows the same idea with exact numbers, and `while IFS= read -r` survives spaces in paths.'),
      tests: [
        ex('Example', { 'ws/alpha/a.bin': 'x'.repeat(300), 'ws/alpha/sub/b.bin': 'x'.repeat(200), 'ws/beta/c.bin': 'x'.repeat(450), 'ws/gamma/d.bin': 'x'.repeat(10), 'ws/delta/e.bin': 'x'.repeat(5) }),
        hid('Tie by name', { 'ws/b/x': 'xx', 'ws/a/y': 'yy' }),
        hid('Deep nesting', { 'ws/one/a/b/c/d.txt': 'x'.repeat(42) }),
      ],
    }),

    shell({
      id: 'sh-assoc-array-counts',
      title: 'Count Events per User with a Bash Associative Array',
      difficulty: 'Medium',
      topics: ['Parameter Expansion & Arrays', 'Variables & Loops'],
      patterns: ['declare -A + while read'],
      domains: ['Product analytics'],
      summary: 'Pure bash (no awk): totals per user, sorted by count then name.',
      description: md('`events.txt` has `user event` lines. Using bash associative arrays (no awk/sort for the counting), print `<user> <count>` sorted by count descending then user ascending (you may use `sort` for the final ordering).'),
      hints: ['`declare -A c; while read -r u e; do n=${c[$u]:-0}; c[$u]=$((n + 1)); done < events.txt`', 'Loop over `"${!c[@]}"` to print keys.'],
      solution: code`declare -A c
while read -r u e; do
  [ -n "$u" ] || continue
  n=\${c[$u]:-0}
  c[$u]=$((n + 1))
done < events.txt
for u in "\${!c[@]}"; do echo "$u \${c[$u]}"; done | sort -k2,2nr -k1,1
`,
      explanation: md('Bash 4 associative arrays make small aggregations possible without spawning awk. `${c[$u]:-0}` supplies 0 for unseen keys (read it into a plain variable first — defaults inside `$(( ))` are fragile across shells); iteration order of `${!c[@]}` is unspecified, hence the final sort.'),
      tests: [
        ex('Example', { 'events.txt': lines('ann click', 'bob view', 'ann view', 'cy click', 'ann click', 'bob click') }),
        hid('Blank lines', { 'events.txt': lines('', 'x a', '', 'x b') }),
        hid('All tied', { 'events.txt': lines('c e', 'a e', 'b e') }),
      ],
    }),

    shell({
      id: 'sh-param-expansion',
      title: 'Parameter Expansion Workout',
      difficulty: 'Medium',
      topics: ['Parameter Expansion & Arrays', 'Variables & Loops'],
      patterns: ['${#v} ${v%/*} ${v##*/} ${v//a/b} ${v^^} ${v:-x}'],
      domains: ['Data lake / Storage'],
      summary: 'Split object-store paths into bucket, directory, file, stem and extension — no external commands.',
      description: md('Each line of `paths.txt` is like `s3://bucket/dir/sub/file.name.ext`. Using only parameter expansion, print `bucket|dir|file|stem|ext|LEN` where `dir` is everything between the bucket and the file (empty if none), `stem` is the file name without its **last** extension, `ext` is the last extension upper-cased (empty if none) and `LEN` is the full path length.'),
      hints: ['`rest=${p#s3://}`, `bucket=${rest%%/*}`, `file=${rest##*/}`, `stem=${file%.*}`, `ext=${file##*.}`, `${ext^^}`.'],
      solution: code`while IFS= read -r p; do
  rest=\${p#s3://}
  bucket=\${rest%%/*}
  key=\${rest#*/}
  file=\${key##*/}
  if [ "$key" = "$file" ]; then dir=""; else dir=\${key%/*}; fi
  if [ "\${file%.*}" = "$file" ]; then stem=$file; ext=""; else stem=\${file%.*}; ext=\${file##*.}; fi
  echo "$bucket|$dir|$file|$stem|\${ext^^}|\${#p}"
done < paths.txt
`,
      explanation: md('`#`/`##` strip shortest/longest prefixes, `%`/`%%` suffixes — no `basename`, `dirname`, `cut` or subshells per line, which matters in loops over thousands of paths.'),
      tests: [
        ex('Example', { 'paths.txt': lines('s3://lake/raw/2024/events.json.gz', 's3://lake/readme.md') }),
        hid('No extension', { 'paths.txt': lines('s3://b/x/Makefile') }),
        hid('Dots in directories', { 'paths.txt': lines('s3://b/v1.2/data.v3.csv') }),
      ],
    }),

    shell({
      id: 'sh-functions-validate',
      title: 'Validate Records with Functions and Return Codes',
      difficulty: 'Medium',
      topics: ['Functions & Scripts', 'Conditionals & Exit Codes', 'Data Validation', 'Regular Expressions'],
      patterns: ['Functions returning status + [[ =~ ]]'],
      domains: ['Data quality'],
      summary: 'Check each row’s email, age and country with small functions; report and set an exit status.',
      description: md(
        '`people.csv` (no header) has `name,email,age,country`. Write functions `valid_email`, `valid_age` (integer 0–130) and `valid_country` (two upper-case letters) that **return** 0/1. For each row print `ok <name>` or `bad <name>: <reasons>` (comma-separated, in the order email, age, country). Finally print `valid=<n> invalid=<m>` and exit with status 1 if any row was invalid (print `exit=<status>` from a subshell to show it).',
      ),
      hints: ['`[[ $email =~ ^[^@[:space:]]+@[^@[:space:]]+\\.[A-Za-z]+$ ]]`', 'Run the checker inside `( … )` and print `$?` afterwards.'],
      solution: code`valid_email()   { [[ $1 =~ ^[^@[:space:]]+@[^@[:space:]]+\.[A-Za-z]+$ ]]; }
valid_age()     { [[ $1 =~ ^[0-9]+$ ]] && [ "$1" -le 130 ]; }
valid_country() { [[ $1 =~ ^[A-Z][A-Z]$ ]]; }
check() {
  local ok=0 bad=0 name email age country why
  while IFS=, read -r name email age country; do
    why=""
    valid_email "$email" || why="email"
    valid_age "$age" || why="\${why:+$why,}age"
    valid_country "$country" || why="\${why:+$why,}country"
    if [ -z "$why" ]; then echo "ok $name"; ok=$((ok + 1)); else echo "bad $name: $why"; bad=$((bad + 1)); fi
  done < people.csv
  echo "valid=$ok invalid=$bad"
  [ "$bad" -eq 0 ]
}
( check ); echo "exit=$?"
`,
      explanation: md('Functions communicate success through their exit status, which composes with `||`/`&&` and `if`. `${why:+$why,}` adds a comma only when something is already there — a neat way to build lists. Ending a function with a test makes that test its return value.'),
      tests: [
        ex('Example', { 'people.csv': lines('ann,ann@x.io,34,IN', 'bob,bob@x,200,usa', 'cy,cy@y.org,0,DE') }),
        hid('All valid', { 'people.csv': lines('z,z@z.zz,130,ZZ') }),
        hid('Everything wrong', { 'people.csv': lines('q,not-an-email,-1,u1') }),
      ],
    }),

    shell({
      id: 'sh-retry-loop',
      title: 'Retry with Exponential Backoff (Simulated)',
      difficulty: 'Medium',
      topics: ['Functions & Scripts', 'Variables & Loops', 'Conditionals & Exit Codes'],
      patterns: ['until loop + backoff arithmetic'],
      domains: ['Platform / Ops'],
      summary: 'Attempt a job until it succeeds or 5 attempts are used, doubling the wait each time.',
      description: md(
        '`outcomes.txt` lists the result of each successive attempt (`fail` or `ok`); if it runs out, further attempts fail. Simulate a retry loop: attempt 1 waits 0 s before trying; after each failure the next wait is `1, 2, 4, 8` seconds. Print `attempt <n> wait=<s> -> <result>` per attempt, stop at the first `ok` or after 5 attempts, then print `status=success total_wait=<s>` or `status=gave_up total_wait=<s>`.',
      ),
      hints: ['Read outcomes into an array with `mapfile -t`.', 'Track `wait` and double it after each failure; don’t actually sleep.'],
      solution: code`mapfile -t out < outcomes.txt
wait=0; total=0; status=gave_up
for n in 1 2 3 4 5; do
  total=$((total + wait))
  i=$((n - 1))
  res=\${out[$i]:-fail}
  echo "attempt $n wait=$wait -> $res"
  if [ "$res" = ok ]; then status=success; break; fi
  if [ "$wait" -eq 0 ]; then wait=1; else wait=$((wait * 2)); fi
done
echo "status=$status total_wait=$total"
`,
      explanation: md('Backoff spreads retries out so a struggling dependency can recover; capping attempts prevents infinite loops. Real scripts add jitter and `sleep "$wait"`.'),
      tests: [
        ex('Example', { 'outcomes.txt': lines('fail', 'fail', 'ok') }),
        hid('Never succeeds', { 'outcomes.txt': lines('fail') }),
        hid('First try', { 'outcomes.txt': lines('ok', 'fail') }),
      ],
    }),

    shell({
      id: 'sh-epoch-durations',
      title: 'Job Durations from Start/End Timestamps',
      difficulty: 'Medium',
      topics: ['Date & Time', 'Variables & Loops', 'Report Formatting (printf / column)'],
      patterns: ['date +%s arithmetic + HH:MM:SS formatting'],
      domains: ['Data pipelines'],
      summary: 'Compute each job’s runtime in HH:MM:SS (UTC timestamps), flagging those over an hour.',
      description: md('`jobs.txt` has `job start end` with timestamps `YYYY-MM-DDTHH:MM:SS` (UTC, end may be on a later day). Print `job HH:MM:SS` (hours may exceed 24) and append ` SLOW` when the duration is over 3600 seconds.'),
      hints: ['`date -u -d "${s/T/ }" +%s` converts to epoch seconds.', '`printf "%02d:%02d:%02d"` with `/3600`, `%3600/60`, `%60`.'],
      solution: code`while read -r job s e; do
  a=$(date -u -d "\${s/T/ }" +%s); b=$(date -u -d "\${e/T/ }" +%s)
  d=$((b - a))
  line=$(printf '%s %02d:%02d:%02d' "$job" $((d / 3600)) $((d % 3600 / 60)) $((d % 60)))
  [ "$d" -gt 3600 ] && line="$line SLOW"
  echo "$line"
done < jobs.txt
`,
      explanation: md('Converting to epoch seconds makes date arithmetic plain integer maths and handles day/month boundaries for free. Always pin UTC (`-u`) so daylight-saving changes can’t shift results.'),
      tests: [
        ex('Example', { 'jobs.txt': lines('ingest 2024-03-01T10:00:00 2024-03-01T10:45:30', 'rebuild 2024-03-01T23:30:00 2024-03-02T01:00:05') }),
        hid('Exactly an hour', { 'jobs.txt': lines('j 2024-01-01T00:00:00 2024-01-01T01:00:00') }),
        hid('More than a day', { 'jobs.txt': lines('long 2024-02-28T12:00:00 2024-03-01T12:00:01') }),
      ],
    }),

    shell({
      id: 'sh-jq-filter-select',
      title: 'Filter JSON Lines with jq',
      difficulty: 'Easy',
      topics: ['JSON (jq)', 'Pipes & Redirection'],
      patterns: ['jq select + string interpolation'],
      domains: ['APIs / Integration'],
      summary: 'From newline-delimited JSON, print failed payments over 100 as "id amount".',
      description: md('`payments.jsonl` has one JSON object per line with `id`, `status` and `amount`. Print `<id> <amount>` for objects with `status == "failed"` and `amount > 100`, in input order.'),
      hints: ['`jq -r \'select(.status == "failed" and .amount > 100) | "\\(.id) \\(.amount)"\'`'],
      solution: code`jq -r 'select(.status == "failed" and .amount > 100) | "\(.id) \(.amount)"' payments.jsonl
`,
      explanation: md('jq processes a stream of JSON values, so JSON Lines needs no wrapping. `select` filters, `-r` prints raw strings instead of quoted JSON.'),
      tests: [
        ex('Example', { 'payments.jsonl': lines('{"id":"p1","status":"failed","amount":250}', '{"id":"p2","status":"ok","amount":500}', '{"id":"p3","status":"failed","amount":50}') }),
        hid('Boundary amount', { 'payments.jsonl': lines('{"id":"a","status":"failed","amount":100}', '{"id":"b","status":"failed","amount":100.5}') }),
        hid('Missing fields', { 'payments.jsonl': lines('{"id":"x"}', '{"id":"y","status":"failed","amount":101}') }),
      ],
    }),

    shell({
      id: 'sh-jq-group-totals',
      title: 'Group and Sum JSON with jq',
      difficulty: 'Medium',
      topics: ['JSON (jq)', 'Sorting & Counting'],
      patterns: ['jq -s group_by + map/add'],
      domains: ['E-commerce / Sales'],
      summary: 'Slurp JSON lines and total revenue per country, sorted by revenue desc.',
      description: md('`orders.jsonl` has objects with `country` and `amount`. Print `<country> <total>` per country, sorted by total descending, then country ascending.'),
      hints: ['`jq -s` slurps the lines into one array; `group_by(.country)`, then `{c: .[0].country, t: (map(.amount) | add)}`; sort on an array key: `sort_by([-.t, .c])`.'],
      solution: code`jq -r -s 'group_by(.country) | map({c: .[0].country, t: (map(.amount) | add)})
  | sort_by([-.t, .c]) | .[] | "\(.c) \(.t)"' orders.jsonl
`,
      explanation: md('`-s` turns the stream into an array so aggregation functions work. `sort_by([-.t, .c])` sorts by several keys via an array key (negating a number gives descending order); some jq builds ignore extra *arguments* to `sort_by`, so the array form is the portable one.'),
      tests: [
        ex('Example', { 'orders.jsonl': lines('{"country":"IN","amount":10}', '{"country":"US","amount":25}', '{"country":"IN","amount":20}', '{"country":"DE","amount":25}') }),
        hid('Single country', { 'orders.jsonl': lines('{"country":"X","amount":1}', '{"country":"X","amount":2}') }),
        hid('Decimals', { 'orders.jsonl': lines('{"country":"A","amount":0.5}', '{"country":"B","amount":0.25}') }),
      ],
    }),

    shell({
      id: 'sh-jq-to-csv',
      title: 'Flatten Nested JSON to CSV with jq',
      difficulty: 'Hard',
      topics: ['JSON (jq)', 'CSV Processing'],
      patterns: ['Explode arrays + @csv'],
      domains: ['APIs / Integration'],
      summary: 'One CSV row per order line item, with order fields repeated and defaults for missing values.',
      description: md('`orders.json` is an array of orders `{id, customer: {name}, items: [{sku, qty}]}`. Print a header `order_id,customer,sku,qty`, then one CSV row per item (`@csv` quoting). A missing customer name becomes `unknown`; an order with no items produces no rows.'),
      hints: ['`.[] | .id as $id | (.customer.name // "unknown") as $c | .items[] | [$id, $c, .sku, .qty] | @csv`'],
      solution: code`echo 'order_id,customer,sku,qty'
jq -r '.[] | .id as $id | (.customer.name // "unknown") as $c | (.items // [])[] | [$id, $c, .sku, .qty] | @csv' orders.json
`,
      explanation: md('Binding parent fields with `as $var` before iterating children is how jq "joins" an order to its lines. `//` supplies defaults for null/missing values, and `@csv` handles quoting.'),
      tests: [
        ex('Example', { 'orders.json': '[{"id":1,"customer":{"name":"Ann"},"items":[{"sku":"A","qty":2},{"sku":"B","qty":1}]},{"id":2,"customer":{},"items":[{"sku":"C","qty":5}]}]\n' }),
        hid('No items', { 'orders.json': '[{"id":3,"customer":{"name":"Z"},"items":[]},{"id":4,"customer":{"name":"Q, Jr"},"items":[{"sku":"D","qty":1}]}]\n' }),
        hid('Missing items key', { 'orders.json': '[{"id":5,"customer":{"name":"M"}}]\n' }),
      ],
    }),

    shell({
      id: 'sh-heredoc-template',
      title: 'Generate Config Files from a Template',
      difficulty: 'Easy',
      topics: ['Functions & Scripts', 'Variables & Loops', 'Pipes & Redirection'],
      patterns: ['Here-documents with variable substitution'],
      domains: ['Platform / Ops'],
      summary: 'Render one config per environment from a key=value list using a here-doc.',
      description: md('`envs.txt` has lines `name host port`. For each, write `conf/<name>.ini` containing exactly:\n\n```\n[db]\nhost=<host>\nport=<port>\nurl=postgres://<host>:<port>/app\n```\n\nThen print each generated file name followed by its contents, files in name order.'),
      hints: ['`cat > "conf/$name.ini" <<EOF … EOF` expands variables inside the here-doc.'],
      solution: code`mkdir -p conf
while read -r name host port; do
  [ -n "$name" ] || continue
  cat > "conf/$name.ini" <<EOF
[db]
host=$host
port=$port
url=postgres://$host:$port/app
EOF
done < envs.txt
for f in $(ls conf | sort); do echo "== $f"; cat "conf/$f"; done
`,
      explanation: md('An unquoted here-doc delimiter expands variables, which makes simple templating trivial; quote the delimiter (`<<\'EOF\'`) when the body must stay literal.'),
      tests: [
        ex('Example', { 'envs.txt': lines('prod db1 5432', 'dev localhost 6543') }),
        hid('Single env', { 'envs.txt': lines('qa q.internal 1') }),
        hid('Blank lines skipped', { 'envs.txt': lines('', 'a h 2', '') }),
      ],
    }),

    shell({
      id: 'sh-getopts-cli',
      title: 'A Small CLI with Flags (Parsed by Hand)',
      difficulty: 'Hard',
      topics: ['Functions & Scripts', 'Conditionals & Exit Codes', 'Parameter Expansion & Arrays'],
      patterns: ['while/case argument parsing'],
      domains: ['Developer tools'],
      summary: 'Parse --limit N, --sort asc|desc and -v from args.txt and apply them to numbers.txt.',
      description: md(
        '`args.txt` holds command-line arguments, one per line (as a script would receive them). Supported: `--limit N` (default 3), `--sort asc|desc` (default asc), `-v` (verbose: print `limit=<n> sort=<dir>` first). Unknown options print `error: unknown option <opt>` and nothing else; a non-numeric limit prints `error: bad limit <value>`.',
        '',
        'Otherwise print the first `limit` numbers of `numbers.txt` after sorting numerically in the requested direction.',
      ),
      hints: ['Load args with `mapfile -t args < args.txt; set -- "${args[@]}"`, then `while [ $# -gt 0 ]; do case "$1" in …; esac; shift; done`.'],
      solution: code`mapfile -t argv < args.txt
set -- "\${argv[@]}"
limit=3; dir=asc; verbose=0
run() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --limit) limit=$2; shift ;;
      --sort) dir=$2; shift ;;
      -v) verbose=1 ;;
      *) echo "error: unknown option $1"; return 2 ;;
    esac
    shift
  done
  [[ $limit =~ ^[0-9]+$ ]] || { echo "error: bad limit $limit"; return 2; }
  [ "$verbose" -eq 1 ] && echo "limit=$limit sort=$dir"
  if [ "$dir" = desc ]; then sort -nr numbers.txt; else sort -n numbers.txt; fi | head -n "$limit"
}
run "$@"
`,
      explanation: md('The `while/case/shift` loop is the portable way to parse long options (`getopts` only handles single-letter flags). Options that take a value shift twice. Returning early with an error code keeps invalid input from producing partial output.'),
      tests: [
        ex('Example', { 'args.txt': lines('--sort', 'desc', '-v'), 'numbers.txt': lines('5', '12', '1', '30', '7') }),
        hid('Defaults', { 'args.txt': '', 'numbers.txt': lines('9', '2', '4', '1') }),
        hid('Unknown option', { 'args.txt': lines('--fast'), 'numbers.txt': lines('1') }),
        hid('Bad limit', { 'args.txt': lines('--limit', 'ten'), 'numbers.txt': lines('1') }),
      ],
    }),
  ],
};
