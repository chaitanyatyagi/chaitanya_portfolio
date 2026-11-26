// ---------------------------------------------------------------------------
// Data Modeling drill grading — the `model` engine's counterpart of
// harness.py. Used by the browser runner (Run), the grader's model sandbox
// (Submit) and server/scripts/{verify-problems,freeze-expected}.js, so every
// place grades identically. Pure functions, no dependencies, no AI.
//
// The learner's "code" is a JSON answer. The problem's `spec` holds what the
// learner sees (options, a schema, functional dependencies, a schedule…);
// each test names one `check` that reads the answer and returns a value:
//   • computable checks (normal forms, lossless join, serializability…)
//     return true when the learner's answer is correct for THEIR answer, so
//     any correct design passes — not just the reference one;
//   • answer-key checks (choice, flaw, numeric) return the learner's pick,
//     compared with the hidden expected value.
//
// payload = { track: 'model', spec, code, tests: [{ name, hidden, check, arg?, expected }] }
// result  = same shape as harness.py: [{ name, hidden, status, message, actual, stdout, ms }]
// ---------------------------------------------------------------------------

// ---- sets of attribute names ----------------------------------------------------

const S = (xs) => [...new Set(xs || [])].sort();
const has = (set, x) => set.includes(x);
const subset = (a, b) => a.every((x) => b.includes(x));
const same = (a, b) => a.length === b.length && subset(a, b);
const minus = (a, b) => a.filter((x) => !b.includes(x));
const fmt = (xs) => S(xs).join(', ') || '∅';
const fmtFd = ([l, r]) => `${fmt(l)} → ${fmt(r)}`;

// Every non-empty subset of `attrs` (attribute counts in drills stay ≤ 10).
function subsets(attrs) {
  const out = [];
  for (let m = 1; m < 1 << attrs.length; m++) out.push(attrs.filter((_, i) => m & (1 << i)));
  return out;
}

// FDs are [[lhs...], [rhs...]].
export function closure(x, fds) {
  let c = S(x);
  for (let changed = true; changed;) {
    changed = false;
    for (const [l, r] of fds) {
      if (subset(l, c) && !subset(r, c)) { c = S([...c, ...r]); changed = true; }
    }
  }
  return c;
}

const implies = (fds, [l, r]) => subset(r, closure(l, fds));
const superkey = (x, attrs, fds) => subset(attrs, closure(x, fds));

export function candidateKeys(attrs, fds) {
  const keys = [];
  for (const x of subsets(S(attrs)).sort((a, b) => a.length - b.length)) {
    if (keys.some((k) => subset(k, x))) continue;
    if (superkey(x, attrs, fds)) keys.push(x);
  }
  return keys;
}

// FDs that hold on a sub-relation: X → (X⁺ ∩ sub) − X for every X ⊆ sub.
function project(sub, fds) {
  const out = [];
  for (const x of subsets(S(sub))) {
    const y = minus(closure(x, fds).filter((a) => has(sub, a)), x);
    if (y.length) out.push([x, y]);
  }
  return out;
}

// The first FD that breaks BCNF / 3NF on `sub`, or null.
function bcnfViolation(sub, fds) {
  return project(sub, fds).find(([x]) => !superkey(x, sub, fds)) || null;
}
function nf3Violation(sub, fds) {
  const prime = new Set(candidateKeys(sub, project(sub, fds)).flat());
  for (const [x, y] of project(sub, fds)) {
    if (superkey(x, sub, fds)) continue;
    const bad = y.filter((a) => !prime.has(a));
    if (bad.length) return [x, bad];
  }
  return null;
}
function nf2Violation(sub, fds) {
  const keys = candidateKeys(sub, project(sub, fds));
  const prime = new Set(keys.flat());
  for (const k of keys) {
    for (const part of subsets(k).filter((p) => p.length < k.length)) {
      const bad = minus(closure(part, fds).filter((a) => has(sub, a) && !prime.has(a)), part);
      if (bad.length) return [part, bad];
    }
  }
  return null;
}
export function highestNormalForm(attrs, fds) {
  if (nf2Violation(attrs, fds)) return '1NF';
  if (nf3Violation(attrs, fds)) return '2NF';
  if (bcnfViolation(attrs, fds)) return '3NF';
  return 'BCNF';
}

