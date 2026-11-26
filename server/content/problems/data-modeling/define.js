// ---------------------------------------------------------------------------
// Authoring for the Data Modeling track (docs §13.2). Four answer types, all
// built on the learner's canvas and graded by shared/grader/model.js — no AI:
//
//   schemaCase     relational design: tables, columns, types, PK / FK / UNIQUE /
//                  NOT NULL, indexes. Graded on: every data point stored once,
//                  valid foreign keys, connectivity, primary keys, normal form,
//                  "never" rules enforced by keys, queries within join budgets,
//                  indexes for filtered / sorted queries.
//   warehouseCase  dimensional design: facts, dimensions, SCD2 — grain and
//                  fan-out, measures in facts, one-hop dimensions, history.
//   nosqlCase      key design: partition / sort keys and secondary indexes that
//                  serve every access pattern with one query, no hot partitions.
//   boardCase      internals: draw a precedence or wait-for graph, or work an
//                  ARIES recovery, on the board.
//
// Data points are the business facts a case must store: [id, label, group, flags]
// with flags among measure · history · low (low cardinality) · optional.
// The learner links each column to a data point; names and extra columns are
// theirs to choose.
// ---------------------------------------------------------------------------
export { md } from '../sql/define.js';

const ROLES = ['Data Engineer', 'Analytics Engineer'];
const PATTERN = { schema: 'Relational schema', warehouse: 'Warehouse model', nosql: 'NoSQL keys', board: 'Internals board' };
const hid = (name, check) => ({ name, hidden: true, check });
const vis = (name, check) => ({ name, hidden: false, check });
const list = (text) => (text ? text.split(',').map((x) => x.trim()).filter(Boolean) : []);
const fd = (text) => { const [l, r] = text.split('->'); return [list(l), list(r)]; };

function data(p) {
  return p.data.map(([id, label, group, flags = '']) => ({
    id, label, group,
    ...(flags.includes('measure') ? { measure: true } : {}),
    ...(flags.includes('history') ? { history: true } : {}),
    ...(flags.includes('low') ? { card: 'low' } : {}),
    ...(flags.includes('optional') ? { optional: true } : {}),
  }));
}

function base(p, spec, tests) {
  const { answer, start, ...rest } = p;
  for (const k of ['data', 'rules', 'never', 'queries', 'patterns', 'target', 'ops', 'locks', 'log', 'task', 'engine', 'order']) delete rest[k];
  return {
    track: 'data-modeling',
    companies: [],
    sources: [],
    roles: ROLES,
    interview: false,
    patterns: [PATTERN[spec.format]],
    ...rest,
    spec,
    starter: JSON.stringify(start || (spec.format === 'board' ? { edges: [], fields: {} } : { entities: [] })),
    solution: JSON.stringify(answer, null, 2),
    tests,
    golden: true,
  };
}

const briefParts = (p) => ({
  data: data(p),
  rules: (p.rules || []).map(([text, f]) => ({ text, fd: fd(f) })),
  ...(p.never ? { never: p.never.map(([text, u]) => ({ text, unique: list(u) })) } : {}),
  ...(p.queries ? {
    queries: p.queries.map(([text, needs, maxJoins, ix]) => ({
      text, needs: list(needs), maxJoins,
      ...(ix?.filter ? { filter: list(ix.filter) } : {}), ...(ix?.sort ? { sort: ix.sort } : {}),
    })),
  } : {}),
});

export function schemaCase(p) {
  const spec = { format: 'schema', target: p.target || 'BCNF', ...briefParts(p) };
  const indexed = (spec.queries || []).some((q) => q.filter);
  return base(p, spec, [
    vis('Every data point stored', 'modeled'),
    vis('Foreign keys point at keys', 'foreign_keys_valid'),
    vis('Tables connected', 'connected'),
    ...(spec.never ? [vis('“Never” rules enforced', 'never_happens')] : []),
    ...(spec.queries ? [vis('Queries within their join budget', 'queries_served')] : []),
    hid('Each fact stored once', 'stored_once'),
    hid('Primary keys identify rows', 'primary_keys'),
    hid(`Every table in ${spec.target}`, 'normal_form'),
    ...(indexed ? [hid('Indexes serve the workload', 'indexes_cover')] : []),
  ]);
}

export function warehouseCase(p) {
  const spec = { format: 'warehouse', ...briefParts(p) };
  const history = spec.data.some((d) => d.history);
  return base(p, spec, [
    vis('Every data point stored', 'modeled'),
    vis('Foreign keys point at keys', 'foreign_keys_valid'),
    vis('Facts hold the measures', 'facts_and_measures'),
    ...(spec.queries ? [vis('Reports within their join budget', 'queries_served')] : []),
    hid('Each fact stored once', 'stored_once'),
    hid('Grain without fan-out', 'grain'),
    hid('Dimensions one join from a fact', 'dimensions'),
    ...(history ? [hid('History kept where required', 'history_kept')] : []),
  ]);
}

