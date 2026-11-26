// Shell pack 02 — sorting, counting and stream editing: multi-key and
// version sorts, uniq -c / -d, dedupe keeping the latest, sed substitutions
// with groups, in-place style rewrites, tr for cleanup and case, line
// numbering, transposing, and Windows line endings.
import { shell, md, code, ex, hid, lines } from './define.js';
import { src, tag } from './sources.js';

export default {
  problems: [
    shell({
      id: 'sh-multi-key-sort',
      title: 'Sort by Department, Then Salary Descending',
      difficulty: 'Easy',
      topics: ['Sorting & Counting', 'CSV Processing'],
      patterns: ['sort -t -k with per-key flags'],
      domains: ['HR / People'],
      summary: 'Two-key sort of a CSV without its header, header kept on top.',
      description: md('`staff.csv` has a header `name,dept,salary`. Print the header, then the rows sorted by `dept` ascending, then `salary` numerically descending, then `name` ascending.'),
      hints: ['`head -n 1` for the header, `tail -n +2 | sort -t, -k2,2 -k3,3nr -k1,1` for the body.'],
      solution: code`head -n 1 staff.csv
tail -n +2 staff.csv | sort -t, -k2,2 -k3,3nr -k1,1
`,
      explanation: md('`-k2,2` limits a key to one field — `-k2` alone would mean "from field 2 to the end of the line". Per-key flags (`n`, `r`) apply only to that key.'),
      tests: [
        ex('Example', { 'staff.csv': lines('name,dept,salary', 'ann,eng,120', 'bob,ops,90', 'cy,eng,150', 'dee,eng,120') }),
        hid('Numeric, not lexical', { 'staff.csv': lines('name,dept,salary', 'a,x,9', 'b,x,10', 'c,x,100') }),
        hid('Header only', { 'staff.csv': lines('name,dept,salary') }),
      ],
    }),

    shell({
      id: 'sh-version-sort',
      title: 'Find the Latest Release Tag',
      difficulty: 'Easy',
      topics: ['Sorting & Counting'],
      patterns: ['Version sort'],
      domains: ['Developer tools'],
      summary: 'v1.10.0 is newer than v1.9.3 — print all tags in version order and the latest one.',
      description: md('Print the tags in `tags.txt` in ascending **version** order, then a line `latest=<tag>`.'),
      hints: ['`sort -V` understands numeric segments; plain `sort` puts `v1.10` before `v1.9`.'],
      solution: code`sort -V tags.txt
echo "latest=$(sort -V tags.txt | tail -n 1)"
`,
      explanation: md('Lexical order compares character by character (`1` < `9`), so `1.10` sorts first. `sort -V` compares digit runs numerically.'),
      tests: [
        ex('Example', { 'tags.txt': lines('v1.9.3', 'v1.10.0', 'v1.2.11', 'v0.9') }),
        hid('Double digits everywhere', { 'tags.txt': lines('v10.0.0', 'v9.99.99', 'v10.0.10', 'v10.0.2') }),
        hid('Single tag', { 'tags.txt': lines('v3') }),
      ],
    }),

    shell({
      id: 'sh-duplicates-report',
      title: 'Which Order Ids Appear More Than Once?',
      difficulty: 'Easy',
      topics: ['Sorting & Counting', 'Data Validation'],
      patterns: ['sort | uniq -d / -c'],
      domains: ['Data quality'],
      summary: 'Report duplicated ids with how often they occur.',
      description: md('`orders.txt` has one order id per line. Print each id that occurs more than once as `<id> x<count>`, sorted by count descending then id ascending. Print `no duplicates` if there are none.'),
      hints: ['`sort | uniq -c`, keep counts > 1 with awk; remember the empty case.'],
      solution: code`out=$(sort orders.txt | uniq -c | awk '$1 > 1 { print $2, "x" $1 }' | sort -t x -k2,2nr -k1,1)
if [ -n "$out" ]; then echo "$out"; else echo "no duplicates"; fi
`,
      explanation: md('`uniq` only sees *adjacent* lines, so sorting first is mandatory. Capturing output in a variable lets the script handle the "nothing found" case explicitly.'),
      tests: [
        ex('Example', { 'orders.txt': lines('A1', 'B2', 'A1', 'C3', 'B2', 'A1') }),
        hid('None', { 'orders.txt': lines('x', 'y') }),
        hid('Tie on count', { 'orders.txt': lines('z9', 'a1', 'z9', 'a1') }),
      ],
    }),

    shell({
      id: 'sh-latest-per-key',
      title: 'Keep the Latest Row per Key',
      difficulty: 'Hard',
      topics: ['Sorting & Counting', 'CSV Processing', 'awk Programming'],
      patterns: ['Sort descending, first per key'],
      domains: ['Data warehousing'],
      summary: 'From an append-only change log, keep each customer’s most recent row.',
      description: md('`changes.csv` (no header) has `customer_id,updated_at,email`. Timestamps are ISO-8601 so they sort as strings. Keep the row with the latest `updated_at` per customer (ties: the row appearing **later** in the file). Print the kept rows sorted by `customer_id` numerically.'),
      hints: ['Number lines first (`awk \'{print NR "," $0}\'`) so ties can be broken by position.', 'Sort by id, then time desc, then line desc; keep the first per id.'],
      solution: code`awk -F, '{ print NR "," $0 }' changes.csv \
  | sort -t, -k2,2n -k3,3r -k1,1nr \
  | awk -F, '!seen[$2]++' \
  | cut -d, -f2-
`,
      explanation: md('"Latest per key" in shell = sort so the winner comes first in each group, then keep the first row per key. Prefixing the line number gives a deterministic tie-break that a plain sort can’t.'),
      tests: [
        ex('Example', { 'changes.csv': lines('2,2024-01-01T00:00:00,a@x', '1,2024-02-01T00:00:00,b@x', '2,2024-03-01T00:00:00,c@x', '1,2024-01-15T00:00:00,d@x') }),
        hid('Tie keeps the later line', { 'changes.csv': lines('5,2024-05-05T05:05:05,first', '5,2024-05-05T05:05:05,second') }),
        hid('Numeric id order', { 'changes.csv': lines('10,2024-01-01T00:00:00,t', '9,2024-01-01T00:00:00,n') }),
      ],
    }),

    shell({
      id: 'sh-sed-date-reformat',
      title: 'Reformat Dates with sed Capture Groups',
      difficulty: 'Medium',
      topics: ['Stream Editing (sed / tr)', 'Regular Expressions', 'Date & Time'],
      patterns: ['sed -E with backreferences'],
      domains: ['Data ingestion'],
      summary: 'Rewrite every DD/MM/YYYY date to YYYY-MM-DD, leaving other text alone.',
      description: md('Rewrite every date written `DD/MM/YYYY` (two digits, two digits, four digits) in `report.txt` to `YYYY-MM-DD`. Everything else, including dates in other formats, is unchanged.'),
      hints: ['`sed -E \'s#([0-9]{2})/([0-9]{2})/([0-9]{4})#\\3-\\2-\\1#g\'` — use `#` as the delimiter to avoid escaping slashes.'],
      solution: code`sed -E 's#\b([0-9]{2})/([0-9]{2})/([0-9]{4})\b#\3-\2-\1#g' report.txt
`,
      explanation: md('Capture groups reorder parts of a match. Picking a different delimiter (`#`) keeps slashes readable, and `\\b` stops `123/45/67890` from being half-rewritten.'),
      tests: [
        ex('Example', { 'report.txt': lines('paid 05/03/2024 and 31/12/2023', 'iso 2024-01-01 stays') }),
        hid('Not quite dates', { 'report.txt': lines('1/2/2024 and 123/45/67890', 'ok 01/02/2025') }),
        hid('Nothing to change', { 'report.txt': lines('no dates') }),
      ],
    }),

    shell({
      id: 'sh-crlf-cleanup',
      title: 'Fix Windows Line Endings and Stray Whitespace',
      difficulty: 'Easy',
      topics: ['Stream Editing (sed / tr)', 'Data Validation'],
      patterns: ['tr -d \\r + sed trim'],
      domains: ['Data ingestion'],
      summary: 'Strip \\r, trim each line, squeeze inner spaces and drop blank lines.',
      description: md('`upload.txt` came from Windows. Remove carriage returns, trim leading/trailing spaces and tabs from each line, squeeze runs of spaces inside a line to one, and drop lines that become empty. Then print `lines=<n>`.'),
      hints: ['`tr -d \'\\r\'`, then `sed -E \'s/^[ \\t]+//; s/[ \\t]+$//; s/ +/ /g; /^$/d\'`.'],
      solution: code`clean=$(tr -d '\r' < upload.txt | sed -E 's/^[ \t]+//; s/[ \t]+$//; s/ +/ /g; /^$/d')
[ -n "$clean" ] && echo "$clean"
echo "lines=$(printf '%s' "$clean" | grep -c '')"
`,
      explanation: md('CRLF files make `$` anchors and equality checks silently fail (the `\\r` is invisible). Stripping it first is step zero of any Windows-sourced pipeline.'),
      tests: [
        ex('Example', { 'upload.txt': 'id, name \r\n  1,   Ann  \r\n\r\n2,Bob\r\n' }),
        hid('Tabs and blanks only', { 'upload.txt': '\t \r\n x \t\r\n' }),
        hid('Already clean', { 'upload.txt': lines('a b', 'c') }),
      ],
    }),

    shell({
      id: 'sh-case-and-squeeze',
      title: 'Normalise Product Codes with tr',
      difficulty: 'Easy',
      topics: ['Stream Editing (sed / tr)'],
      patterns: ['tr classes, -d, -s'],
      domains: ['E-commerce / Sales'],
      summary: 'Upper-case codes, delete everything but letters, digits and dashes, squeeze repeated dashes.',
      description: md('For each line of `codes.txt`, convert to upper case, delete every character that is not a letter, digit or `-`, and squeeze runs of `-` into one. Print the results.'),
      hints: ['Chain `tr \'a-z\' \'A-Z\' | tr -cd \'A-Z0-9\\n-\' | tr -s \'-\'` — keep `\\n` in the allowed set or lines merge.'],
      solution: code`tr 'a-z' 'A-Z' < codes.txt | tr -cd 'A-Z0-9\n-' | tr -s '-'
`,
      explanation: md('`tr -c -d SET` deletes the complement of SET; forgetting `\\n` in SET collapses the whole file into one line — the classic tr bug.'),
      tests: [
        ex('Example', { 'codes.txt': lines('ab--12 x', 'sku_99!!', 'q---w') }),
        hid('Only junk', { 'codes.txt': lines('@@@', 'ok') }),
        hid('Already normal', { 'codes.txt': lines('A-1') }),
      ],
    }),

    shell({
      id: 'sh-number-nonblank',
      title: 'Number Only the Non-Blank Lines',
      difficulty: 'Easy',
      topics: ['awk Programming', 'Report Formatting (printf / column)'],
      patterns: ['Counter in awk + printf padding'],
      domains: ['Documents'],
      summary: 'Prefix non-blank lines with a right-aligned counter; blank lines stay blank.',
      description: md('Print `notes.txt` with each non-blank line prefixed by its number among non-blank lines, right-aligned in width 3, then `: `. Blank lines (empty or only spaces) are printed as empty lines and not counted.'),
      hints: ['`awk \'NF { printf "%3d: %s\\n", ++n, $0; next } { print "" }\'`'],
      solution: code`awk 'NF { printf "%3d: %s\n", ++n, $0; next } { print "" }' notes.txt
`,
      explanation: md('`NF` is 0 for lines with only whitespace, which makes it a better "blank" test than `$0 == ""`. `printf` gives exact alignment, unlike `cat -n` / `nl` whose spacing varies between implementations.'),
      tests: [
        ex('Example', { 'notes.txt': lines('alpha', '', 'beta', '   ', 'gamma') }),
        hid('More than nine lines', { 'notes.txt': lines(...Array.from({ length: 11 }, (_, i) => `row${i + 1}`)) }),
        hid('Only blanks', { 'notes.txt': lines('', ' ') }),
      ],
    }),

    shell({
      id: 'sh-transpose-matrix',
      title: 'Transpose a Whitespace Table',
      difficulty: 'Medium',
      topics: ['awk Programming', 'Field Extraction (cut / awk)'],
      patterns: ['2-D array in awk'],
      domains: ['Reporting'],
      summary: 'Rows become columns; every row has the same number of fields.',
      description: md('`grid.txt` has rows of space-separated values, all with the same field count. Print its transpose: line i holds field i of every row, separated by single spaces.'),
      hints: ['Store `cell[NR, i] = $i`, then loop columns outer, rows inner in END.'],
      solution: code`awk '{ for (i = 1; i <= NF; i++) cell[NR, i] = $i; if (NF > cols) cols = NF }
END { for (i = 1; i <= cols; i++) { s = cell[1, i]; for (r = 2; r <= NR; r++) s = s " " cell[r, i]; print s } }' grid.txt
`,
      explanation: md('awk arrays accept comma subscripts (joined with `SUBSEP`), which is enough for small matrices. Building each output line as a string avoids trailing separators.'),
      tests: [
        ex('Example', { 'grid.txt': lines('name age', 'ann 30', 'bob 25') }),
        hid('Single row', { 'grid.txt': lines('a b c') }),
        hid('Single column', { 'grid.txt': lines('x', 'y', 'z') }),
      ],
    }),

    shell({
      id: 'sh-rename-preview',
      title: 'Preview a Bulk Rename (.JPG → .jpeg)',
      difficulty: 'Easy',
      topics: ['File Operations', 'Parameter Expansion & Arrays', 'Variables & Loops'],
      patterns: ['Glob loop + suffix expansion'],
      domains: ['File management'],
      ...tag(src('amazon-ae-326', 'rename all .JPG files to .JPEG files in the current directory')),
      summary: 'Rename every *.JPG in the current directory to .jpeg and print what moved.',
      description: md('Rename every file in the current directory ending in `.JPG` to the same name ending in `.jpeg` (`a.JPG` → `a.jpeg`), printing `old -> new` for each in name order. Then print the sorted directory listing (`ls`). Files ending in `.jpg` or `.JPEG` are untouched.'),
      hints: ['`for f in *.JPG; do mv "$f" "${f%.JPG}.jpeg"; done` — `${var%suffix}` strips a suffix.', 'Guard the no-match case: without `nullglob` the loop sees the literal `*.JPG`.'],
      solution: code`for f in *.JPG; do
  [ -e "$f" ] || continue
  new="\${f%.JPG}.jpeg"
  mv "$f" "$new"
  echo "$f -> $new"
done
ls | sort
`,
      explanation: md('Parameter expansion (`${f%.JPG}`) is safer than `sed` on file names, and quoting `"$f"` keeps names with spaces intact. The `[ -e "$f" ]` guard handles directories with no matches.'),
      tests: [
        ex('Example', { 'b.JPG': 'x', 'a.JPG': 'x', 'c.jpg': 'x', 'notes.txt': 'x' }),
        hid('Names with spaces', { 'my photo.JPG': 'x', 'x.JPEG': 'x' }),
        hid('Nothing to rename', { 'readme.md': 'x' }),
      ],
    }),

    shell({
      id: 'sh-masking-sed',
      title: 'Mask Emails and Card Numbers in a Log',
      difficulty: 'Medium',
      topics: ['Stream Editing (sed / tr)', 'Regular Expressions', 'Data Validation'],
      patterns: ['Multiple sed -E substitutions'],
      domains: ['Security'],
      summary: 'Keep the first character of an email’s user part and the last 4 digits of 16-digit cards.',
      description: md('In `support.log`, mask every email `user@domain` as `u***@domain` (first character of the user part kept) and every 16-digit card number (optionally grouped `dddd dddd dddd dddd` or with dashes) as `**** **** **** 1234` (last 4 digits kept).'),
      hints: ['Email: `s/\\b([A-Za-z0-9])[A-Za-z0-9._%+-]*@/\\1***@/g`.', 'Card: `([0-9]{4}[ -]?){3}([0-9]{4})` → `**** **** **** \\2`.'],
      solution: code`sed -E -e 's/\b([A-Za-z0-9])[A-Za-z0-9._%+-]*@/\1***@/g' \
       -e 's/\b([0-9]{4}[ -]?){3}([0-9]{4})\b/**** **** **** \2/g' support.log
`,
      explanation: md('Masking at the edge keeps raw PII out of every downstream copy. With a repeated group, `\\2` refers to the last 4-digit block only.'),
      tests: [
        ex('Example', { 'support.log': lines('user ann.smith@corp.io paid with 4111 1111 1111 1234', 'refund to 5500-0000-0000-0004 for b@x.org') }),
        hid('Plain 16 digits', { 'support.log': lines('card=4000000000000002 ok') }),
        hid('Shorter numbers untouched', { 'support.log': lines('order 12345678 and phone 555-1234') }),
      ],
    }),

    shell({
      id: 'sh-dedupe-keep-order',
      title: 'Remove Duplicate Lines but Keep the Original Order',
      difficulty: 'Easy',
      topics: ['awk Programming', 'Sorting & Counting'],
      patterns: ['!seen[$0]++'],
      domains: ['Data quality'],
      summary: 'Case-insensitive, whitespace-trimmed dedupe that keeps the first spelling.',
      description: md('Print each line of `emails.txt` the first time its **normalised** form (trimmed, lower-cased) appears, keeping the original spelling of that first occurrence. Order is preserved; blank lines are dropped.'),
      hints: ['Compute a key with `tolower`, trim with `gsub`, then `!seen[key]++`.'],
      solution: code`awk '{ k = tolower($0); gsub(/^[ \t]+|[ \t]+$/, "", k) } k != "" && !seen[k]++' emails.txt
`,
      explanation: md('`!seen[k]++` is true only the first time a key is seen — order-preserving dedupe in one pass and O(unique) memory, unlike `sort -u` which reorders.'),
      tests: [
        ex('Example', { 'emails.txt': lines('Ann@X.io', 'bob@y.io', ' ann@x.io ', '', 'BOB@Y.IO', 'cy@z.io') }),
        hid('All unique', { 'emails.txt': lines('a', 'b') }),
        hid('All the same', { 'emails.txt': lines('Q', 'q', ' Q') }),
      ],
    }),

    shell({
      id: 'sh-sed-insert-header',
      title: 'Add a Header, Drop a Footer, Number the Rows',
      difficulty: 'Easy',
      topics: ['Stream Editing (sed / tr)', 'CSV Processing'],
      patterns: ['sed addresses: 1i, $d'],
      domains: ['Data ingestion'],
      summary: 'Insert a CSV header, remove the trailer line and prefix a row number.',
      description: md('`extract.csv` has data rows followed by a trailer line `TOTAL,<n>`. Output a header `row,id,amount`, then each data row prefixed with its row number and a comma. Omit the trailer.'),
      hints: ['`sed \'$d\'` removes the last line; awk can number and add the header in BEGIN.'],
      solution: code`sed '$d' extract.csv | awk 'BEGIN { print "row,id,amount" } { print NR "," $0 }'
`,
      explanation: md('sed addresses (`1`, `$`, `/re/`) target lines precisely. Combining sed for structure and awk for computation keeps each step simple.'),
      tests: [
        ex('Example', { 'extract.csv': lines('a1,10', 'b2,20', 'TOTAL,2') }),
        hid('Only trailer', { 'extract.csv': lines('TOTAL,0') }),
        hid('Many rows', { 'extract.csv': lines('x,1', 'y,2', 'z,3', 'w,4', 'TOTAL,4') }),
      ],
    }),

    shell({
      id: 'sh-pipe-failure',
      title: 'Did the Pipeline Really Succeed? (pipefail)',
      difficulty: 'Medium',
      topics: ['Conditionals & Exit Codes', 'Pipes & Redirection'],
      patterns: ['set -o pipefail + PIPESTATUS'],
      domains: ['Platform / Ops'],
      ...tag(src('ms-1-5', 'Given two commands as command1 | command2, let command fails, what will be the result')),
      summary: 'Show the exit status of a failing pipeline with and without pipefail.',
      description: md(
        'Run `grep missing data.txt | wc -l` (grep finds nothing, so it exits 1) and print `default=<status>` using `$?`. Then enable `set -o pipefail`, run the same pipeline again and print `pipefail=<status>`. Finally print the count of lines containing `ok` as `ok=<n>`.',
      ),
      hints: ['Without pipefail, `$?` is the status of the **last** command in the pipeline.'],
      solution: code`grep missing data.txt | wc -l > /dev/null
echo "default=$?"
set -o pipefail
grep missing data.txt | wc -l > /dev/null
echo "pipefail=$?"
echo "ok=$(grep -c ok data.txt)"
`,
      explanation: md('A pipeline’s status is its last command’s, so `grep … | wc -l` "succeeds" even when grep failed. `set -o pipefail` makes the pipeline fail if any stage fails — standard in production scripts with `set -euo pipefail`.'),
      tests: [
        ex('Example', { 'data.txt': lines('ok 1', 'fine', 'ok 2') }),
        hid('Single line', { 'data.txt': lines('ok') }),
        hid('No ok lines', { 'data.txt': lines('nope', 'none') }),
      ],
    }),
  ],
};