// Chase test: is the decomposition a lossless join?
export function lossless(attrs, parts, fds) {
  const rows = parts.map((p, i) => Object.fromEntries(attrs.map((a) => [a, has(p, a) ? 'a' : `b${i}_${a}`])));
  const single = fds.flatMap(([l, r]) => r.map((a) => [l, a]));
  for (let changed = true; changed;) {
    changed = false;
    for (const [l, a] of single) {
      const groups = new Map();
      for (const row of rows) {
        const key = l.map((x) => row[x]).join('|');
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      for (const g of groups.values()) {
        if (g.length < 2) continue;
        const vals = g.map((row) => row[a]);
        const target = vals.includes('a') ? 'a' : vals.sort()[0];
        for (const row of g) if (row[a] !== target) { row[a] = target; changed = true; }
      }
    }
  }
  return rows.some((row) => attrs.every((a) => row[a] === 'a'));
}

// Is every FD enforceable inside a single relation of the decomposition?
export function unpreserved(parts, fds) {
  for (const [l, r] of fds) {
    let z = S(l);
    for (let changed = true; changed;) {
      changed = false;
      for (const p of parts) {
        const add = closure(z.filter((a) => has(p, a)), fds).filter((a) => has(p, a));
        if (!subset(add, z)) { z = S([...z, ...add]); changed = true; }
      }
    }
    if (!subset(r, z)) return [l, r];
  }
  return null;
}

// ---- answer readers ----------------------------------------------------------------

const fdList = (xs) => (Array.isArray(xs) ? xs : []).map((fd) => [S(fd?.[0]), S(fd?.[1])]).filter(([, r]) => r.length);
// Normalization drills list FDs directly; design cases phrase them as business rules.
const specFds = (spec) => fdList(spec.fds || (spec.rules || []).map((r) => r.fd));
// Attribute names that must be modeled (design cases also offer system columns
// — surrogate keys, valid_from / valid_to — that FDs don't mention).
const attrSpec = (spec) => (spec.attributes || []).map((a) => (typeof a === 'string' ? { name: a } : a));
const required = (spec) => S(attrSpec(spec).filter((a) => !a.system).map((a) => a.name));
const systemAttrs = (spec) => S(attrSpec(spec).filter((a) => a.system).map((a) => a.name));
const relations = (answer) => (Array.isArray(answer.relations) ? answer.relations : [])
  .map((r, i) => ({ name: r?.name || `R${i + 1}`, role: r?.role || 'table', attrs: S(r?.attrs), key: S(r?.key), unique: (Array.isArray(r?.unique) ? r.unique : []).map(S).filter((u) => u.length) }))
  .filter((r) => r.attrs.length);
// Relations restricted to the modeled (non-system) attributes, for FD-based checks.
const core = (spec, answer) => {
  const sys = systemAttrs(spec);
  return relations(answer).map((r) => ({ ...r, attrs: minus(r.attrs, sys), key: minus(r.key, sys) })).filter((r) => r.attrs.length);
};
const nameOf = (r) => `${r.name}(${fmt(r.attrs)})`;

// ---- checks: (spec, answer, arg) → [value, message when wrong] ------------------

const FD_CHECKS = {
  closure_correct: (spec, a) => {
    const want = closure(spec.of, specFds(spec));
    return [same(S(a.closure), want), `Not quite — recompute ${fmt(spec.of)}⁺ by applying every FD until nothing changes.`];
  },
  keys_correct: (spec, a) => {
    const want = candidateKeys(spec.attributes, specFds(spec));
    const got = (Array.isArray(a.keys) ? a.keys : []).map(S).filter((k) => k.length);
    const missing = want.filter((k) => !got.some((g) => same(g, k)));
    const wrong = got.filter((g) => !want.some((k) => same(g, k)));
    if (!missing.length && !wrong.length) return [true, ''];
    if (wrong.length) {
      const g = wrong[0];
      const why = superkey(g, spec.attributes, specFds(spec)) ? 'is a superkey but not minimal' : 'does not determine every attribute';
      return [false, `{${fmt(g)}} ${why}.`];
    }
    return [false, `You're missing ${missing.length} candidate key${missing.length > 1 ? 's' : ''}.`];
  },
  nf_correct: (spec, a) => [a.nf === highestNormalForm(spec.attributes, specFds(spec)), 'That is not the highest normal form this relation satisfies.'],
  covers_attributes: (spec, a) => {
    const rs = relations(a);
    const all = S(rs.flatMap((r) => r.attrs));
    const missing = minus(required(spec), all);
    const extra = minus(all, [...required(spec), ...systemAttrs(spec)]);
    if (!rs.length) return [false, 'Add at least one relation.'];
    if (extra.length) return [false, `Unknown attribute${extra.length > 1 ? 's' : ''}: ${fmt(extra)}.`];
    return [!missing.length, spec.format === 'design' ? `Not in any table yet: ${fmt(missing)}.` : `Attributes lost in the decomposition: ${fmt(missing)}.`];
  },
  lossless: (spec, a) => {
    const rs = core(spec, a);
    return [rs.length > 0 && lossless(required(spec), rs.map((r) => r.attrs), specFds(spec)),
      'Joining your relations back can create rows that were never in the original (lossy join). Make sure the shared attributes are a key of one side.'];
  },
  in_target_nf: (spec, a) => {
    const fds = specFds(spec);
    for (const r of core(spec, a)) {
      const v = spec.target === 'BCNF' ? bcnfViolation(r.attrs, fds) : nf3Violation(r.attrs, fds);
      if (v) return [false, `${nameOf(r)} is not in ${spec.target}: ${fmtFd(v)} and ${fmt(v[0])} is not a key there.`];
    }
    return [relations(a).length > 0, 'Add your relations.'];
  },
  preserves_fds: (spec, a) => {
    const lost = unpreserved(core(spec, a).map((r) => r.attrs), specFds(spec));
    return [!lost && relations(a).length > 0, lost ? `${fmtFd(lost)} can no longer be checked within a single relation.` : 'Add your relations.'];
  },
  keys_declared: (spec, a) => {
    const fds = specFds(spec);
    for (const r of core(spec, a)) {
      const keys = candidateKeys(r.attrs, project(r.attrs, fds));
      if (!keys.some((k) => same(k, r.key))) {
        return [false, r.key.length ? `{${fmt(r.key)}} is not a candidate key of ${nameOf(r)}.` : `Mark the primary key of ${nameOf(r)}.`];
      }
    }
    return [relations(a).length > 0, 'Add your relations.'];
  },
  no_subsumed: (spec, a) => {
    const rs = relations(a);
    for (const r of rs) {
      const big = rs.find((o) => o !== r && subset(r.attrs, o.attrs));
      if (big) return [false, `${nameOf(r)} is contained in ${nameOf(big)} — drop it.`];
    }
    return [rs.length > 0, 'Add your relations.'];
  },
  cover_equivalent: (spec, a) => {
    const f = specFds(spec);
    const g = fdList(a.fds);
    const notImplied = g.find((fd) => !implies(f, fd));
    if (notImplied) return [false, `${fmtFd(notImplied)} does not follow from the original FDs.`];
    const lost = f.find((fd) => !implies(g, fd));
    return [Boolean(g.length) && !lost, lost ? `Your cover no longer implies ${fmtFd(lost)}.` : 'Add your dependencies.'];
  },
  cover_minimal: (spec, a) => {
    const g = fdList(a.fds);
    if (!g.length) return [false, 'Add your dependencies.'];
    const multi = g.find(([, r]) => r.length > 1);
    if (multi) return [false, `Split ${fmtFd(multi)}: a minimal cover has one attribute on each right-hand side.`];
    for (const [i, [l, r]] of g.entries()) {
      for (const b of l) {
        if (l.length > 1 && subset(r, closure(minus(l, [b]), g))) return [false, `${b} is extraneous in ${fmtFd([l, r])}.`];
      }
      if (implies(g.filter((_, j) => j !== i), [l, r])) return [false, `${fmtFd([l, r])} is redundant — the others already imply it.`];
    }
    return [true, ''];
  },
};

// ---- design cases (canvas) ----------------------------------------------------------
// Tables join when one contains the other's (non-empty) key — a foreign key.
const joins = (x, y) => (y.key.length && subset(y.key, x.attrs)) || (x.key.length && subset(x.key, y.attrs));
function connected(rs) {
  const seen = new Set([0]);
  for (let grew = true; grew;) {
    grew = false;
    rs.forEach((r, i) => {
      if (!seen.has(i) && [...seen].some((j) => joins(r, rs[j]))) { seen.add(i); grew = true; }
    });
  }
  return seen.size === rs.length;
}
// Fewest joins needed to bring `attrs` together, or null if impossible.
function joinsNeeded(rs, attrs) {
  let best = null;
  for (let m = 1; m < 1 << rs.length; m++) {
    const pick = rs.filter((_, i) => m & (1 << i));
    if (best !== null && pick.length - 1 >= best) continue;
    if (!subset(attrs, S(pick.flatMap((r) => r.attrs)))) continue;
    if (connected(pick)) best = pick.length - 1;
  }
  return best;
}

const DESIGN_CHECKS = {
  ...FD_CHECKS,
  // Design cases hold independent facts (an order's lines and its payments),
  // so the universal-relation chase doesn't apply. What matters: tables that
  // share columns join on a key of one side (else the join invents rows), and
  // nothing floats unconnected.
  joins_lossless: (spec, a) => {
    const rs = core(spec, a);
    if (!rs.length) return [false, 'Add your tables.'];
    const fds = specFds(spec);
    const keysOf = rs.map((r) => candidateKeys(r.attrs, project(r.attrs, fds)));
    for (const [i, x] of rs.entries()) {
      for (const [j, y] of rs.entries()) {
        if (j <= i) continue;
        const shared = x.attrs.filter((c) => has(y.attrs, c));
        if (!shared.length) continue;
        // Fine when the shared columns identify a row of one side (a foreign
        // key), or contain the key of a common parent (siblings such as an
        // order's lines and its payments).
        const ok = superkey(shared, x.attrs, fds) || superkey(shared, y.attrs, fds)
          || keysOf.some((ks) => ks.some((k) => subset(k, shared)));
        if (!ok) return [false, `${x.name} and ${y.name} share {${fmt(shared)}}, which identifies nothing — joining them invents rows.`];
      }
    }
    // Every table reachable from the first through key joins.
    const seen = new Set([0]);
    for (let grew = true; grew;) {
      grew = false;
      rs.forEach((r, i) => {
        if (seen.has(i)) return;
        const linked = [...seen].some((j) => keysOf[i].some((k) => subset(k, rs[j].attrs)) || keysOf[j].some((k) => subset(k, r.attrs)));
        if (linked) { seen.add(i); grew = true; }
      });
    }
    const lonely = rs.find((_, i) => !seen.has(i));
    return [!lonely, lonely ? `${lonely.name} isn’t connected to the other tables by a key.` : ''];
  },
  constraints_enforced: (spec, a) => {
    const rs = relations(a);
    for (const c of spec.constraints || []) {
      const ok = rs.some((r) => subset(c.attrs, r.attrs) && [r.key, ...r.unique].some((k) => k.length && subset(k, c.attrs)));
      if (!ok) return [false, `Nothing in your design stops this: “${c.text}” Some table needs a primary key or UNIQUE constraint on {${fmt(c.attrs)}}.`];
    }
    return [rs.length > 0, 'Add your tables.'];
  },
  queries_answerable: (spec, a) => {
    const rs = relations(a);
    for (const q of spec.queries || []) {
      const n = joinsNeeded(rs, S(q.attrs));
      if (n === null) {
        const missing = minus(q.attrs, S(rs.flatMap((r) => r.attrs)));
        return [false, missing.length ? `“${q.text}” needs ${fmt(missing)}, which no table holds.` : `“${q.text}” can’t be answered — the tables holding its columns aren’t connected by keys.`];
      }
      if (n > q.maxJoins) return [false, `“${q.text}” needs ${n} joins in your design; the budget is ${q.maxJoins}.`];
    }
    return [rs.length > 0, 'Add your tables.'];
  },
  star_fact: (spec, a) => {
    const rs = relations(a);
    const facts = rs.filter((r) => r.role === 'fact');
    if (!facts.length) return [false, 'Mark the fact table(s).'];
    const keyless = facts.find((f) => !f.key.length);
    if (keyless) return [false, `Declare the grain of ${keyless.name}: mark its key columns.`];
    const missing = (spec.measures || []).filter((m) => !facts.some((f) => has(f.attrs, m)));
    if (missing.length) return [false, `Measures belong in a fact table: ${fmt(missing)}.`];
    const stray = rs.find((r) => r.role !== 'fact' && (spec.measures || []).some((m) => has(r.attrs, m)));
    return [!stray, stray ? `${stray.name} holds a measure — measures live only in fact tables.` : ''];
  },
  star_grain: (spec, a) => {
    const facts = relations(a).filter((r) => r.role === 'fact');
    if (!facts.length) return [false, 'Mark the fact table(s).'];
    const fds = specFds(spec);
    for (const f of facts) {
      const grain = minus(f.key, systemAttrs(spec));
      for (const m of (spec.measures || []).filter((x) => has(f.attrs, x))) {
        if (!has(closure(grain, fds), m)) return [false, `In ${f.name}, one row at grain {${fmt(grain)}} doesn’t have a single ${m} — the grain is too coarse.`];
        const part = subsets(grain).find((x) => x.length < grain.length && has(closure(x, fds), m));
        if (part) return [false, `${m} depends only on {${fmt(part)}}: at ${f.name}’s grain {${fmt(grain)}} it repeats on every row and SUM double-counts (fan-out).`];
      }
    }
    return [true, ''];
  },
  star_dims: (spec, a) => {
    const rs = relations(a);
    const facts = rs.filter((r) => r.role === 'fact');
    if (!facts.length) return [false, 'Mark the fact table(s).'];
    for (const d of rs.filter((r) => r.role !== 'fact')) {
      if (!d.key.length) return [false, `Mark the key of ${d.name}.`];
      if (!facts.some((f) => subset(d.key, f.attrs))) return [false, `${d.name} isn’t joined to a fact — a fact needs ${fmt(d.key)} as a foreign key (star schema: dimensions are one join away).`];
      if (d.role === 'scd2') {
        const sk = d.key.length === 1 && has(systemAttrs(spec), d.key[0]) && /_sk$/.test(d.key[0]);
        if (!sk) return [false, `${d.name} keeps history (SCD2): its key must be a surrogate key (…_sk), one per version.`];
        if (!has(d.attrs, 'valid_from') || !has(d.attrs, 'valid_to')) return [false, `${d.name} keeps history: add valid_from and valid_to.`];
      } else if (!subset(minus(d.attrs, systemAttrs(spec)), closure(minus(d.key, systemAttrs(spec)), specFds(spec)))) {
        return [false, `In ${d.name}, {${fmt(d.key)}} doesn’t determine every column — split it or pick another key.`];
      }
    }
    return [true, ''];
  },
  star_history: (spec, a) => {
    const rs = relations(a);
    for (const h of spec.history || []) {
      const home = rs.find((r) => has(r.attrs, h));
      if (!home || home.role !== 'scd2') return [false, `History of ${h} must be kept: put it in a dimension marked SCD2.`];
    }
    return [true, ''];
  },
};

// Schedules: ops are [txn, 'R' | 'W', item] or [txn, 'C' | 'A'].
export function precedence(ops) {
  const edges = new Set();
  ops.forEach(([ti, op, x], i) => {
    if (op !== 'R' && op !== 'W') return;
    for (const [tj, op2, y] of ops.slice(i + 1)) {
      if (tj !== ti && y === x && (op === 'W' || op2 === 'W')) edges.add(`${ti}>${tj}`);
    }
  });
  return [...edges].map((e) => e.split('>'));
}
function topoOrder(txns, edges) {
  const indeg = Object.fromEntries(txns.map((t) => [t, 0]));
  edges.forEach(([, b]) => { indeg[b] += 1; });
  const order = [];
  const ready = txns.filter((t) => !indeg[t]);
  while (ready.length) {
    const t = ready.shift();
    order.push(t);
    edges.filter(([a]) => a === t).forEach(([, b]) => { indeg[b] -= 1; if (!indeg[b]) ready.push(b); });
  }
  return order.length === txns.length ? order : null;
}
export function recoverability(ops) {
  let recoverable = true;
  let cascadeless = true;
  let strict = true;
  const done = new Map(); // txn → index of commit/abort
  ops.forEach(([t, op], i) => { if (op === 'C' || op === 'A') done.set(t, i); });
  const finished = (t, i) => done.has(t) && done.get(t) < i;
  const lastWriter = {};
  const readsFrom = [];
  ops.forEach(([t, op, x], i) => {
    if (op !== 'R' && op !== 'W') return;
    const w = lastWriter[x];
    if (w && w.t !== t && !finished(w.t, i)) {
      strict = false;
      if (op === 'R') { cascadeless = false; readsFrom.push([w.t, t]); }
    }
    if (op === 'W') lastWriter[x] = { t, i };
  });
  for (const [writer, reader] of readsFrom) {
    const commit = (t) => ops.findIndex(([u, op]) => u === t && op === 'C');
    if (commit(reader) !== -1 && (commit(writer) === -1 || commit(writer) > commit(reader))) recoverable = false;
  }
  return { recoverable, cascadeless, strict };
}
const txnsOf = (spec) => spec.transactions || S(spec.ops.map(([t]) => t));

const SCHEDULE_CHECKS = {
  graph: (spec, a) => {
    const want = precedence(spec.ops).map(([x, y]) => `${x}>${y}`);
    const got = [...new Set((Array.isArray(a.edges) ? a.edges : []).map(([x, y]) => `${x}>${y}`))];
    const extra = got.find((e) => !want.includes(e));
    if (extra) { const [x, y] = extra.split('>'); return [false, `${x} → ${y} isn’t forced by any conflicting pair of operations.`]; }
    const missing = want.filter((e) => !got.includes(e)).length;
    return [!missing, `You’re missing ${missing} conflict edge${missing > 1 ? 's' : ''}.`];
  },
  verdict: (spec, a) => {
    const truth = topoOrder(txnsOf(spec), precedence(spec.ops)) !== null;
    return [a.serializable === truth, truth ? 'Look again — the precedence graph has no cycle.' : 'Look for a cycle in the precedence graph.'];
  },
  order: (spec, a) => {
    const txns = txnsOf(spec);
    const edges = precedence(spec.ops);
    if (topoOrder(txns, edges) === null) return [!a.order || !a.order.length, 'A schedule with a cycle has no equivalent serial order — leave the order empty.'];
    const order = Array.isArray(a.order) ? a.order : [];
    if (!same(S(order), S(txns)) || order.length !== txns.length) return [false, 'Give every transaction exactly once.'];
    const bad = edges.find(([x, y]) => order.indexOf(x) > order.indexOf(y));
    return [!bad, bad ? `A conflict forces ${bad[0]} before ${bad[1]}.` : ''];
  },
  recoverable: (spec, a) => [a.recoverable === recoverability(spec.ops).recoverable, 'Check who reads uncommitted data, and the order of the commits.'],
  cascadeless: (spec, a) => [a.cascadeless === recoverability(spec.ops).cascadeless, 'Check whether any read sees a write that is not yet committed.'],
  strict: (spec, a) => [a.strict === recoverability(spec.ops).strict, 'Check whether any read or write touches an item another uncommitted transaction wrote.'],
};

// Answer-key formats: the value is the learner's normalised pick.
const pick = (v) => (Array.isArray(v) ? S(v) : v ?? null);
const KEY_CHECKS = {
  choice: {
    choice: (spec, a) => [pick(a.choice), spec.multi ? 'Not the right set of options.' : 'Not the best option.'],
    reason: (spec, a) => [a.reason ?? null, 'That is not the reason that decides it.'],
  },
  flaw: {
    targets: (spec, a) => [S(a.targets), 'Those are not the elements that cause the problem.'],
    fix: (spec, a) => [a.fix ?? null, 'That fix would not remove the problem.'],
  },
  numeric: {
    field: (spec, a, id) => {
      const v = a.values?.[id];
      return [typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : null, `Check your ${spec.fields?.find((f) => f.id === id)?.label || id}.`];
    },
  },
};

// =====================================================================================
// Canvas documents — the four Data Modeling answer types
//   schema     relational design (tables, columns, PK / FK / UNIQUE / NOT NULL, indexes)
//   warehouse  dimensional design (facts, dimensions, SCD2) on the same canvas
//   nosql      key design (partition / sort keys, secondary indexes) for access patterns
//   board      internals: draw a graph (precedence, wait-for) and fill the board's fields
//
// The learner owns the schema: any table and column names, any types, extra
// columns (surrogate ids, audit fields). Each column may be LINKED to one of the
// brief's data points ("this column stores the show's start time"); that link is
// all the grader needs. Unlinked columns become synthetic attributes, so
// surrogate keys behave correctly: a surrogate id determines its row, a UNIQUE
// business key determines the surrogate, and a foreign key carries the
// referenced column's attribute into the child table.
// =====================================================================================

const SYSTEM_PURPOSE = { '#sk': 'surrogate key', '#from': 'valid from', '#to': 'valid to', '#current': 'is current', '#loaded': 'load time' };

function readDoc(spec, answer) {
  const ents = (Array.isArray(answer.entities) ? answer.entities : []).filter((e) => e && Array.isArray(e.columns));
  const byId = new Map(ents.map((e) => [e.id, e]));
  const label = Object.fromEntries((spec.data || []).map((d) => [d.id, d.label || d.id]));
  // Attribute stored by a column: its linked data point, the attribute of the
  // column it references (foreign key), or a synthetic name of its own.
  const attrOf = (e, c, depth = 0) => {
    if (c.data && !String(c.data).startsWith('#')) return c.data;
    if (c.ref && depth < 8) {
      const t = byId.get(c.ref.entity);
      const tc = t?.columns.find((x) => x.id === c.ref.column);
      if (tc) return attrOf(t, tc, depth + 1);
    }
    return `@${e.name || e.id}.${c.name || c.id}`;
  };
  const rels = ents.map((e) => {
    const cols = e.columns.map((c) => ({ ...c, attr: attrOf(e, c) }));
    const ofCols = (ids) => S(cols.filter((c) => (ids || []).includes(c.id)).map((c) => c.attr));
    // Column order matters for index matching, so keep declared sequences too.
    const seqOf = (ids) => (ids || []).map((id) => cols.find((c) => c.id === id)?.attr).filter(Boolean);
    const uniqueSeqs = [
      ...(Array.isArray(e.uniques) ? e.uniques : []).map(seqOf),
      ...cols.filter((c) => c.uq).map((c) => [c.attr]),
    ].filter((u) => u.length);
    const uniques = [
      ...(Array.isArray(e.uniques) ? e.uniques : []).map(ofCols),
      ...cols.filter((c) => c.uq).map((c) => [c.attr]),
    ].filter((u) => u.length);
    return {
      e, id: e.id, name: e.name || 'unnamed', kind: e.kind || 'table', cols,
      attrs: S(cols.map((c) => c.attr)),
      key: S(cols.filter((c) => c.pk).map((c) => c.attr)),
      keySeq: cols.filter((c) => c.pk).map((c) => c.attr),
      uniques,
      uniqueSeqs,
      indexes: (Array.isArray(e.indexes) ? e.indexes : []).map((ix) => (ix.cols || []).map((id) => cols.find((c) => c.id === id)?.attr).filter(Boolean)),
      colName: (attr) => cols.find((c) => c.attr === attr)?.name || label[attr] || attr,
    };
  });
  // Dependencies: the brief's rules, plus what surrogate keys mean.
  const fds = specFds(spec);
  for (const r of rels) {
    const synthetic = r.key.length === 1 && r.key[0].startsWith('@');
    if (synthetic) {
      fds.push([r.key, minus(r.attrs, r.key)]);
      for (const u of r.uniques) fds.push([u, r.key]);
    }
  }
  const fks = [];
  for (const r of rels) {
    const groups = new Map();
    for (const c of r.cols.filter((x) => x.ref)) {
      if (!groups.has(c.ref.entity)) groups.set(c.ref.entity, []);
      groups.get(c.ref.entity).push(c);
    }
    for (const [target, cs] of groups) fks.push({ from: r, to: rels.find((x) => x.id === target), cols: cs });
  }
  return { rels, fds, fks, label, byId };
}

const lbl = (doc, ids) => ids.map((i) => doc.label[i] || i).join(', ');
const relLinks = (doc) => doc.fks.filter((f) => f.to).map((f) => [f.from, f.to]);

// Fewest foreign-key joins that bring the data points `need` together.
function fkJoinsNeeded(doc, need) {
  const rs = doc.rels;
  const links = relLinks(doc);
  let best = null;
  if (rs.length > 14) return null;
  for (let m = 1; m < 1 << rs.length; m++) {
    const pick = rs.filter((_, i) => m & (1 << i));
    if (best !== null && pick.length - 1 >= best) continue;
    if (!subset(need, S(pick.flatMap((r) => r.attrs)))) continue;
    const seen = new Set([pick[0]]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [a, b] of links) {
        if (pick.includes(a) && pick.includes(b) && (seen.has(a) !== seen.has(b))) { seen.add(a); seen.add(b); grew = true; }
      }
    }
    if (seen.size === pick.length) best = pick.length - 1;
  }
  return best;
}