export function nosqlCase(p) {
  const spec = {
    format: 'nosql', engine: p.engine,
    data: data(p),
    patterns: p.patterns.map(([text, equals, range, returns]) => ({ text, equals: list(equals), ...(range ? { range } : {}), returns: list(returns) })),
  };
  return base(p, spec, [
    vis('Every data point stored', 'modeled'),
    vis('Every table has a partition key', 'keys_declared'),
    vis('Each access pattern is one query', 'patterns_served'),
    hid('No hot partitions', 'no_hot_partitions'),
  ]);
}

// 'R1(A) W2(B) C1' → [['T1','R','A'], ['T2','W','B'], ['T1','C']]; lock logs use S / X / U.
const parseOps = (text) => text.trim().split(/\s+/).map((tok) => {
  const m = tok.match(/^([RWCASXU])(\d+)(?:\(([^)]+)\))?$/);
  if (!m) throw new Error(`bad token "${tok}"`);
  return m[3] ? [`T${m[2]}`, m[1], m[3]] : [`T${m[2]}`, m[1]];
});

export function boardCase(p) {
  if (p.task === 'precedence') {
    const ops = parseOps(p.ops);
    const nodes = [...new Set(ops.map(([t]) => t))].sort();
    const spec = { format: 'board', task: 'precedence', ops, nodes, transactions: nodes, fields: [{ id: 'order', label: 'Equivalent serial order', kind: 'sequence', options: nodes }] };
    return base(p, spec, [hid('Conflict edges', 'graph'), hid('Serial order', 'serial_order')]);
  }
  if (p.task === 'waitfor') {
    const locks = parseOps(p.locks);
    const nodes = [...new Set(locks.map(([t]) => t))].sort();
    const spec = { format: 'board', task: 'waitfor', locks, nodes, fields: [{ id: 'victim', label: 'Victim to abort', kind: 'pick', options: [...nodes, 'none'] }] };
    return base(p, spec, [hid('Wait-for edges', 'graph'), hid('Deadlock victim', 'deadlock')]);
  }
  const txns = [...new Set(p.log.filter((r) => r.txn).map((r) => r.txn))].sort();
  const lsns = p.log.filter((r) => r.type === 'update').map((r) => r.lsn);
  const spec = {
    format: 'board', task: 'aries', log: p.log, nodes: [],
    fields: [
      { id: 'losers', label: 'Loser transactions', kind: 'set', options: txns },
      { id: 'redo', label: 'Redo starts at LSN', kind: 'number' },
      { id: 'undo', label: 'Undo order (LSNs, first to last)', kind: 'sequence', options: lsns },
    ],
  };
  return base(p, spec, [hid('Losers', 'aries_losers'), hid('Redo start', 'aries_redo'), hid('Undo order', 'aries_undo')]);
}

// ---- reference answers -------------------------------------------------------------
// table('shows', 'table', ['id bigint pk', 'movie_id bigint nn fk:movies.id', 'starts_at timestamptz nn =show_start'],
//       { uniques: [['screen_id', 'starts_at']], indexes: [['a', 'b']], partition: ['a'], sort: 'b', gsis: [...] })
export function table(name, kind, cols, opts = {}) {
  return {
    id: name, name, kind,
    columns: cols.map((spec) => {
      const [def, link] = spec.split('=').map((x) => x.trim());
      const [colName, type, ...flags] = def.split(/\s+/);
      const ref = flags.find((f) => f.startsWith('fk:'))?.slice(3).split('.');
      return {
        id: colName, name: colName, type,
        ...(flags.includes('pk') ? { pk: true } : {}),
        ...(flags.includes('nn') || flags.includes('pk') ? { nn: true } : {}),
        ...(flags.includes('uq') ? { uq: true } : {}),
        ...(ref ? { ref: { entity: ref[0], column: ref[1] } } : {}),
        ...(link ? { data: link } : {}),
      };
    }),
    ...(opts.uniques ? { uniques: opts.uniques } : {}),
    ...(opts.indexes ? { indexes: opts.indexes.map((cols, i) => ({ id: `ix${i + 1}`, name: `${name}_ix${i + 1}`, cols })) } : {}),
    ...(opts.partition ? { partition: opts.partition } : {}),
    ...(opts.sort ? { sort: opts.sort } : {}),
    ...(opts.gsis ? { gsis: opts.gsis } : {}),
  };
}

// Lays tables out on a grid so a reference answer opens readably.
export const doc = (...tables) => ({
  entities: tables.map((t, i) => ({ ...t, x: 60 + (i % 3) * 360, y: 60 + Math.floor(i / 3) * 320 })),
});
