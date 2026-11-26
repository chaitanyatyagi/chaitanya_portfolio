// Shell pack 01 — searching and slicing text: grep flags (-c -v -o -w -i -E,
// context), line ranges, cut by delimiter and character, awk fields and
// conditions, word counts and the classic "top N words" pipeline.
import { shell, md, code, ex, hid, lines } from './define.js';
import { src, tag } from './sources.js';

const LOG = lines(
  '2024-05-01 10:00:01 INFO  orders  started batch 41',
  '2024-05-01 10:00:02 WARN  orders  slow query 2300ms',
  '2024-05-01 10:00:03 ERROR payments card declined code=51',
  '2024-05-01 10:00:04 INFO  orders  finished batch 41',
  '2024-05-01 10:00:05 ERROR orders  timeout after 30s',
  '2024-05-01 10:00:06 error payments lowercase level is not an error line',
);

export default {
  problems: [
    shell({
      id: 'sh-count-error-lines',
      title: 'How Many ERROR Lines in the Log?',
      difficulty: 'Easy',
      topics: ['Text Search (grep)', 'Log Analysis'],
      patterns: ['Anchored field match'],
      domains: ['Application logs'],
      ...tag(src('amazon-ae2', 'how will you get count of number of errors occurred from a log file'), src('amazon-devops', 'processing a log file and fetching error codes')),
      summary: 'Count lines whose level field is exactly ERROR — not "error" inside a message.',
      description: md(
        '`app.log` lines look like `<date> <time> <LEVEL> <service> <message…>`. Print the number of lines whose **level** (third field) is exactly `ERROR` (upper case). The word appearing elsewhere in a message does not count.',
      ),
      hints: ['`grep -c ERROR` counts any line containing it anywhere.', 'awk: `$3 == "ERROR"` compares the third field exactly; count in END.'],
      solution: code`awk '$3 == "ERROR" { n++ } END { print n + 0 }' app.log
`,
      explanation: md('`grep -c` matches substrings, so a message like "no ERROR found" would count. Comparing a field is exact. `n + 0` prints 0 instead of an empty line when nothing matched.'),
      tests: [
        ex('Example', { 'app.log': LOG }),
        hid('ERROR in the message only', { 'app.log': lines('2024-05-02 09:00:00 INFO api no ERROR found', '2024-05-02 09:00:01 ERROR api boom') }),
        hid('None', { 'app.log': lines('2024-05-03 00:00:00 INFO a ok') }),
      ],
    }),

    shell({
      id: 'sh-last-n-lines-range',
      title: 'Print a Line Range and the Last Lines',
      difficulty: 'Easy',
      topics: ['Text Search (grep)', 'Pipes & Redirection'],
      patterns: ['sed -n ranges / head + tail'],
      domains: ['Application logs'],
      ...tag(src('ms-1-5', 'Get line numbers 50 to 100 from a file'), src('ms-1-5', 'Get the last 10 lines of a file')),
      summary: 'Lines 3–5 of a file, a separator, then its last 2 lines.',
      description: md('Print lines **3 to 5** of `data.txt` (fewer if the file is shorter), then a line `--`, then the **last 2** lines of the file.'),
      hints: ['`sed -n \'3,5p\'` or `head -n 5 | tail -n +3`.'],
      solution: code`sed -n '3,5p' data.txt
echo --
tail -n 2 data.txt
`,
      explanation: md('`sed -n \'a,bp\'` prints an inclusive range and stops at end of file gracefully. `head -n 5 | tail -n +3` is the other classic; both stream, so they work on huge files.'),
      tests: [
        ex('Example', { 'data.txt': lines('l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7') }),
        hid('Short file', { 'data.txt': lines('only', 'two') }),
        hid('Exactly five', { 'data.txt': lines('a', 'b', 'c', 'd', 'e') }),
      ],
    }),

    shell({
      id: 'sh-word-occurrences',
      title: 'Count a Whole Word, Then Replace It',
      difficulty: 'Easy',
      topics: ['Text Search (grep)', 'Stream Editing (sed / tr)', 'Regular Expressions'],
      patterns: ['grep -o -w | wc -l', 'Word-boundary sed'],
      domains: ['Documents'],
      ...tag(src('amazon-ae-326', 'count the number of occurrences of the word \'Amazon\''), src('amazon-ae-326', 'change all occurrences of the word \'Amazon\' with \'It\''), src('oracle-29', 'Replacing a pattern with another pattern (sed)')),
      summary: 'Count occurrences of the whole word "cloud" (case-sensitive) and print the text with it replaced.',
      description: md('Print the number of occurrences of the **whole word** `cloud` in `notes.txt` (not `clouds`, not `Cloud`; several per line count separately). Then print the file with each whole-word `cloud` replaced by `sky`.'),
      hints: ['`grep -ow cloud | wc -l` counts occurrences, not lines.', 'sed word boundaries: `\\bcloud\\b`.'],
      solution: code`grep -ow 'cloud' notes.txt | wc -l | tr -d ' '
sed 's/\bcloud\b/sky/g' notes.txt
`,
      explanation: md('`grep -c` counts *lines*; `-o` prints each match on its own line so `wc -l` counts occurrences. `-w` / `\\b` stop `clouds` and `cloudy` from matching.'),
      tests: [
        ex('Example', { 'notes.txt': lines('the cloud is a cloud', 'clouds and cloudy days', 'Cloud with a capital') }),
        hid('Punctuation boundaries', { 'notes.txt': lines('cloud, cloud. (cloud)', 'xcloud cloudx') }),
        hid('No match', { 'notes.txt': lines('sun only') }),
      ],
    }),

    shell({
      id: 'sh-top-words',
      title: 'Most Frequent Words (Top 3, Ties Alphabetical)',
      difficulty: 'Medium',
      topics: ['Sorting & Counting', 'Stream Editing (sed / tr)', 'Pipes & Redirection'],
      patterns: ['tr → sort → uniq -c → sort -nr'],
      domains: ['Documents'],
      ...tag(src('gs-3', 'Use Linux commands to find 10 most frequently occurring word in a file')),
      summary: 'Case-insensitive word frequency, top 3, ties alphabetical.',
      description: md('Words are runs of letters `a–z` (case-insensitive; everything else separates words). Print the **3** most frequent as `<count> <word>` (lower case), ordered by count descending, then word ascending.'),
      hints: ['`tr -cs \'A-Za-z\' \'\\n\'` puts one word per line; `tr A-Z a-z` lowercases.', 'Reformat `uniq -c` output with awk so the padding doesn’t matter.'],
      solution: code`tr -cs 'A-Za-z' '\n' < text.txt | tr 'A-Z' 'a-z' | grep -v '^$' \
  | sort | uniq -c | awk '{ print $1, $2 }' | sort -k1,1nr -k2,2 | head -n 3
`,
      explanation: md('`tr -c -s` complements the letter set and squeezes everything else into single newlines. The awk step normalises `uniq -c` padding (it differs between implementations) before the two-key sort.'),
      tests: [
        ex('Example', { 'text.txt': lines('The cat and the hat.', 'A cat, a bat; THE end!') }),
        hid('Ties alphabetical', { 'text.txt': lines('b a c b a c d') }),
        hid('Fewer than three words', { 'text.txt': lines('Hello hello') }),
      ],
    }),

    shell({
      id: 'sh-cut-columns',
      title: 'Pick Columns with cut (and Why awk Is Safer)',
      difficulty: 'Easy',
      topics: ['Field Extraction (cut / awk)', 'CSV Processing'],
      patterns: ['cut -d -f'],
      domains: ['Data ingestion'],
      ...tag(src('amazon-ae-237', 'Writing examples on the cut command')),
      summary: 'Print the 1st and 3rd fields of a pipe-delimited file, then characters 1–4 of each line.',
      description: md('`users.psv` is pipe-delimited (`id|name|country|plan`). Print fields 1 and 3 joined by `|` for every line, then a line `--`, then the first 4 characters of every line.'),
      hints: ['`cut -d\'|\' -f1,3` keeps the delimiter between selected fields.', '`cut -c1-4` slices characters.'],
      solution: code`cut -d'|' -f1,3 users.psv
echo --
cut -c1-4 users.psv
`,
      explanation: md('`cut` is ideal for single-character delimiters. It treats every delimiter literally (two spaces = an empty field), which is why awk is preferred for whitespace-aligned text.'),
      tests: [
        ex('Example', { 'users.psv': lines('1|Ann|IN|pro', '22|Bob|US|free', '333|Cy||pro') }),
        hid('Missing trailing fields', { 'users.psv': lines('7|Zed') }),
        hid('Long ids', { 'users.psv': lines('123456|X|DE|team') }),
      ],
    }),

    shell({
      id: 'sh-awk-company-cost',
      title: 'Total Cost for One Company with awk',
      difficulty: 'Easy',
      topics: ['Field Extraction (cut / awk)', 'awk Programming'],
      patterns: ['awk filter + sum'],
      domains: ['Finance'],
      ...tag(src('amazon-ae-326', 'find the total cost incurred by Company1'), src('amazon-ae-237', 'Writing examples on the awk command')),
      summary: 'Sum the cost column for rows of a given company, printed with two decimals.',
      description: md('`costs.csv` has a header `company,item,qty,unit_cost`. Print the total `qty × unit_cost` for company `Acme`, with exactly two decimals.'),
      hints: ['Skip the header with `NR > 1`; compare `$1 == "Acme"`; `printf "%.2f\\n"` in END.'],
      solution: code`awk -F, 'NR > 1 && $1 == "Acme" { t += $3 * $4 } END { printf "%.2f\n", t }' costs.csv
`,
      explanation: md('One awk pass filters, multiplies and sums. Printing with `%.2f` in END guarantees `0.00` even when nothing matches.'),
      tests: [
        ex('Example', { 'costs.csv': lines('company,item,qty,unit_cost', 'Acme,bolt,10,0.25', 'Globex,nut,5,1.00', 'Acme,gear,2,12.5') }),
        hid('No rows for Acme', { 'costs.csv': lines('company,item,qty,unit_cost', 'Initech,x,1,1') }),
        hid('Acme in another column', { 'costs.csv': lines('company,item,qty,unit_cost', 'Bolts,Acme,9,9', 'Acme,a,3,0.333') }),
      ],
    }),

    shell({
      id: 'sh-grep-context',
      title: 'Show Each Failure with the Line Before It',
      difficulty: 'Medium',
      topics: ['Text Search (grep)', 'Log Analysis'],
      patterns: ['grep -B context'],
      domains: ['CI / Build logs'],
      ...tag(src('amazon-devops', 'file processing with grep -B, sort, uniq')),
      summary: 'Print each FAILED line preceded by the previous line, groups separated by --.',
      description: md('For every line of `build.log` containing `FAILED`, print the line before it and the line itself. Separate non-adjacent groups with a line `--` (exactly like `grep -B1`).'),
      hints: ['`grep -B1 FAILED` does exactly this.'],
      solution: code`grep -B1 'FAILED' build.log
`,
      explanation: md('Context flags (`-A`, `-B`, `-C`) show what led to an error — usually the most useful part of a log. grep merges overlapping contexts and separates groups with `--`.'),
      tests: [
        ex('Example', { 'build.log': lines('step compile', 'compile FAILED', 'step test', 'ok', 'step lint', 'lint FAILED') }),
        hid('Adjacent failures merge', { 'build.log': lines('setup', 'a FAILED', 'b FAILED', 'done') }),
        hid('Failure on the first line', { 'build.log': lines('FAILED early', 'x', 'y') }),
      ],
    }),

    shell({
      id: 'sh-alnum-distinct',
      title: 'Distinct Records Made Only of Letters and Digits',
      difficulty: 'Easy',
      topics: ['Text Search (grep)', 'Regular Expressions', 'Sorting & Counting'],
      patterns: ['Anchored character class'],
      domains: ['Data quality'],
      ...tag(src('amazon-ae-326', 'print the distinct records containing only alphanumeric characters')),
      summary: 'Keep lines that are entirely alphanumeric, de-duplicated, in first-seen order.',
      description: md('Print each distinct line of `ids.txt` that consists **only** of letters and digits (at least one character), in the order of first appearance.'),
      hints: ['`grep -E \'^[A-Za-z0-9]+$\'`', 'Order-preserving dedupe: `awk \'!seen[$0]++\'`.'],
      solution: code`grep -E '^[A-Za-z0-9]+$' ids.txt | awk '!seen[$0]++'
`,
      explanation: md('Anchors `^…$` make the class apply to the whole line. `sort -u` would dedupe but reorder; the awk idiom keeps first occurrences in place.'),
      tests: [
        ex('Example', { 'ids.txt': lines('A12', 'b-7', 'A12', 'zz9', '', 'x y', 'zz9', 'Q') }),
        hid('Underscore is not alphanumeric', { 'ids.txt': lines('a_b', 'ab', 'AB', 'ab') }),
        hid('Nothing valid', { 'ids.txt': lines('-', '#') }),
      ],
    }),

    shell({
      id: 'sh-reverse-words',
      title: 'Reverse the Word Order of Each Sentence',
      difficulty: 'Easy',
      topics: ['awk Programming', 'Field Extraction (cut / awk)'],
      patterns: ['Loop fields backwards'],
      domains: ['Documents'],
      ...tag(src('amazon-ae-326', 'print the sentence in reverse order')),
      summary: 'Print every line with its words in reverse order, single-spaced.',
      description: md('For each line of `sentences.txt`, print its words in reverse order separated by single spaces. Blank lines stay blank.'),
      hints: ['awk: start from `$NF` and append `" " $i` while i counts down — no trailing separator to clean up.'],
      solution: code`awk '{ s = $NF; for (i = NF - 1; i >= 1; i--) s = s " " $i; print s }' sentences.txt
`,
      explanation: md('awk splits on runs of whitespace, so extra spaces disappear naturally. Building the string avoids a trailing separator.'),
      tests: [
        ex('Example', { 'sentences.txt': lines('data drill is fun', 'one') }),
        hid('Extra spaces and blank lines', { 'sentences.txt': lines('  a   b  c ', '', 'x y') }),
        hid('Punctuation stays attached', { 'sentences.txt': lines('hello, world!') }),
      ],
    }),

    shell({
      id: 'sh-status-histogram',
      title: 'Requests per Status Class (2xx, 4xx, 5xx)',
      difficulty: 'Medium',
      topics: ['awk Programming', 'Log Analysis', 'Sorting & Counting'],
      patterns: ['Derived key + associative count'],
      domains: ['Web server logs'],
      summary: 'Bucket HTTP statuses into classes and count each, sorted by class.',
      description: md('`access.log` lines: `<ip> <method> <path> <status> <bytes>`. Print `<class> <count>` for each status class present (`2xx`, `3xx`, …), ordered by class. Lines with a non-numeric status are ignored.'),
      hints: ['`substr($4, 1, 1) "xx"` is the class; guard with `$4 ~ /^[0-9]{3}$/`.'],
      solution: code`awk '$4 ~ /^[0-9][0-9][0-9]$/ { c[substr($4, 1, 1) "xx"]++ } END { for (k in c) print k, c[k] }' access.log | sort
`,
      explanation: md('Deriving a grouping key inside awk turns a histogram into one pass; `for (k in c)` has no defined order, hence the final `sort`.'),
      tests: [
        ex('Example', { 'access.log': lines('1.1.1.1 GET / 200 10', '1.1.1.2 GET /a 404 0', '1.1.1.3 POST /b 201 5', '1.1.1.1 GET /c 503 0', '1.1.1.4 GET /d 302 0') }),
        hid('Garbage status', { 'access.log': lines('x GET / - 0', 'x GET / 2000 0', 'x GET / 500 1') }),
        hid('Single class', { 'access.log': lines('a GET / 200 1', 'b GET / 204 1') }),
      ],
    }),

    shell({
      id: 'sh-longest-lines',
      title: 'The Longest Line(s) in a File',
      difficulty: 'Medium',
      topics: ['awk Programming', 'Field Extraction (cut / awk)'],
      patterns: ['Two-pass max then filter'],
      domains: ['Documents'],
      summary: 'Print the length of the longest line, then every line of that length in order.',
      description: md('Print the maximum line length in `file.txt`, then every line having that length, in file order.'),
      hints: ['Store lines and lengths in arrays, then print in END; use `length($0)` (with parentheses).'],
      solution: code`awk '{ len[NR] = length($0); row[NR] = $0; if (len[NR] > m) m = len[NR] }
END { print m + 0; for (i = 1; i <= NR; i++) if (len[i] == m) print row[i] }' file.txt
`,
      explanation: md('One pass collects, END filters — fine for files that fit in memory. For huge files, read the file twice (`awk … file file`) instead of buffering.'),
      tests: [
        ex('Example', { 'file.txt': lines('short', 'a longer one', 'tiny', 'same length!') }),
        hid('Single line', { 'file.txt': lines('only') }),
        hid('All empty', { 'file.txt': lines('', '') }),
      ],
    }),

    shell({
      id: 'sh-ip-extract',
      title: 'Extract and Rank IPv4 Addresses from Free Text',
      difficulty: 'Medium',
      topics: ['Regular Expressions', 'Text Search (grep)', 'Sorting & Counting'],
      patterns: ['grep -oE + frequency'],
      domains: ['Security'],
      summary: 'Find every dotted-quad in messy text and count occurrences per address.',
      description: md('Extract every IPv4-looking token (four dot-separated groups of 1–3 digits, each 0–255) from `events.txt`. Print `<ip> <count>` ordered by count descending, then IP ascending (plain string order). Groups above 255 are not addresses.'),
      hints: ['`grep -oE \'[0-9]{1,3}(\\.[0-9]{1,3}){3}\'`, then validate each octet in awk.'],
      solution: code`grep -oE '[0-9]{1,3}(\.[0-9]{1,3}){3}' events.txt \
  | awk -F'[.]' '$1 <= 255 && $2 <= 255 && $3 <= 255 && $4 <= 255' \
  | sort | uniq -c | awk '{ print $2, $1 }' | sort -k2,2nr -k1,1
`,
      explanation: md('A regex finds candidates; range checks belong in code — expressing "0–255" in regex is possible but unreadable. Splitting on dots makes the octets numeric fields; write the separator as `[.]` — a bare `-F.` is a regex (“any character”) in some awks.'),
      tests: [
        ex('Example', { 'events.txt': lines('login from 10.0.0.1 ok', 'retry 10.0.0.1,10.0.0.2', 'bad 300.1.1.1 and 192.168.1.10') }),
        hid('Version numbers look like IPs', { 'events.txt': lines('v1.2.3.4 build', '1.2.3.4 host', 'ip=255.255.255.255') }),
        hid('No IPs', { 'events.txt': lines('nothing here') }),
      ],
    }),

    shell({
      id: 'sh-config-values',
      title: 'Read key=value Settings Ignoring Comments',
      difficulty: 'Easy',
      topics: ['Text Search (grep)', 'Field Extraction (cut / awk)', 'Stream Editing (sed / tr)'],
      patterns: ['Strip comments, split on first ='],
      domains: ['Platform / Ops'],
      summary: 'Print effective settings, last assignment wins, values may contain "=".',
      description: md('`app.conf` has `key=value` lines, `#` comments (whole-line or trailing after a space), and blank lines. Spaces around keys and values are trimmed. The last assignment of a key wins. Print `key=value` sorted by key. Values may contain `=`.'),
      hints: ['Remove ` #…` and leading `#…` lines first; split on the **first** `=` with `index()`.'],
      solution: code`sed -e 's/[[:space:]]#.*$//' -e '/^[[:space:]]*#/d' app.conf \
  | awk 'index($0, "=") { k = substr($0, 1, index($0, "=") - 1); v = substr($0, index($0, "=") + 1);
      gsub(/^[ \t]+|[ \t]+$/, "", k); gsub(/^[ \t]+|[ \t]+$/, "", v); conf[k] = v }
      END { for (k in conf) print k "=" conf[k] }' | sort
`,
      explanation: md('`-F=` would split `url=a=b` into three fields; using the first `=` keeps the rest of the value intact. Later lines overwrite earlier array entries, giving last-wins semantics.'),
      tests: [
        ex('Example', { 'app.conf': lines('# settings', 'port = 8080', 'host=db.internal  # primary', '', 'port=9090', 'url=postgres://u:p@h/db?x=1') }),
        hid('Indented comments and blanks', { 'app.conf': lines('   # nothing', 'a=1', '  b =  2  ') }),
        hid('Empty value', { 'app.conf': lines('flag=', 'z=last') }),
      ],
    }),

    shell({
      id: 'sh-between-markers',
      title: 'Extract Blocks Between BEGIN and END Markers',
      difficulty: 'Medium',
      topics: ['Stream Editing (sed / tr)', 'awk Programming'],
      patterns: ['Range patterns with a flag'],
      domains: ['Data ingestion'],
      summary: 'Print the lines strictly inside every BEGIN…END block, numbering the blocks.',
      description: md('`dump.txt` contains blocks delimited by lines exactly `BEGIN` and `END`. Print the lines **inside** each block prefixed with `<block number>:` (blocks numbered from 1). Lines outside blocks are ignored; an unterminated final block still counts.'),
      hints: ['awk with a flag: set on BEGIN (increment n), clear on END, print while set.'],
      solution: code`awk '$0 == "END" { inside = 0; next } inside { print n ":" $0 } $0 == "BEGIN" { inside = 1; n++ }' dump.txt
`,
      explanation: md('`sed -n \'/BEGIN/,/END/p\'` includes the markers and matches substrings. An explicit flag gives exact control: rule order (END check first, BEGIN last) excludes both markers.'),
      tests: [
        ex('Example', { 'dump.txt': lines('noise', 'BEGIN', 'a', 'b', 'END', 'more noise', 'BEGIN', 'c', 'END') }),
        hid('Unterminated', { 'dump.txt': lines('BEGIN', 'x', 'y') }),
        hid('Marker text inside lines', { 'dump.txt': lines('BEGINNING', 'BEGIN', 'the END is near', 'END') }),
      ],
    }),
  ],
};