// Normal-form violation in one table: exact (all projected dependencies) for
// up to 12 columns, else checked on the brief's left-hand sides.
function tableViolation(r, fds, target) {
  const attrs = r.attrs;
  const sk = (x) => superkey(x, attrs, fds);
  const lhs = attrs.length <= 12 ? subsets(attrs) : [...fds.map(([l]) => l).filter((l) => subset(l, attrs)), ...r.uniques];
  const prime = target === '3NF'
    ? new Set((attrs.length <= 12 ? candidateKeys(attrs, project(attrs, fds)) : [r.key, ...r.uniques]).flat())
    : null;
  for (const x of lhs) {
    if (sk(x)) continue;
    const y = minus(closure(x, fds).filter((a) => has(attrs, a)), x).filter((a) => !prime || !prime.has(a));
    if (y.length) return [x, y];
  }
  return null;
}

const COMMON_CANVAS = {
  modeled: (spec, a) => {
    const doc = readDoc(spec, a);
    if (!doc.rels.length) return [false, 'Add your tables to the canvas.'];
    const stored = new Set(doc.rels.flatMap((r) => r.cols.filter((c) => c.data && !c.ref).map((c) => c.data)));
    const missing = (spec.data || []).filter((d) => !d.optional && !stored.has(d.id));
    return [!missing.length, `Not stored anywhere yet: ${missing.slice(0, 6).map((d) => d.label).join(', ')}${missing.length > 6 ? ` and ${missing.length - 6} more` : ''}. Link a column to each data point.`];
  },
  stored_once: (spec, a) => {
    const doc = readDoc(spec, a);
    const seen = {};
    for (const r of doc.rels) {
      // A fact's grain columns (degenerate dimensions such as an order number)
      // legitimately appear in several facts.
      for (const c of r.cols.filter((x) => x.data && !x.ref && !String(x.data).startsWith('#') && !(r.kind === 'fact' && x.pk))) {
        if (seen[c.data] && seen[c.data] !== r.name) {
          return [false, `${doc.label[c.data] || c.data} is stored in both ${seen[c.data]} and ${r.name}. Keep one copy and reference it with a foreign key.`];
        }
        seen[c.data] = r.name;
      }
    }
    return [doc.rels.length > 0, 'Add your tables to the canvas.'];
  },
  foreign_keys_valid: (spec, a) => {
    const doc = readDoc(spec, a);
    for (const f of doc.fks) {
      if (!f.to) return [false, `${f.from.name} references a table that no longer exists.`];
      const target = S(f.cols.map((c) => c.ref.column));
      const keyCols = S(f.to.cols.filter((c) => c.pk).map((c) => c.id));
      const uniqueSets = [...(f.to.e.uniques || []).map(S), ...f.to.cols.filter((c) => c.uq).map((c) => [c.id])];
      if (!same(target, keyCols) && !uniqueSets.some((u) => same(u, target))) {
        return [false, `${f.from.name} → ${f.to.name}: a foreign key must point at ${f.to.name}’s whole primary key (or a UNIQUE column set).`];
      }
    }
    return [doc.rels.length > 0, 'Add your tables to the canvas.'];
  },
  connected: (spec, a) => {
    const doc = readDoc(spec, a);
    if (!doc.rels.length) return [false, 'Add your tables to the canvas.'];
    const links = relLinks(doc);
    const seen = new Set([doc.rels[0]]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [x, y] of links) if (seen.has(x) !== seen.has(y)) { seen.add(x); seen.add(y); grew = true; }
    }
    const lonely = doc.rels.find((r) => !seen.has(r));
    return [!lonely, lonely ? `${lonely.name} isn’t connected to the rest by a foreign key.` : ''];
  },
  queries_served: (spec, a) => {
    const doc = readDoc(spec, a);
    for (const q of spec.queries || []) {
      const n = fkJoinsNeeded(doc, S(q.needs));
      if (n === null) return [false, `“${q.text}” can’t be answered: its data isn’t reachable through foreign keys.`];
      if (n > q.maxJoins) return [false, `“${q.text}” needs ${n} joins in your design; the budget is ${q.maxJoins}.`];
    }
    return [doc.rels.length > 0, 'Add your tables to the canvas.'];
  },
};

