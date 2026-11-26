// ---------------------------------------------------------------------------
// Builds the payload for harness.py's run(). Shared by the browser (Run →
// visible examples) and the server grader (Submit → every test), so both sides
// grade with identical inputs.
//
// `problem` needs: track, entry, schema (table modes), outputColumns.
// `tests`: [{ name, hidden, ordered, tables?: { table: rows[][] }, args?: [], files?: {path: text}, check?, arg?, expected }]
// Data Modeling drills (mode 'model') also send the problem's visible `spec`.
// ---------------------------------------------------------------------------

import { engineOf, modeOf } from './runtime.js';

// Test case → the harness's input shape (tables carry their column types).
function caseInput(problem, test) {
  const mode = modeOf(problem);
  if (mode === 'python') return { args: test.args };
  if (mode === 'shell') return { files: test.files || {}, ...(test.stdin != null ? { stdin: test.stdin } : {}) };
  if (mode === 'model') return { check: test.check, ...(test.arg !== undefined ? { arg: test.arg } : {}) };
  return {
    tables: problem.schema.map((t) => ({
      name: t.name,
      columns: t.columns.map(([name, type]) => [name, type]),
      rows: test.tables[t.name] || [],
    })),
  };
}

function caseExpected(problem, test) {
  if (['python', 'shell', 'model'].includes(modeOf(problem))) return test.expected;
  return { columns: problem.outputColumns, rows: test.expected };
}

export function buildPayload(problem, tests, code) {
  return {
    track: modeOf(problem),          // harness mode
    engine: engineOf(problem.track), // runtime to load (browser worker)
    entry: problem.entry,
    code,
    ...(modeOf(problem) === 'model' ? { spec: problem.spec } : {}),
    tests: tests.map((t) => ({
      name: t.name,
      hidden: Boolean(t.hidden),
      ordered: Boolean(t.ordered),
      ...caseInput(problem, t),
      expected: caseExpected(problem, t),
    })),
  };
}

// Overall verdict for a set of per-test results.
export function verdictOf(results, mode) {
  if (results.some((r) => r.status === 'error')) return 'Runtime Error';
  if (results.some((r) => r.status === 'failed')) return 'Wrong Answer';
  return mode === 'submit' ? 'Accepted' : 'Examples Passed';
}
