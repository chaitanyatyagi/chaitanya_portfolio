// Python pack 25 — DataDrill Originals, Extreme tier. Written for this
// platform: small engines (regex, expressions, JSONPath, spreadsheets),
// resolvers with backtracking, exact-arithmetic simulations, bitemporal and
// event-sourced state, and a decorator that has to get Python's equality
// rules right. Some answers are ten lines, some are a hundred; all hide a trap.
import { python, md, code, ex, hid } from './define.js';

const X = { difficulty: 'Extreme', original: true, roles: ['Data Engineer'] };

export default {
  problems: [
    python({
      ...X,
      id: 'xp-mini-regex',
      title: 'Write a Regex Engine (Classes, Escapes, * + ?)',
      topics: ['Regular Expressions', 'Recursion', 'Dynamic Programming'],
      patterns: ['Parse to atoms + memoised backtracking'],
      domains: ['Developer tools'],
      summary: 'Full-match a pattern supporting . [a-z] [^…] \\x * + ? — without the re module.',
      description: md(
        'Implement full matching (the pattern must consume the whole text) for this regex subset, **without** using `re`:',
        '',
        '- a literal character; `\\` escapes the next character (`\\.`, `\\*`, `\\[` …);',
        '- `.` matches any one character;',
        '- `[abc]`, `[a-z0-9]`, `[^…]` character classes (a `-` right before `]` is literal);',
        '- `*`, `+`, `?` apply to the preceding atom.',
        '',
        'For each `[pattern, text]` return whether it matches. Inputs like `a*a*a*a*b` against thirty `a`s must still finish instantly.',
      ),
      hints: ['Parse first into (matcher, quantifier) atoms; rewrite `x+` as `x x*`.', 'Memoise on (atom index, text index) — without it the nested stars explode exponentially.'],
      signature: 'regex_match(cases: list[list[str]]) -> list[bool]',
      solution: code`from functools import lru_cache

def _parse(p):
    atoms, i = [], 0
    while i < len(p):
        c = p[i]
        if c == "\\":
            m, i = ("lit", p[i + 1]), i + 2
        elif c == ".":
            m, i = ("any",), i + 1
        elif c == "[":
            j = i + 1
            neg = p[j] == "^"
            if neg:
                j += 1
            items = []
            while p[j] != "]":
                if j + 2 < len(p) and p[j + 1] == "-" and p[j + 2] != "]":
                    items.append((p[j], p[j + 2]))
                    j += 3
                else:
                    items.append((p[j], p[j]))
                    j += 1
            m, i = ("cls", neg, tuple(items)), j + 1
        else:
            m, i = ("lit", c), i + 1
        q = ""
        if i < len(p) and p[i] in "*+?":
            q, i = p[i], i + 1
        if q == "+":
            atoms += [(m, ""), (m, "*")]
        else:
            atoms.append((m, q))
    return atoms

def _hit(m, ch):
    if m[0] == "any":
        return True
    if m[0] == "lit":
        return ch == m[1]
    return any(a <= ch <= b for a, b in m[2]) != m[1]

def _full(pattern, text):
    atoms = _parse(pattern)

    @lru_cache(maxsize=None)
    def go(i, j):
        if i == len(atoms):
            return j == len(text)
        m, q = atoms[i]
        one = j < len(text) and _hit(m, text[j])
        if q == "":
            return one and go(i + 1, j + 1)
        if q == "?":
            return go(i + 1, j) or (one and go(i + 1, j + 1))
        return go(i + 1, j) or (one and go(i, j + 1))

    return go(0, 0)

def regex_match(cases: list[list[str]]) -> list[bool]:
    return [_full(p, t) for p, t in cases]
`,
      explanation: md('Separating parsing from matching keeps the matcher tiny: every atom is "match one", "maybe", or "zero or more". Memoising (i, j) bounds the work to O(|pattern| · |text|) states — the same reason real engines compile to automata instead of naive backtracking (catastrophic backtracking is a real outage cause).'),
      tests: [
        ex('Example', [['a.c', 'abc'], ['a*b', 'aaab'], ['[a-c]+x', 'abcbx'], ['colou?r', 'color'], ['a+', '']]),
        hid('Escapes', [['a\\.b', 'a.b'], ['a\\.b', 'axb'], ['\\*+', '***'], ['\\[x\\]', '[x]']]),
        hid('Negated classes and literal dash', [['[^0-9]+', 'abc'], ['[^0-9]+', 'ab1'], ['[a-]+', 'a-a'], ['[0-9a-f]*', 'c0ffee']]),
        hid('Catastrophic backtracking', [['a*a*a*a*a*a*b', 'a'.repeat(30)], ['a*a*a*a*a*a*c', 'a'.repeat(25) + 'b']]),
        hid('Must consume everything', [['ab', 'abc'], ['.*', ''], ['x?y?z?', 'xz'], ['.?.?.?', 'abcd']]),
      ],
    }),

    python({
      ...X,
      id: 'xp-expression-evaluator',
      title: 'An Expression Evaluator with Precise Error Messages',
      topics: ['Recursion', 'Strings', 'Error Handling'],
      patterns: ['Tokenizer + recursive descent'],
      domains: ['Developer tools'],
      summary: 'Precedence, right-associative ^, unary minus, variables, functions — and exact error reporting.',
      description: md(
        'Evaluate each `[expr, vars]` without `eval`. Supported: numbers (`3`, `2.5`), variables from `vars`, `+ - * / %`, `^` (power, right-associative, binds tighter than unary minus so `-2^2 = -4` and `2^-1 = 0.5`), parentheses, and functions `min(…)`, `max(…)`, `abs(x)`.',
        '',
        'Return the value (an `int` when it is integral, else a float rounded to 6), or exactly one of these strings:',
        '`"unknown variable NAME"`, `"unknown function NAME"`, `"division by zero"` (for `/` and `%`), `"syntax error at POS"` (0-based index of the offending character, or `len(expr)` for an unexpected end). Spaces are allowed anywhere between tokens.',
      ),
      hints: ['Grammar: expr = term (+|- term)*; term = unary (*|/|% unary)*; unary = (+|-) unary | power; power = atom (^ unary)?', 'Tokens should remember their start position so errors can point at them.'],
      signature: 'evaluate_all(cases: list[list]) -> list',
      solution: code`class _Err(Exception):
    pass

def _tokens(s):
    out, i = [], 0
    while i < len(s):
        c = s[i]
        if c.isspace():
            i += 1
        elif c.isdigit() or (c == "." and i + 1 < len(s) and s[i + 1].isdigit()):
            j = i
            while j < len(s) and (s[j].isdigit() or s[j] == "."):
                j += 1
            text = s[i:j]
            if text.count(".") > 1:
                raise _Err(f"syntax error at {i}")
            out.append(("num", float(text) if "." in text else int(text), i))
            i = j
        elif c.isalpha() or c == "_":
            j = i
            while j < len(s) and (s[j].isalnum() or s[j] == "_"):
                j += 1
            out.append(("name", s[i:j], i))
            i = j
        elif c in "+-*/%^(),":
            out.append(("op", c, i))
            i += 1
        else:
            raise _Err(f"syntax error at {i}")
    out.append(("end", None, len(s)))
    return out

def _evaluate(expr, env):
    toks, pos = _tokens(expr), 0

    def peek():
        return toks[pos]

    def take(value=None):
        nonlocal pos
        tok = toks[pos]
        if value is not None and tok[1] != value:
            raise _Err(f"syntax error at {tok[2]}")
        pos += 1
        return tok

    def expression():
        v = term()
        while peek()[1] in ("+", "-"):
            op = take()[1]
            r = term()
            v = v + r if op == "+" else v - r
        return v

    def term():
        v = unary()
        while peek()[1] in ("*", "/", "%"):
            op = take()[1]
            r = unary()
            if op == "*":
                v = v * r
            elif r == 0:
                raise _Err("division by zero")
            else:
                v = v / r if op == "/" else v % r
        return v

    def unary():
        if peek()[1] in ("+", "-"):
            op = take()[1]
            v = unary()
            return -v if op == "-" else v
        return power()

    def power():
        base = atom()
        if peek()[1] == "^":
            take()
            return base ** unary()
        return base

    def atom():
        kind, value, at = peek()
        if kind == "num":
            take()
            return value
        if kind == "name":
            take()
            if peek()[1] == "(":
                take("(")
                args = [expression()]
                while peek()[1] == ",":
                    take()
                    args.append(expression())
                take(")")
                if value == "min":
                    return min(args)
                if value == "max":
                    return max(args)
                if value == "abs" and len(args) == 1:
                    return abs(args[0])
                raise _Err(f"unknown function {value}")
            if value not in env:
                raise _Err(f"unknown variable {value}")
            return env[value]
        if value == "(":
            take()
            v = expression()
            take(")")
            return v
        raise _Err(f"syntax error at {at}")

    v = expression()
    if peek()[0] != "end":
        raise _Err(f"syntax error at {peek()[2]}")
    v = round(float(v), 6)
    return int(v) if v.is_integer() else v

def evaluate_all(cases: list[list]) -> list:
    out = []
    for expr, env in cases:
        try:
            out.append(_evaluate(expr, env))
        except _Err as e:
            out.append(str(e))
    return out
`,
      explanation: md('Each precedence level is one function; right-associativity of `^` comes from recursing into `unary` (not looping) for the exponent, and putting `^` *below* unary minus makes `-2^2` negative as mathematicians expect. Carrying positions on tokens is what makes error messages precise — a classic interview follow-up.'),
      tests: [
        ex('Example', [['1 + 2 * 3', {}], ['(1 + 2) * 3', {}], ['2 ^ 3 ^ 2', {}], ['-2^2', {}], ['x / y', { x: 7, y: 2 }]]),
        hid('Functions and unary chains', [['max(1, -min(4, 2), abs(-9))', {}], ['--3', {}], ['2^-1', {}], ['10 % 4 * 3', {}]]),
        hid('Errors', [['1 / (2 - 2)', {}], ['5 % 0', {}], ['a + 1', {}], ['sqrt(4)', {}], ['', {}]]),
        hid('Syntax positions', [['1 + * 2', {}], ['(1 + 2', {}], ['3 4', {}], ['2 $ 3', {}], ['1..2', {}]]),
        hid('Floats', [['0.1 + 0.2', {}], ['.5 * 4', {}], ['rate * 100', { rate: 0.0725 }]]),
      ],
    }),

    python({
      ...X,
      id: 'xp-jsonpath-engine',
      title: 'Implement a JSONPath Subset (Recursive Descent Included)',
      topics: ['Parsing (CSV / JSON)', 'Recursion', 'Generators & Iterators'],
      patterns: ['Path parsing + node-set evaluation'],
      domains: ['APIs / Integration'],
      summary: '$.a.b, ["key"], [n], [-1], [a:b], [*], .* and ..key — results in document order.',
      description: md(
        'Evaluate JSONPath expressions against `doc`. Supported steps after `$`: `.name`, `[\'name\']` (any characters), `[n]` (negative counts from the end), `[a:b]` (Python slice, either bound optional), `[*]` / `.*` (all children: dict values in insertion order, list items), and `..name` (recursive descent: every value under key `name` at any depth, visiting nodes in pre-order).',
        '',
        'For each path return the list of matched values. Missing keys and out-of-range indexes simply match nothing.',
      ),
      hints: ['Evaluate step by step over a *list* of current nodes.', 'Recursive descent = walk each current node in pre-order and collect `node[name]` from every dict that has it.'],
      signature: 'jsonpath(doc: dict, paths: list[str]) -> list[list]',
      solution: code`def _steps(path):
    assert path.startswith("$")
    i, steps = 1, []
    while i < len(path):
        if path.startswith("..", i):
            j = i + 2
            while j < len(path) and path[j] not in ".[":
                j += 1
            steps.append(("desc", path[i + 2:j]))
            i = j
        elif path[i] == ".":
            j = i + 1
            while j < len(path) and path[j] not in ".[":
                j += 1
            name = path[i + 1:j]
            steps.append(("wild",) if name == "*" else ("key", name))
            i = j
        else:
            j = path.index("]", i)
            if path[i + 1] in ("'", '"'):
                q = path[i + 1]
                j = path.index(q + "]", i + 2)
                steps.append(("key", path[i + 2:j]))
                i = j + 2
                continue
            inner = path[i + 1:j]
            if inner == "*":
                steps.append(("wild",))
            elif ":" in inner:
                a, b = inner.split(":")
                steps.append(("slice", int(a) if a else None, int(b) if b else None))
            else:
                steps.append(("index", int(inner)))
            i = j + 1
    return steps

def _children(node):
    if isinstance(node, dict):
        return list(node.values())
    if isinstance(node, list):
        return list(node)
    return []

def _preorder(node):
    yield node
    for child in _children(node):
        yield from _preorder(child)

def _apply(nodes, step):
    out = []
    for n in nodes:
        kind = step[0]
        if kind == "key" and isinstance(n, dict) and step[1] in n:
            out.append(n[step[1]])
        elif kind == "wild":
            out.extend(_children(n))
        elif kind == "index" and isinstance(n, list) and -len(n) <= step[1] < len(n):
            out.append(n[step[1]])
        elif kind == "slice" and isinstance(n, list):
            out.extend(n[step[1]:step[2]])
        elif kind == "desc":
            for d in _preorder(n):
                if isinstance(d, dict) and step[1] in d:
                    out.append(d[step[1]])
    return out

def jsonpath(doc: dict, paths: list[str]) -> list[list]:
    results = []
    for path in paths:
        nodes = [doc]
        for step in _steps(path):
            nodes = _apply(nodes, step)
        results.append(nodes)
    return results
`,
      explanation: md('Treating every intermediate result as a node *set* makes wildcards and descent compose with ordinary steps. A generator for pre-order traversal keeps recursive descent lazy and in document order. Bracket parsing must find the closing quote first — keys may contain `.`, `]` or spaces.'),
      tests: [
        ex('Example', { store: { book: [{ title: 'A', price: 8 }, { title: 'B', price: 12 }], bike: { price: 20 } } },
          ['$.store.book[0].title', '$.store.book[*].price', '$..price', '$.store.book[-1]']),
        hid('Quoted keys', { 'a.b': { 'c]d': 1, 'x y': [10, 20, 30] } }, ["$['a.b']['c]d']", "$['a.b']['x y'][1:]", '$["a.b"].*']),
        hid('Nested descent order', { k: 1, a: { k: 2, b: [{ k: 3 }, { z: { k: 4 } }] }, c: { k: 5 } }, ['$..k', '$.a..k', '$.c.k']),
        hid('Misses and slices', { xs: [0, 1, 2, 3, 4], o: {} }, ['$.xs[5]', '$.xs[-5]', '$.xs[:2]', '$.xs[3:]', '$.o.missing', '$.xs.0']),
      ],
    }),

    python({
      ...X,
      id: 'xp-version-resolver',
      title: 'A Package Resolver That Backtracks',
      topics: ['Recursion', 'Graphs (BFS / DFS)', 'Dicts & Sets'],
      patterns: ['Constraint search with backtracking'],
      domains: ['Developer tools'],
      summary: 'Pick the newest versions that satisfy every transitive constraint — or report a conflict.',
      description: md(
        '`index[name][version]` maps each available version to its dependencies `{dep: spec}`. A spec is `*` or comma-separated clauses with `>= <= > < == !=` (versions compare numerically per dot segment, so `1.10 > 1.9`). `root` lists the top-level requirements.',
        '',
        'Resolve deterministically: repeatedly take the alphabetically first required-but-unchosen package and try its versions **newest first**, keeping a choice only if every constraint collected so far (from `root` and from all chosen versions) is satisfied — including constraints that a new choice places on packages already chosen. Backtrack on failure.',
        '',
        'Return `{name: version}` sorted by name, or `"conflict"`. Packages that end up unrequired must not appear.',
      ),
      hints: ['Recompute the full constraint set from root + chosen versions at each step — it keeps backtracking trivially correct.', 'A newly chosen version can invalidate an earlier choice: check all chosen packages, not just the new one.'],
      signature: 'resolve(index: dict, root: dict) -> dict | str',
      solution: code`def _v(s):
    return tuple(int(x) for x in s.split("."))

_OPS = (">=", "<=", "==", "!=", ">", "<")

def _sat(ver, spec):
    spec = spec.strip()
    if spec in ("", "*"):
        return True
    for clause in spec.split(","):
        clause = clause.strip()
        op = next(o for o in _OPS if clause.startswith(o))
        a, b = _v(ver), _v(clause[len(op):].strip())
        if not {">=": a >= b, "<=": a <= b, "==": a == b, "!=": a != b, ">": a > b, "<": a < b}[op]:
            return False
    return True

def resolve(index: dict, root: dict):
    def constraints(chosen):
        cons = {}
        for name, spec in root.items():
            cons.setdefault(name, []).append(spec)
        for name, ver in chosen.items():
            for dep, spec in index[name][ver].items():
                cons.setdefault(dep, []).append(spec)
        return cons

    def solve(chosen):
        cons = constraints(chosen)
        if any(not all(_sat(v, s) for s in cons.get(n, [])) for n, v in chosen.items()):
            return None
        todo = sorted(n for n in cons if n not in chosen)
        if not todo:
            return chosen
        name = todo[0]
        for ver in sorted(index.get(name, {}), key=_v, reverse=True):
            if all(_sat(ver, s) for s in cons[name]):
                found = solve({**chosen, name: ver})
                if found:
                    return found
        return None

    found = solve({})
    return dict(sorted(found.items())) if found else "conflict"
`,
      explanation: md('Dependency resolution is NP-complete in general; real resolvers (pip, cargo, PubGrub) add learning and heuristics on top of exactly this search. "Newest first + backtrack" finds a solution that prefers new versions, and re-deriving constraints from the current choices means undoing a choice needs no bookkeeping.'),
      tests: [
        ex('Example — must downgrade', {
          app: { '1.0.0': { web: '>=2.0', db: '*' } },
          web: { '2.1.0': { util: '<2' }, '2.0.0': { util: '>=1.0' } },
          db: { '3.0.0': { util: '>=2.0' }, '2.5.0': { util: '>=1.5' } },
          util: { '1.0.0': {}, '1.5.0': {}, '2.0.0': {} },
        }, { app: '*' }),
        hid('Numeric version order', { a: { '1.9.0': {}, '1.10.0': {}, '1.2.0': {} } }, { a: '<1.11,!=1.10.0' }),
        hid('Unsatisfiable', { x: { '1.0.0': { y: '>=2' } }, y: { '1.0.0': {} } }, { x: '*' }),
        hid('Later choice invalidates earlier', {
          a: { '2.0.0': { c: '==1.0.0' }, '1.0.0': {} },
          b: { '1.0.0': { a: '<2' } },
          c: { '1.0.0': {} },
        }, { a: '*', b: '*' }),
        hid('Dropped dependency disappears', {
          top: { '2.0.0': { old: '==9.9.9' }, '1.0.0': { lib: '*' } },
          old: { '1.0.0': {} },
          lib: { '1.0.0': {} },
        }, { top: '*' }),
      ],
    }),

    python({
      ...X,
      id: 'xp-token-bucket-exact',
      title: 'A Token Bucket That Never Drifts',
      topics: ['Streaming & State', 'Math & Bits', 'OOP'],
      patterns: ['Exact rational arithmetic (fractions)'],
      domains: ['APIs / Integration'],
      summary: 'Refill continuously at r tokens/s, charge variable costs, and stay exact after a million calls.',
      description: md(
        'A bucket starts full with `capacity` tokens and refills continuously at `rate` tokens per second (never above capacity). Each request `[t_ms, cost]` (non-decreasing times) is allowed if the bucket holds at least `cost` tokens at that instant; an allowed request removes `cost` tokens, a rejected one removes nothing.',
        '',
        'Return, for each request, `[allowed, tokens_left]` with `tokens_left` rounded to 3. `rate` may be fractional (e.g. `0.3`); compare with **exact** arithmetic — the hidden tests contain boundaries where floating-point accumulation answers wrongly.',
      ),
      hints: ['`Fraction(str(rate))` and `Fraction(t_ms, 1000)` keep every refill exact.', 'Refill lazily on each request: tokens = min(capacity, tokens + elapsed × rate).'],
      signature: 'bucket(capacity: int, rate: float, requests: list[list]) -> list[list]',
      solution: code`from fractions import Fraction

def bucket(capacity: int, rate: float, requests: list[list]) -> list[list]:
    r = Fraction(str(rate))
    tokens, last = Fraction(capacity), None
    out = []
    for t_ms, cost in requests:
        now = Fraction(t_ms, 1000)
        if last is not None:
            tokens = min(Fraction(capacity), tokens + (now - last) * r)
        last = now
        need = Fraction(str(cost))
        ok = tokens >= need
        if ok:
            tokens -= need
        out.append([ok, round(float(tokens), 3)])
    return out
`,
      explanation: md('0.1 + 0.2 ≠ 0.3 in binary floating point; refilling at 0.3/s in 100 ms steps drifts below the exact value, so a request that should pass at the boundary fails. Rationals (or integer micro-tokens) make the limiter exact — and lazy refill keeps it O(1) per request.'),
      tests: [
        ex('Example', 2, 1, [[0, 1], [0, 1], [0, 1], [500, 1], [1000, 1]]),
        hid('Fractional rate boundary', 1, 0.3, [[0, 1], ...Array.from({ length: 10 }, (_, i) => [(i + 1) * 100, 0.3]), [3400, 1]]),
        hid('Rejected requests cost nothing', 5, 1, [[0, 4], [0, 3], [1000, 2], [1000, 1]]),
        hid('Never above capacity', 3, 10, [[0, 3], [10000, 3], [10000, 1]]),
        hid('Tiny increments', 1, 0.1, Array.from({ length: 30 }, (_, i) => [i * 100, i % 10 === 9 ? 0.1 : 0])),
      ],
    }),

    python({
      ...X,
      id: 'xp-itinerary-all-tickets',
      title: 'Use Every Ticket Exactly Once (Smallest Itinerary)',
      topics: ['Graphs (BFS / DFS)', 'Stacks & Queues'],
      patterns: ['Hierholzer’s algorithm'],
      domains: ['Travel'],
      summary: 'An Eulerian path through flight tickets, lexicographically smallest, or [] if impossible.',
      description: md(
        'Each ticket `[from, to]` must be used exactly once, starting at `start`. Return the itinerary (list of airports) that is lexicographically smallest when compared as a list, or `[]` if no itinerary uses every ticket. Duplicate tickets are separate tickets.',
      ),
      hints: ['Greedy "smallest next airport" gets stuck in dead ends.', 'Hierholzer: walk with a stack, always taking the smallest remaining ticket; append an airport to the route when it has no tickets left; reverse at the end.'],
      signature: 'itinerary(tickets: list[list[str]], start: str) -> list[str]',
      solution: code`from collections import defaultdict

def itinerary(tickets: list[list[str]], start: str) -> list[str]:
    graph = defaultdict(list)
    for a, b in sorted(tickets, reverse=True):
        graph[a].append(b)
    route, stack = [], [start]
    while stack:
        while graph[stack[-1]]:
            stack.append(graph[stack[-1]].pop())
        route.append(stack.pop())
    route.reverse()
    return route if len(route) == len(tickets) + 1 else []
`,
      explanation: md('A dead end reached early must be the *end* of the route; Hierholzer handles that by emitting airports in post-order, so detours get spliced in automatically. With destinations popped in sorted order the result is the smallest valid itinerary — O(E log E). Checking the length catches inputs with no Eulerian path from `start`.'),
      tests: [
        ex('Example', [['JFK', 'SFO'], ['JFK', 'ATL'], ['SFO', 'ATL'], ['ATL', 'JFK'], ['ATL', 'SFO']], 'JFK'),
        hid('Greedy dead end', [['JFK', 'KUL'], ['JFK', 'NRT'], ['NRT', 'JFK']], 'JFK'),
        hid('Duplicate tickets', [['A', 'B'], ['A', 'B'], ['B', 'A'], ['B', 'A']], 'A'),
        hid('Impossible from this start', [['A', 'B'], ['C', 'D']], 'A'),
        hid('No tickets', [], 'Z'),
      ],
    }),

    python({
      ...X,
      id: 'xp-csv-state-machine',
      title: 'An RFC 4180 CSV Parser with Line-Accurate Errors',
      topics: ['Parsing (CSV / JSON)', 'Strings', 'Error Handling'],
      patterns: ['Character-level state machine'],
      domains: ['Data ingestion'],
      summary: 'Quoted fields, doubled quotes, embedded newlines, CRLF — without the csv module.',
      description: md(
        'Parse `text` into rows (lists of strings) without the `csv` module:',
        '',
        '- fields are separated by `,`, records by `\\n` or `\\r\\n`; a trailing newline does not create an empty row, but an empty line in the middle is a row with one empty field;',
        '- a field that **starts** with `"` is quoted: it may contain commas, newlines and `""` (an escaped quote), and must be followed by `,`, a newline or the end;',
        '- a `"` inside an unquoted field, or any character after a closing quote other than a separator, is an error.',
        '',
        'Return the rows, or `"unterminated quote at line N"` (the line where that field started) / `"stray quote at line N"` (the line where the bad quote appears). Lines are 1-based and counted in the raw text.',
      ),
      hints: ['States: field-start, unquoted, quoted, quote-in-quoted (just saw `"` inside quotes).', 'Track the physical line number as you consume `\\n`, including newlines inside quotes.'],
      signature: 'parse_csv(text: str) -> list | str',
      solution: code`def parse_csv(text: str):
    rows, row, field = [], [], []
    state, line, quote_line = "start", 1, 0
    i, n = 0, len(text)

    def end_field():
        row.append("".join(field))
        field.clear()

    while i < n:
        c = text[i]
        if state == "quoted":
            if c == '"':
                state = "after_quote"
            else:
                if c == "\n":
                    line += 1
                field.append(c)
            i += 1
            continue
        if state == "after_quote":
            if c == '"':
                field.append('"')
                state = "quoted"
                i += 1
                continue
            if c not in ",\r\n":
                return f"stray quote at line {line}"
            state = "unquoted"
        if c == ",":
            end_field()
            state = "start"
        elif c in "\r\n":
            if c == "\r" and i + 1 < n and text[i + 1] == "\n":
                i += 1
            end_field()
            rows.append(row)
            row = []
            line += 1
            state = "start"
        elif c == '"':
            if state == "start":
                state, quote_line = "quoted", line
            else:
                return f"stray quote at line {line}"
        else:
            field.append(c)
            state = "unquoted"
        i += 1
    if state == "quoted":
        return f"unterminated quote at line {quote_line}"
    if state != "start" or row or field:
        end_field()
        rows.append(row)
    return rows
`,
      explanation: md('CSV looks like `split(",")` until a value contains a comma, a quote or a newline. A four-state machine handles RFC 4180 in one pass, and tracking the line where a quoted field *opened* gives an error message someone can actually use to fix a 2 GB file.'),
      tests: [
        ex('Example', 'id,name,note\n1,"Smith, J","said ""hi"""\n2,Lee,\n'),
        hid('Embedded newline and CRLF', 'a,b\r\n"line1\nline2",x\r\n3,4'),
        hid('Unterminated quote', 'a,b\n1,"oops\n2,3\n'),
        hid('Stray quotes', 'a,b\n1,ab"c\n'),
        hid('Text after closing quote', 'x\n"ok"y\n'),
        hid('Empty fields and blank line', ',,\n\nlast'),
      ],
    }),

    python({
      ...X,
      id: 'xp-spreadsheet-engine',
      title: 'Recalculate a Spreadsheet (Ranges, Cycles, Error Propagation)',
      topics: ['Recursion', 'Graphs (BFS / DFS)', 'Error Handling'],
      patterns: ['Memoised DFS with three colours'],
      domains: ['Developer tools'],
      summary: 'Formulas with cell refs, SUM ranges and arithmetic; cycles and errors propagate like Excel.',
      description: md(
        'Cells map names like `A1` to raw text: a number (`"5"`, `"2.5"`), a formula starting with `=`, or other text. Formulas support numbers, cell references, `+ - * /`, parentheses, unary minus and `SUM(A1:B3)` (rectangular range). Empty/missing cells count as 0; a text cell used in arithmetic gives `#VALUE!`.',
        '',
        'Evaluate every cell: numbers become `int` when integral (else rounded to 4), text cells stay as text. Errors: `#CYCLE!` for a cell on a reference cycle **or depending on one**, `#DIV/0!` for division by zero, and any error in an input propagates unchanged (first error encountered, left to right). Return `{cell: value}` for the given cells, sorted by name.',
      ),
      hints: ['DFS with states (visiting / done); reaching a visiting cell means a cycle — mark everything on that path.', 'Raise errors as exceptions carrying the error code; memoise results per cell.'],
      signature: 'recalc(cells: dict) -> dict',
      solution: code`import re

class _E(Exception):
    def __init__(self, code):
        self.code = code

_TOKEN = re.compile(r"\s*(?:(\d+\.?\d*)|([A-Z]+\d+)(?::([A-Z]+\d+))?|(SUM)|(.))")

def _split(ref):
    m = re.fullmatch(r"([A-Z]+)(\d+)", ref)
    col = 0
    for ch in m.group(1):
        col = col * 26 + ord(ch) - 64
    return col, int(m.group(2))

def _name(col, row):
    s = ""
    while col:
        col, r = divmod(col - 1, 26)
        s = chr(65 + r) + s
    return f"{s}{row}"

def recalc(cells: dict) -> dict:
    memo, state = {}, {}

    def value(ref):
        if ref in memo:
            if isinstance(memo[ref], _E):
                raise memo[ref]
            return memo[ref]
        if state.get(ref) == "visiting":
            raise _E("#CYCLE!")
        state[ref] = "visiting"
        try:
            result = compute(cells.get(ref, ""))
        except _E as e:
            memo[ref] = e
            state[ref] = "done"
            raise
        memo[ref] = result
        state[ref] = "done"
        return result

    def number(ref):
        v = value(ref)
        if isinstance(v, str):
            raise _E("#VALUE!")
        return v

    def compute(raw):
        raw = raw.strip()
        if raw == "":
            return 0
        if not raw.startswith("="):
            try:
                return float(raw) if "." in raw else int(raw)
            except ValueError:
                return raw
        toks = [m for m in _TOKEN.finditer(raw[1:]) if m.group(0).strip()]
        pos = 0

        def peek():
            return toks[pos].group(0).strip() if pos < len(toks) else ""

        def take():
            nonlocal pos
            pos += 1
            return toks[pos - 1]

        def expr():
            v = term()
            while peek() in ("+", "-"):
                op = take().group(0).strip()
                r = term()
                v = v + r if op == "+" else v - r
            return v

        def term():
            v = factor()
            while peek() in ("*", "/"):
                op = take().group(0).strip()
                r = factor()
                if op == "/" and r == 0:
                    raise _E("#DIV/0!")
                v = v * r if op == "*" else v / r
            return v

        def factor():
            if peek() == "-":
                take()
                return -factor()
            m = take()
            if m.group(1):
                return float(m.group(1)) if "." in m.group(1) else int(m.group(1))
            if m.group(4):
                take()
                rng = take()
                take()
                (c1, r1), (c2, r2) = _split(rng.group(2)), _split(rng.group(3))
                total = 0
                for r in range(min(r1, r2), max(r1, r2) + 1):
                    for c in range(min(c1, c2), max(c1, c2) + 1):
                        total += number(_name(c, r))
                return total
            if m.group(2):
                return number(m.group(2))
            if m.group(0).strip() == "(":
                v = expr()
                take()
                return v
            raise _E("#VALUE!")

        return expr()

    out = {}
    for ref in sorted(cells, key=lambda r: (_split(r)[1], _split(r)[0])):
        try:
            v = value(ref)
        except _E as e:
            v = e.code
        if isinstance(v, float):
            v = round(v, 4)
            if v.is_integer():
                v = int(v)
        out[ref] = v
    return dict(sorted(out.items()))
`,
      explanation: md('A spreadsheet is a dependency graph evaluated on demand. Memoising errors as well as values means each cell is computed once; the "visiting" state detects cycles, and because an exception unwinds through every frame on the path, every cell that depends on the cycle gets `#CYCLE!` too — exactly how Excel reports it.'),
      tests: [
        ex('Example', { A1: '5', A2: '=A1*2', A3: '=SUM(A1:A2)+B9', B1: 'label', B2: '=(A3-A1)/A1' }),
        hid('Cycle and dependants', { A1: '=B1+1', B1: '=A1+1', C1: '=A1*0', D1: '7', E1: '=D1-1' }),
        hid('Errors propagate', { A1: '=1/0', A2: '=A1+1', B1: 'text', B2: '=B1*2', C1: '=-A2' }),
        hid('Two-dimensional range', { A1: '1', B1: '2', A2: '3', B2: '4', C3: '=SUM(B2:A1)', D1: '=SUM(A1:A1)*-1' }),
        hid('Self reference', { Z1: '=Z1', Z2: '=2.5*2', Z3: '=Z2/4' }),
      ],
    }),

    python({
      ...X,
      id: 'xp-business-hours-sla',
      title: 'When Is This Ticket Due? Business-Hours SLA Clock',
      topics: ['Datetime', 'Intervals & Sessions'],
      patterns: ['Walk working windows day by day'],
      domains: ['Customer support'],
      summary: 'Add N working minutes skipping nights, weekends and holidays — boundaries are the trap.',
      description: md(
        'Working time is Monday–Friday, 09:00–17:00, excluding dates in `holidays`. For each `[opened, minutes]` (`"YYYY-MM-DD HH:MM"`), return the due time `"YYYY-MM-DD HH:MM"` after `minutes` of working time.',
        '',
        'Rules: if a ticket opens outside working time, the clock starts at the next opening; work that finishes exactly at 17:00 is due at **17:00 that day** (not 09:00 the next working day); `0` minutes means due at the first working instant at or after opening.',
      ),
      hints: ['Normalise the start to the next working instant first.', 'Then consume whole or partial days: take min(remaining, minutes left today).'],
      signature: 'due_times(cases: list[list], holidays: list[str]) -> list[str]',
      solution: code`from datetime import datetime, timedelta, time

OPEN, CLOSE = time(9, 0), time(17, 0)

def _working_day(d, holidays):
    return d.weekday() < 5 and d.isoformat() not in holidays

def _next_open(t, holidays):
    while True:
        day = t.date()
        if _working_day(day, holidays):
            start = datetime.combine(day, OPEN)
            end = datetime.combine(day, CLOSE)
            if t < start:
                return start
            if t < end:
                return t
        t = datetime.combine(day + timedelta(days=1), OPEN)

def due_times(cases: list[list], holidays: list[str]) -> list[str]:
    hol = set(holidays)
    out = []
    for opened, minutes in cases:
        t = _next_open(datetime.strptime(opened, "%Y-%m-%d %H:%M"), hol)
        left = minutes
        while True:
            end = datetime.combine(t.date(), CLOSE)
            today = int((end - t).total_seconds() // 60)
            if left <= today:
                t += timedelta(minutes=left)
                break
            left -= today
            t = _next_open(end, hol)
        out.append(t.strftime("%Y-%m-%d %H:%M"))
    return out
`,
      explanation: md('The only hard part is the boundaries: `left <= today` (not `<`) keeps an exact finish at 17:00 on the same day, and normalising the start before counting makes "opened Saturday" and "opened at 18:30" fall out naturally. Walking per day is O(days), fine for SLAs; for huge spans you would jump whole weeks first.'),
      tests: [
        ex('Example', [['2024-03-04 10:00', 60], ['2024-03-04 16:30', 60], ['2024-03-08 16:00', 120], ['2024-03-09 12:00', 30]], []),
        hid('Exactly at close', [['2024-03-04 09:00', 480], ['2024-03-04 16:00', 60], ['2024-03-04 17:00', 0]], []),
        hid('Holidays and long spans', [['2024-12-23 15:00', 960], ['2024-12-24 08:00', 1]], ['2024-12-25', '2024-12-26']),
        hid('Night and weekend starts', [['2024-03-05 23:59', 1], ['2024-03-10 05:00', 0], ['2024-03-08 17:00', 481]], []),
      ],
    }),

    python({
      ...X,
      id: 'xp-bitemporal-lookup',
      title: 'What Did We Believe, and When? Bitemporal Lookups',
      topics: ['Data Wrangling', 'Intervals & Sessions'],
      patterns: ['Filter by knowledge time, then validity'],
      domains: ['Data warehousing'],
      summary: 'Answer "value at valid time V as known at time K" over corrections and retractions.',
      description: md(
        'Each record `[key, value, valid_from, valid_to, recorded_at]` states that `key` had `value` during `[valid_from, valid_to)` (`valid_to` NULL = forever), as recorded at `recorded_at`. Later recordings override earlier ones where their validity overlaps; a record with value `None` is a **retraction** for its range.',
        '',
        'For each query `[key, valid_at, known_at]` return the value believed at `known_at` for time `valid_at`: consider records recorded at or before `known_at` whose range contains `valid_at`; the latest `recorded_at` wins (ties: the later record in the list). Return `None` if nothing applies or the winner is a retraction.',
      ),
      hints: ['Two time axes: filter on recorded_at first, then on validity. Don’t merge intervals.'],
      signature: 'as_of(records: list[list], queries: list[list]) -> list',
      solution: code`def as_of(records: list[list], queries: list[list]) -> list:
    out = []
    for key, valid_at, known_at in queries:
        best = None
        for idx, (k, value, vf, vt, rec) in enumerate(records):
            if k == key and rec <= known_at and vf <= valid_at and (vt is None or valid_at < vt):
                if best is None or (rec, idx) >= (best[0], best[1]):
                    best = (rec, idx, value)
        out.append(best[2] if best else None)
    return out
`,
      explanation: md('Bitemporal data answers audit questions ("what did the report show last March?") by never overwriting: corrections are new facts with a later knowledge time. The lookup is short once the two axes are kept separate — the classic bug is choosing the latest *valid_from* instead of the latest *recorded_at*.'),
      tests: [
        ex('Example', [['px', 10, 0, null, 100], ['px', 12, 50, null, 200], ['px', 11, 0, 50, 300]], [['px', 60, 150], ['px', 60, 250], ['px', 10, 250], ['px', 10, 350]]),
        hid('Retraction', [['k', 'a', 0, 10, 1], ['k', null, 5, 10, 2]], [['k', 7, 1], ['k', 7, 2], ['k', 3, 2]]),
        hid('Before anything was known', [['z', 1, 0, null, 50]], [['z', 0, 49], ['z', 0, 50], ['y', 0, 99]]),
        hid('Same recording time, list order wins', [['q', 'first', 0, null, 5], ['q', 'second', 0, null, 5]], [['q', 1, 5]]),
      ],
    }),

    python({
      ...X,
      id: 'xp-trap-water-2d',
      title: 'Rain Trapped on a Height Map (2-D)',
      topics: ['Heaps', 'Graphs (BFS / DFS)', 'Matrices'],
      patterns: ['Min-heap flood from the boundary'],
      domains: ['Geospatial'],
      summary: 'Water held by a terrain grid — the 1-D two-pointer trick fails in 2-D.',
      description: md('`heights` is a grid of non-negative integers. After heavy rain, water collects where it cannot flow off the edge of the grid (flow is 4-directional). Return the total volume of trapped water.'),
      hints: ['Start a min-heap with all boundary cells; always expand from the lowest wall.', 'A neighbour lower than the current wall level fills up to that level.'],
      signature: 'trap_2d(heights: list[list[int]]) -> int',
      solution: code`import heapq

def trap_2d(heights: list[list[int]]) -> int:
    if not heights or not heights[0]:
        return 0
    R, C = len(heights), len(heights[0])
    seen = [[False] * C for _ in range(R)]
    heap = []
    for r in range(R):
        for c in range(C):
            if r in (0, R - 1) or c in (0, C - 1):
                heapq.heappush(heap, (heights[r][c], r, c))
                seen[r][c] = True
    water = 0
    while heap:
        level, r, c = heapq.heappop(heap)
        for nr, nc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
            if 0 <= nr < R and 0 <= nc < C and not seen[nr][nc]:
                seen[nr][nc] = True
                water += max(0, level - heights[nr][nc])
                heapq.heappush(heap, (max(level, heights[nr][nc]), nr, nc))
    return water
`,
      explanation: md('In 1-D the water level is min(max left, max right). In 2-D water escapes by the *lowest* route to the edge, so you flood inward from the boundary in increasing wall height (Dijkstra-like): the first time a cell is reached, the current wall is the lowest spill height around it. O(RC log RC).'),
      tests: [
        ex('Example', [[1, 4, 3, 1, 3, 2], [3, 2, 1, 3, 2, 4], [2, 3, 3, 2, 3, 1]]),
        hid('Bowl', [[3, 3, 3, 3, 3], [3, 2, 2, 2, 3], [3, 2, 1, 2, 3], [3, 2, 2, 2, 3], [3, 3, 3, 3, 3]]),
        hid('Leak in the wall', [[5, 5, 5], [5, 1, 5], [5, 2, 5]]),
        hid('Too small to hold water', [[1, 2], [3, 4]]),
        hid('Inner island', [[9, 9, 9, 9, 9], [9, 1, 1, 1, 9], [9, 1, 5, 1, 9], [9, 1, 1, 1, 9], [9, 9, 9, 9, 9]]),
      ],
    }),

    python({
      ...X,
      id: 'xp-event-sourced-accounts',
      title: 'Replay an Event-Sourced Ledger (Gaps, Duplicates, Conflicts)',
      topics: ['Streaming & State', 'Dicts & Sets', 'Error Handling'],
      patterns: ['Per-stream version buffer + idempotent apply'],
      domains: ['Fintech / Payments'],
      summary: 'Out-of-order versions buffer, exact duplicates are ignored, divergent duplicates corrupt the stream.',
      description: md(
        'Events `[stream, version, kind, amount]` arrive in any order. Per stream, versions must be applied as 1, 2, 3, … :',
        '',
        '- a version ahead of the next expected one is **buffered** until the gap fills;',
        '- a repeat of an already-applied or buffered version with **identical** content is ignored; with **different** content the stream becomes `corrupt` and nothing more is applied to it;',
        '- kinds: `opened` (must be version 1), `deposited`, `withdrawn` (rejected — but the version is still consumed — if it would make the balance negative), `closed`; an `opened` at any version but 1, any other kind at version 1, and any event before a successful `opened` or after `closed` is rejected (the version is still consumed).',
        '',
        'Return, per stream sorted by name, `{"state": "open" | "closed" | "corrupt" | "new", "balance": …, "applied": n, "rejected": n, "pending": [buffered versions, sorted]}` — `state` is `"new"` if `opened` was never applied.',
      ),
      hints: ['Keep per stream: next expected version, applied payloads by version, a buffer dict.', 'After applying one version, drain the buffer while it holds the next one.'],
      signature: 'replay(events: list[list]) -> dict',
      solution: code`def replay(events: list[list]) -> dict:
    streams = {}
    for stream, version, kind, amount in events:
        s = streams.setdefault(stream, {"next": 1, "seen": {}, "buffer": {}, "state": "new",
                                        "balance": 0, "applied": 0, "rejected": 0})
        if s["state"] == "corrupt":
            continue
        payload = (kind, amount)
        known = s["seen"].get(version, s["buffer"].get(version))
        if known is not None:
            if known != payload:
                s["state"] = "corrupt"
            continue
        if version < s["next"]:
            continue
        s["buffer"][version] = payload
        while s["next"] in s["buffer"]:
            v = s["next"]
            k, amt = s["buffer"].pop(v)
            s["seen"][v] = (k, amt)
            s["next"] += 1
            if s["state"] == "closed" or (v == 1) != (k == "opened") or (s["state"] == "new" and k != "opened"):
                s["rejected"] += 1
            elif k == "opened":
                s["state"] = "open"
                s["applied"] += 1
            elif k == "deposited":
                s["balance"] += amt
                s["applied"] += 1
            elif k == "withdrawn":
                if amt > s["balance"]:
                    s["rejected"] += 1
                else:
                    s["balance"] -= amt
                    s["applied"] += 1
            elif k == "closed":
                s["state"] = "closed"
                s["applied"] += 1
    return {
        name: {"state": s["state"], "balance": s["balance"], "applied": s["applied"],
               "rejected": s["rejected"], "pending": sorted(s["buffer"])}
        for name, s in sorted(streams.items())
    }
`,
      explanation: md('Event sourcing makes state a pure function of an ordered log, so delivery quirks have to be absorbed at the edge: buffering restores order, payload comparison turns redelivery into a no-op (idempotency), and a *different* payload for the same version is a real conflict that must stop the stream rather than silently pick a winner.'),
      tests: [
        ex('Example', [['a', 1, 'opened', 0], ['a', 3, 'withdrawn', 30], ['a', 2, 'deposited', 50], ['a', 4, 'withdrawn', 100], ['a', 5, 'closed', 0], ['a', 6, 'deposited', 5]]),
        hid('Duplicates and conflict', [['b', 1, 'opened', 0], ['b', 1, 'opened', 0], ['b', 2, 'deposited', 10], ['b', 2, 'deposited', 11], ['b', 3, 'deposited', 99]]),
        hid('Gap never filled', [['c', 1, 'opened', 0], ['c', 3, 'deposited', 5], ['c', 4, 'deposited', 5], ['c', 4, 'deposited', 5]]),
        hid('Not opened first', [['d', 1, 'deposited', 5], ['d', 2, 'opened', 0], ['e', 2, 'deposited', 1]]),
        hid('Conflict with a buffered version', [['f', 1, 'opened', 0], ['f', 3, 'deposited', 1], ['f', 3, 'withdrawn', 1], ['f', 2, 'deposited', 1]]),
      ],
    }),

    python({
      ...X,
      id: 'xp-consistent-hash-moves',
      title: 'Consistent Hashing: Who Moves When a Node Joins?',
      topics: ['Hash Maps & Counting', 'Binary Search'],
      patterns: ['Hash ring with virtual nodes + bisect'],
      domains: ['Distributed systems'],
      summary: 'Build a ring with virtual nodes, add a node, and prove only keys moving to it move.',
      description: md(
        'Hash with `int(md5(s.encode()).hexdigest(), 16)`. Each node `N` owns `vnodes` points `md5("N#0") … md5("N#{vnodes-1}")` on the ring; a key belongs to the first point **at or after** its hash (wrapping to the smallest point).',
        '',
        'Return `{"before": counts per node, "after": counts per node after adding new_node, "moved": number of keys whose owner changed, "moved_only_to_new": bool}` (count dicts sorted by node name, every node present even with 0).',
      ),
      hints: ['Sort the ring points once and use bisect_left to find the owner.', 'Compare owners key by key before and after.'],
      signature: 'ring_moves(keys: list[str], nodes: list[str], new_node: str, vnodes: int) -> dict',
      solution: code`import hashlib
from bisect import bisect_left

def _h(s):
    return int(hashlib.md5(s.encode()).hexdigest(), 16)

def _owners(keys, nodes, vnodes):
    ring = sorted((_h(f"{n}#{i}"), n) for n in nodes for i in range(vnodes))
    points = [p for p, _ in ring]
    owners = {}
    for k in keys:
        i = bisect_left(points, _h(k))
        owners[k] = ring[i % len(ring)][1]
    return owners

def ring_moves(keys: list[str], nodes: list[str], new_node: str, vnodes: int) -> dict:
    before = _owners(keys, nodes, vnodes)
    after = _owners(keys, nodes + [new_node], vnodes)
    count = lambda own, ns: {n: sum(1 for v in own.values() if v == n) for n in sorted(ns)}
    moved = [k for k in keys if before[k] != after[k]]
    return {
        "before": count(before, nodes),
        "after": count(after, nodes + [new_node]),
        "moved": len(moved),
        "moved_only_to_new": all(after[k] == new_node for k in moved),
    }
`,
      explanation: md('With modulo hashing, adding a node remaps almost every key; on a ring only the arcs the new node takes over change owner — about 1/(n+1) of the keys — and every moved key moves *to* the new node. Virtual nodes smooth out the load per physical node.'),
      tests: [
        ex('Example', Array.from({ length: 40 }, (_, i) => `user-${i}`), ['a', 'b', 'c'], 'd', 8),
        hid('Single node grows to two', Array.from({ length: 30 }, (_, i) => `k${i}`), ['solo'], 'duo', 4),
        hid('Many virtual nodes', Array.from({ length: 60 }, (_, i) => `order:${i}`), ['n1', 'n2', 'n3', 'n4'], 'n5', 32),
        hid('One virtual node each', Array.from({ length: 20 }, (_, i) => `x${i}`), ['p', 'q'], 'r', 1),
      ],
    }),

    python({
      ...X,
      id: 'xp-watermark-merge',
      title: 'Merge Event Streams Behind a Watermark',
      topics: ['Streaming & State', 'Heaps', 'Sorting'],
      patterns: ['Min-heap buffer released by a watermark'],
      domains: ['Event pipelines'],
      summary: 'Emit globally ordered events once every stream has moved past them; drop the late ones.',
      description: md(
        'Events `[stream, event_time, id]` arrive in the given order from `streams` (names listed up front). The watermark is `min over streams of (latest event_time seen from that stream) − lateness`; a stream that has sent nothing holds it at −∞.',
        '',
        'After each arrival: an event with `event_time <=` the current watermark (computed **before** this event updates its stream) is **late** and dropped; otherwise it is buffered, the watermark is updated, and every buffered event with `event_time <=` watermark is emitted in `(event_time, id)` order. At the end, flush the buffer in order.',
        '',
        'Return `[emitted_ids, dropped_ids]`.',
      ),
      hints: ['Keep a heap of (event_time, id); pop while the top is ≤ watermark.', 'Compute the watermark from per-stream maxima — one silent stream holds everything back.'],
      signature: 'merge_streams(streams: list[str], arrivals: list[list], lateness: int) -> list[list]',
      solution: code`import heapq

def merge_streams(streams: list[str], arrivals: list[list], lateness: int) -> list[list]:
    latest = {s: None for s in streams}

    def watermark():
        if any(v is None for v in latest.values()):
            return float("-inf")
        return min(latest.values()) - lateness

    heap, emitted, dropped = [], [], []
    for stream, t, eid in arrivals:
        if t <= watermark():
            dropped.append(eid)
            continue
        heapq.heappush(heap, (t, eid))
        latest[stream] = t if latest[stream] is None else max(latest[stream], t)
        wm = watermark()
        while heap and heap[0][0] <= wm:
            emitted.append(heapq.heappop(heap)[1])
    while heap:
        emitted.append(heapq.heappop(heap)[1])
    return [emitted, dropped]
`,
      explanation: md('A watermark is a promise: "no more events at or before this time". Taking the minimum across sources is what makes the promise true for the merged stream, and it is why one idle partition stalls a whole pipeline — the reason real systems add idleness timeouts.'),
      tests: [
        ex('Example', ['s1', 's2'], [['s1', 5, 'a'], ['s2', 3, 'b'], ['s1', 7, 'c'], ['s2', 8, 'd'], ['s1', 4, 'e'], ['s2', 9, 'f']], 0),
        hid('Silent stream holds everything', ['x', 'y'], [['x', 1, 'a'], ['x', 2, 'b'], ['x', 3, 'c']], 0),
        hid('Lateness allowance', ['p', 'q'], [['p', 10, 'a'], ['q', 10, 'b'], ['p', 20, 'c'], ['q', 20, 'd'], ['p', 12, 'e'], ['q', 14, 'f']], 5),
        hid('Ties ordered by id', ['m'], [['m', 5, 'z'], ['m', 5, 'a'], ['m', 6, 'k']], 1),
      ],
    }),

    python({
      ...X,
      id: 'xp-memo-unhashable-ttl',
      title: 'A Memoize Decorator That Gets Python’s Equality Right',
      topics: ['Closures & Decorators', 'Arguments & Scope', 'Hash Maps & Counting'],
      patterns: ['Canonical call keys via signature binding'],
      domains: ['Platform / Ops'],
      summary: 'Cache across list/dict args, keyword orders and defaults — but never confuse 1, 1.0 and True.',
      description: md(
        'Write `memoize(ttl, clock)`: a decorator caching results for `ttl` seconds according to `clock()`. Two calls share an entry when they **bind to the same arguments**: `f(1)`, `f(1, 2)` and `f(b=2, a=1)` are the same call if `b` defaults to 2. Arguments may be unhashable (lists, dicts, sets, nested). But `1`, `1.0` and `True` are equal in Python and must **not** share an entry, nor may `[1]` and `(1,)`.',
        '',
        'The driver decorates `lookup(a, b=2, *rest, **opts)` (which counts real executions) and runs `["call", args, kwargs]` / `["tick", seconds]` ops, returning each call’s result and the execution count.',
      ),
      hints: ['inspect.signature(f).bind(*args, **kwargs) then apply_defaults() normalises every spelling of the same call.', 'Freeze values recursively and tag them with their type: ("int", 1) ≠ ("bool", True).'],
      starter: code`import inspect

def memoize(ttl, clock):
    pass


# The tests call run(); don't change it.
def run(ops):
    now = [0]
    calls = [0]

    @memoize(ttl=10, clock=lambda: now[0])
    def lookup(a, b=2, *rest, **opts):
        calls[0] += 1
        return [repr(a), repr(b), repr(rest), sorted(opts)]

    out = []
    for op in ops:
        if op[0] == "tick":
            now[0] += op[1]
        else:
            args = [tuple(x[1]) if isinstance(x, list) and x[:1] == ["__tuple__"] else
                    (True if x == "__true__" else 1.0 if x == "__float1__" else x) for x in op[1]]
            out.append([lookup(*args, **op[2]), calls[0]])
    return out
`,
      signature: 'run(ops: list[list]) -> list',
      solution: code`import inspect
import functools

def _freeze(v):
    if isinstance(v, dict):
        return ("dict", tuple(sorted((_freeze(k), _freeze(x)) for k, x in v.items())))
    if isinstance(v, (set, frozenset)):
        return (type(v).__name__, tuple(sorted(_freeze(x) for x in v)))
    if isinstance(v, (list, tuple)):
        return (type(v).__name__, tuple(_freeze(x) for x in v))
    return (type(v).__name__, repr(v))

def memoize(ttl, clock):
    def deco(fn):
        sig = inspect.signature(fn)
        cache = {}

        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            bound = sig.bind(*args, **kwargs)
            bound.apply_defaults()
            key = _freeze(dict(bound.arguments))
            hit = cache.get(key)
            if hit and clock() - hit[0] < ttl:
                return hit[1]
            value = fn(*args, **kwargs)
            cache[key] = (clock(), value)
            return value

        return wrapper
    return deco


def run(ops):
    now = [0]
    calls = [0]

    @memoize(ttl=10, clock=lambda: now[0])
    def lookup(a, b=2, *rest, **opts):
        calls[0] += 1
        return [repr(a), repr(b), repr(rest), sorted(opts)]

    out = []
    for op in ops:
        if op[0] == "tick":
            now[0] += op[1]
        else:
            args = [tuple(x[1]) if isinstance(x, list) and x[:1] == ["__tuple__"] else
                    (True if x == "__true__" else 1.0 if x == "__float1__" else x) for x in op[1]]
            out.append([lookup(*args, **op[2]), calls[0]])
    return out
`,
      explanation: md('`functools.lru_cache` rejects unhashable arguments and treats `f(1)` and `f(a=1)` as different calls, yet `f(1)` and `f(True)` as the same. Binding to the signature canonicalises *how* a call was spelled, and type-tagged freezing makes the key reflect *what* was passed. Keys are built from `repr` inside type tags so `1` vs `1.0` stay distinct.'),
      tests: [
        ex('Example', [['call', [1], {}], ['call', [1, 2], {}], ['call', [], { b: 2, a: 1 }], ['call', [[1, 2]], {}], ['call', [[1, 2]], {}]]),
        hid('Equal but different types', [['call', [1], {}], ['call', ['__true__'], {}], ['call', ['__float1__'], {}], ['call', [['__tuple__', [1]]], {}], ['call', [[1]], {}]]),
        hid('TTL expiry', [['call', ['x'], {}], ['tick', 9], ['call', ['x'], {}], ['tick', 1], ['call', ['x'], {}], ['call', ['x'], {}]]),
        hid('Dicts, varargs and kwargs order', [['call', [{ z: 1, y: [2] }], { k: 1, j: 2 }], ['call', [{ y: [2], z: 1 }], { j: 2, k: 1 }], ['call', [1, 2, 3], {}], ['call', [1, 2, 3, 4], {}]]),
      ],
    }),

    python({
      ...X,
      id: 'xp-no-triple-booking',
      title: 'Allow Double Bookings, Never Triple',
      topics: ['Intervals & Sessions', 'OOP'],
      patterns: ['Track overlaps of overlaps'],
      domains: ['Scheduling'],
      summary: 'Accept a booking unless some moment would be covered three times.',
      description: md('Process `[start, end)` booking requests in order. Accept a booking unless accepting it would make any instant covered by **three** accepted bookings. Return a list of booleans.'),
      hints: ['Keep accepted bookings and, separately, the pairwise overlaps among them. A new booking fails iff it overlaps an existing overlap.'],
      signature: 'book_all(requests: list[list[int]]) -> list[bool]',
      solution: code`def book_all(requests: list[list[int]]) -> list[bool]:
    booked, doubles, out = [], [], []
    for s, e in requests:
        if any(s < de and ds < e for ds, de in doubles):
            out.append(False)
            continue
        for bs, be in booked:
            if s < be and bs < e:
                doubles.append((max(s, bs), min(e, be)))
        booked.append((s, e))
        out.append(True)
    return out
`,
      explanation: md('You never need to count coverage per instant: a triple overlap exists exactly when a new interval intersects an existing *double* region, and the double regions are just pairwise intersections. Half-open intervals make touching endpoints harmless. O(n²) worst case, ten lines.'),
      tests: [
        ex('Example', [[10, 20], [50, 60], [10, 40], [5, 15], [5, 10], [25, 55]]),
        hid('Touching edges are fine', [[0, 10], [0, 10], [10, 20], [10, 20], [9, 11]]),
        hid('Nested', [[0, 100], [10, 90], [20, 30], [95, 99], [91, 96]]),
        hid('Disjoint', [[1, 2], [3, 4], [5, 6]]),
      ],
    }),
  ],
};