const SCHEMA_CHECKS = {
  ...COMMON_CANVAS,
  primary_keys: (spec, a) => {
    const doc = readDoc(spec, a);
    for (const r of doc.rels) {
      if (!r.key.length) return [false, `${r.name} has no primary key.`];
      if (!superkey(r.key, r.attrs, doc.fds)) return [false, `${r.name}: (${r.key.map(r.colName).join(', ')}) doesn’t identify a row — two rows could share it.`];
      const smaller = r.key.length > 1 && subsets(r.key).find((x) => x.length < r.key.length && superkey(x, r.attrs, doc.fds));
      if (smaller) return [false, `${r.name}: the primary key is wider than needed — (${smaller.map(r.colName).join(', ')}) already identifies a row.`];
    }
    return [doc.rels.length > 0, 'Add your tables to the canvas.'];
  },
  normal_form: (spec, a) => {
    const doc = readDoc(spec, a);
    for (const r of doc.rels) {
      const v = tableViolation(r, doc.fds, spec.target);
      if (v) return [false, `${r.name} isn’t in ${spec.target}: (${v[0].map(r.colName).join(', ')}) determines ${v[1].map(r.colName).join(', ')} but doesn’t identify a row. Move that dependency to its own table (or make the determinant UNIQUE if it really is a key).`];
    }
    return [doc.rels.length > 0, 'Add your tables to the canvas.'];
  },
  never_happens: (spec, a) => {
    const doc = readDoc(spec, a);
    for (const n of spec.never || []) {
      const u = S(n.unique);
      // Only what the database guarantees may prove the rule: declared keys and
      // UNIQUE constraints (each determines its table's row). The brief's own
      // rule "U → …" is the thing to enforce, so it can't be used as proof.
      const guaranteed = doc.rels.flatMap((r) => [r.key, ...r.uniques].filter((k) => k.length).map((k) => [k, r.attrs]));
      const ok = doc.rels.some((r) => [r.key, ...r.uniques].some((x) => x.length && subset(x, r.attrs)
        && subset(x, closure(u, guaranteed)) && subset(u, closure(x, doc.fds))));
      if (!ok) return [false, `Nothing in your schema prevents this: “${n.text}” Enforce it with a primary key or UNIQUE constraint.`];
    }
    return [doc.rels.length > 0, 'Add your tables to the canvas.'];
  },
  indexes_cover: (spec, a) => {
    const doc = readDoc(spec, a);
    for (const q of (spec.queries || []).filter((x) => x.filter)) {
      const home = doc.rels.find((r) => subset(q.filter, r.attrs) && (!q.sort || has(r.attrs, q.sort)));
      if (!home) return [false, `“${q.text}”: no single table holds ${lbl(doc, q.filter)}${q.sort ? ` and ${lbl(doc, [q.sort])}` : ''} to index.`];
      const want = q.filter.length;
      const ok = [home.keySeq, ...home.uniqueSeqs, ...home.indexes].some((ix) => {
        const seq = Array.isArray(ix) ? ix : [];
        const lead = seq.slice(0, want);
        return lead.length === want && same(S(lead), S(q.filter)) && (!q.sort || seq[want] === q.sort);
      });
      if (!ok) return [false, `“${q.text}” has no matching index on ${home.name}: lead with ${lbl(doc, q.filter)}${q.sort ? `, then ${lbl(doc, [q.sort])}` : ''}.`];
    }
    return [doc.rels.length > 0, 'Add your tables to the canvas.'];
  },
};
// Composite keys are compared as sets above; index order matters, so keep the
// declared column order for indexes (readDoc keeps it).

const WAREHOUSE_CHECKS = {
  ...COMMON_CANVAS,
  facts_and_measures: (spec, a) => {
    const doc = readDoc(spec, a);
    const facts = doc.rels.filter((r) => r.kind === 'fact');
    if (!facts.length) return [false, 'Mark your fact table(s) — select a table and set its kind to Fact.'];
    const measures = (spec.data || []).filter((d) => d.measure).map((d) => d.id);
    const missing = measures.filter((m) => !facts.some((f) => has(f.attrs, m)));
    if (missing.length) return [false, `Measures belong in a fact table: ${lbl(doc, missing)}.`];
    const stray = doc.rels.find((r) => r.kind !== 'fact' && measures.some((m) => has(r.attrs, m)));
    return [!stray, stray ? `${stray.name} holds a measure — measures live only in facts.` : ''];
  },
  grain: (spec, a) => {
    const doc = readDoc(spec, a);
    const measures = (spec.data || []).filter((d) => d.measure).map((d) => d.id);
    for (const f of doc.rels.filter((r) => r.kind === 'fact')) {
      if (!f.key.length) return [false, `Declare ${f.name}’s grain: make its grain columns the primary key.`];
      if (f.key.length === 1 && f.key[0].startsWith('@') && !f.cols.find((c) => c.attr === f.key[0])?.ref) {
        return [false, `${f.name}’s key is a meaningless surrogate. A fact’s key states its grain — use the business columns (or dimension keys) that identify one row.`];
      }
      for (const m of measures.filter((x) => has(f.attrs, x))) {
        if (!has(closure(f.key, doc.fds), m)) return [false, `In ${f.name}, one row at this grain doesn’t have a single ${doc.label[m]} — the grain is too coarse.`];
        const part = subsets(f.key).find((x) => x.length < f.key.length && has(closure(x, doc.fds), m));
        if (part) return [false, `${doc.label[m]} depends only on ${part.map(f.colName).join(', ')}: at ${f.name}’s grain it repeats on every row and SUM double-counts (fan-out).`];
      }
    }
    return [doc.rels.length > 0, 'Add your tables to the canvas.'];
  },
  dimensions: (spec, a) => {
    const doc = readDoc(spec, a);
    const facts = doc.rels.filter((r) => r.kind === 'fact');
    for (const d of doc.rels.filter((r) => r.kind !== 'fact')) {
      if (!d.key.length) return [false, `${d.name} needs a primary key.`];
      if (!doc.fks.some((f) => f.to === d && facts.includes(f.from))) return [false, `${d.name} isn’t referenced by a fact — in a star schema every dimension is one join from a fact.`];
      if (d.kind === 'scd2') {
        const sk = d.key.length === 1 && d.key[0].startsWith('@');
        if (!sk) return [false, `${d.name} keeps history: its primary key must be a surrogate key (one per version), not a business key.`];
        const purposes = d.cols.map((c) => c.data);
        if (!purposes.includes('#from') || !purposes.includes('#to')) return [false, `${d.name} keeps history: add columns linked to “valid from” and “valid to”.`];
      } else if (!superkey(d.key, d.attrs, doc.fds)) {
        return [false, `In ${d.name}, (${d.key.map(d.colName).join(', ')}) doesn’t determine every column.`];
      }
    }
    return [facts.length > 0, 'Mark your fact table(s).'];
  },
  history_kept: (spec, a) => {
    const doc = readDoc(spec, a);
    for (const h of (spec.data || []).filter((d) => d.history)) {
      const home = doc.rels.find((r) => r.cols.some((c) => c.data === h.id && !c.ref));
      if (!home || home.kind !== 'scd2') return [false, `The history of ${h.label} must be kept: store it in a dimension of kind SCD2.`];
    }
    return [doc.rels.length > 0, 'Add your tables to the canvas.'];
  },
};

// NoSQL: a table (or collection) answers a pattern with ONE query when its
// partition key is exactly the pattern's equality attributes, its sort key is
// the pattern's range / order attribute, and it holds everything returned.
function keyAttrs(r, ids) { return S((ids || []).map((id) => r.cols.find((c) => c.id === id)?.attr).filter(Boolean)); }
function accessPaths(r) {
  const base = { name: r.name, part: keyAttrs(r, r.e.partition), sort: keyAttrs(r, r.e.sort ? [r.e.sort] : [])[0] };
  const gsis = (Array.isArray(r.e.gsis) ? r.e.gsis : []).map((g) => ({ name: `${r.name}.${g.name || 'index'}`, part: keyAttrs(r, g.partition), sort: keyAttrs(r, g.sort ? [g.sort] : [])[0] }));
  return [base, ...gsis].filter((p) => p.part.length);
}
const NOSQL_CHECKS = {
  modeled: COMMON_CANVAS.modeled,
  keys_declared: (spec, a) => {
    const doc = readDoc(spec, a);
    const keyless = doc.rels.find((r) => !(r.e.partition || []).length);
    return [doc.rels.length > 0 && !keyless, keyless ? `${keyless.name} has no partition key.` : 'Add your tables to the canvas.'];
  },
  patterns_served: (spec, a) => {
    const doc = readDoc(spec, a);
    for (const p of spec.patterns || []) {
      const ok = doc.rels.some((r) => subset(p.returns, r.attrs) && accessPaths(r).some((k) => same(k.part, S(p.equals)) && (!p.range || k.sort === p.range)));
      if (!ok) {
        return [false, `No single query serves “${p.text}”: it needs a table or index partitioned by ${lbl(doc, p.equals)}${p.range ? `, sorted by ${lbl(doc, [p.range])}` : ''}, holding ${lbl(doc, p.returns)}.`];
      }
    }
    return [doc.rels.length > 0, 'Add your tables to the canvas.'];
  },
  no_hot_partitions: (spec, a) => {
    const doc = readDoc(spec, a);
    if (spec.engine === 'mongodb') return [doc.rels.length > 0, 'Add your collections to the canvas.']; // not a partitioned store
    const low = new Set((spec.data || []).filter((d) => d.card === 'low').map((d) => d.id));
    for (const r of doc.rels) {
      for (const k of accessPaths(r)) {
        if (k.part.every((x) => low.has(x))) return [false, `${k.name} is partitioned only by ${lbl(doc, k.part)} — a few values take all the traffic (hot partition).`];
      }
    }
    return [doc.rels.length > 0, 'Add your tables to the canvas.'];
  },
};

// Board: the learner draws edges between fixed nodes and fills fields.
const sameEdges = (got, want) => {
  const g = [...new Set((got || []).map(([x, y]) => `${x}>${y}`))];
  const w = want.map(([x, y]) => `${x}>${y}`);
  const extra = g.find((e) => !w.includes(e));
  const missing = w.filter((e) => !g.includes(e)).length;
  return { extra, missing };
};
// Wait-for graph from a lock log: [txn, 'S' | 'X', item] requests in order,
// [txn, 'U', item] releases. A request waits for every holder whose lock conflicts.
export function waitFor(locks) {
  const held = {};
  const edges = [];
  const blocked = new Set();
  for (const [t, mode, item] of locks) {
    if (blocked.has(t)) continue;
    held[item] ||= [];
    if (mode === 'U') { held[item] = held[item].filter(([u]) => u !== t); continue; }
    const conflicts = held[item].filter(([u, m]) => u !== t && (mode === 'X' || m === 'X'));
    if (conflicts.length) {
      for (const [u] of conflicts) edges.push([t, u]);
      blocked.add(t);
    } else held[item].push([t, mode]);
  }
  return [...new Set(edges.map((e) => e.join('>')))].map((e) => e.split('>'));
}
function cycleNodes(nodes, edges) {
  const order = topoOrder(nodes, edges);
  if (order) return [];
  // nodes that can reach themselves
  const reach = (from) => {
    const seen = new Set();
    const stack = edges.filter(([x]) => x === from).map(([, y]) => y);
    while (stack.length) { const n = stack.pop(); if (!seen.has(n)) { seen.add(n); edges.filter(([x]) => x === n).forEach(([, y]) => stack.push(y)); } }
    return seen;
  };
  return nodes.filter((n) => reach(n).has(n));
}
// ARIES analysis + redo start + undo order from a log (see the board brief).
export function aries(log) {
  const status = {};
  const lastLsn = {};
  const dpt = {};
  for (const r of log) {
    if (r.type === 'checkpoint') {
      for (const [p, rec] of Object.entries(r.dpt || {})) if (!(p in dpt)) dpt[p] = rec;
      for (const t of r.att || []) status[t] ||= 'active';
      continue;
    }
    if (r.type === 'update') {
      status[r.txn] ||= 'active';
      lastLsn[r.txn] = r.lsn;
      if (!(r.page in dpt)) dpt[r.page] = r.lsn;
    }
    if (r.type === 'commit') status[r.txn] = 'committed';
    if (r.type === 'end') status[r.txn] = 'ended';
  }
  const losers = Object.keys(status).filter((t) => status[t] === 'active').sort();
  const redo = Math.min(...Object.values(dpt));
  const undo = log.filter((r) => r.type === 'update' && losers.includes(r.txn)).map((r) => r.lsn).sort((x, y) => y - x);
  return { losers, redo, undo };
}

const BOARD_CHECKS = {
  graph: (spec, a) => {
    const want = spec.task === 'waitfor' ? waitFor(spec.locks) : precedence(spec.ops);
    const { extra, missing } = sameEdges(a.edges, want);
    if (extra) { const [x, y] = extra.split('>'); return [false, `${x} → ${y} isn’t in the graph: nothing makes ${x} ${spec.task === 'waitfor' ? 'wait for' : 'precede'} ${y}.`]; }
    return [!missing, `You’re missing ${missing} edge${missing > 1 ? 's' : ''}.`];
  },
  serial_order: (spec, a) => SCHEDULE_CHECKS.order(spec, { ...a, order: a.fields?.order ?? a.order }),
  deadlock: (spec, a) => {
    const nodes = spec.nodes;
    const cyc = cycleNodes(nodes, waitFor(spec.locks));
    const f = a.fields || {};
    if (!cyc.length) return [f.victim === 'none', 'There is no cycle in the wait-for graph, so no deadlock and no victim.'];
    const victim = [...cyc].sort((x, y) => Number(y.slice(1)) - Number(x.slice(1)))[0];
    return [f.victim === victim, 'Pick the victim the policy names, from the transactions on the cycle.'];
  },
  aries_losers: (spec, a) => {
    const want = aries(spec.log).losers;
    return [same(S(a.fields?.losers || []), want), 'Re-run the analysis pass: which transactions never committed or ended?'];
  },
  aries_redo: (spec, a) => [Number(a.fields?.redo) === aries(spec.log).redo, 'Redo starts at the smallest recLSN in the dirty page table after analysis.'],
  aries_undo: (spec, a) => {
    const want = aries(spec.log).undo;
    const got = (a.fields?.undo || []).map(Number);
    return [got.length === want.length && got.every((x, i) => x === want[i]), 'Undo every loser update, newest LSN first.'];
  },
};

const CHECKS = { fd: FD_CHECKS, design: DESIGN_CHECKS, schedule: SCHEDULE_CHECKS, ...KEY_CHECKS, schema: SCHEMA_CHECKS, warehouse: WAREHOUSE_CHECKS, nosql: NOSQL_CHECKS, board: BOARD_CHECKS };
export const checksFor = (format) => Object.keys(CHECKS[format] || {});

// ---- runner --------------------------------------------------------------------------

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function runModel(payload) {
  const { spec = {}, code, tests } = payload;
  let answer = null;
  try {
    answer = JSON.parse(code || '{}');
    if (!answer || typeof answer !== 'object' || Array.isArray(answer)) throw new Error('not an object');
  } catch {
    return tests.map((t) => ({ name: t.name, hidden: Boolean(t.hidden), status: 'error', message: 'Your answer could not be read. Reset the drill and try again.', ms: 0 }));
  }
  return tests.map((t) => {
    const started = Date.now();
    const res = { name: t.name, hidden: Boolean(t.hidden) };
    const fn = CHECKS[spec.format]?.[t.check];
    if (!fn) return { ...res, status: 'error', message: `Unknown check "${t.check}" for format "${spec.format}".`, ms: 0 };
    try {
      const [value, why] = fn(spec, answer, t.arg);
      const ok = t.expected === null || t.expected === undefined ? true : equal(value, t.expected);
      return { ...res, status: ok ? 'passed' : 'failed', message: ok ? '' : why, actual: value, stdout: '', ms: Date.now() - started };
    } catch (err) {
      return { ...res, status: 'error', message: `Could not grade this answer: ${err.message}`, ms: Date.now() - started };
    }
  });
}
