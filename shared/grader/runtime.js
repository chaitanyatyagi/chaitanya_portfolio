// ---------------------------------------------------------------------------
// Runtime configuration shared by the browser runner (Run) and the server
// grader (Submit), so both execute code in the same environment.
//   Python  → Pyodide (CPython compiled to WebAssembly)
//   SQL     → DuckDB, via Pyodide's duckdb package
//   PySpark → sqlframe: the PySpark DataFrame API, executed on DuckDB
//   Data science (Data Science + ML & AI tracks) → pandas, NumPy, SciPy,
//            scikit-learn, matplotlib (Pyodide packages) + seaborn (wheel)
//   Shell   → just-bash, a sandboxed bash interpreter (no Pyodide involved)
//   Data Modeling → model.js: drill answers (JSON) checked by pure functions
// ---------------------------------------------------------------------------
export const PYODIDE_VERSION = '314.0.8';
export const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

// A track's ENGINE is its runtime: which packages load and which grader lane
// runs it. DSA problems are plain Python functions, so they share Python's
// runtime; both data-science tracks share the data-science stack.
export const TRACK_ENGINE = { dsa: 'python', datasci: 'datasci', mlai: 'datasci', 'data-modeling': 'model' };
export const engineOf = (track) => TRACK_ENGINE[track] || track;

// A problem's MODE is how harness.py feeds and compares tests: 'python'
// (args → value), 'sql' / 'pyspark' / 'pandas' (tables → table), 'shell',
// 'model' (a JSON answer → named checks, shared/grader/model.js).
// On the data-science engine a problem with tables is a pandas problem,
// anything else is a plain function call (NumPy, stats, ML, plots…).
export function modeOf(problem) {
  const engine = engineOf(problem.track);
  if (engine === 'datasci') return problem.schema?.length ? 'pandas' : 'python';
  return engine;
}
export const TABLE_MODES = new Set(['sql', 'pyspark', 'pandas']);

export const TRACK_RUNTIME = {
  python: { label: 'Python 3.14', packages: [], pip: [], warmup: '' },
  datasci: {
    label: 'Python 3.14 · pandas · NumPy · scikit-learn · matplotlib',
    packages: ['numpy', 'pandas', 'scipy', 'scikit-learn', 'matplotlib', 'micropip'],
    pip: ['seaborn==0.13.2'],
    // Headless plotting: figures are inspected, never rendered to a screen.
    warmup: 'import matplotlib\nmatplotlib.use("Agg")\nimport numpy, pandas',
  },
  shell: { label: 'Bash (sandboxed just-bash)', engine: 'just-bash', packages: [], pip: [], warmup: '' },
  model: { label: 'Drill checker', engine: 'model', packages: [], pip: [], warmup: '' },
  sql: { label: 'DuckDB SQL', packages: ['duckdb', 'pytz'], pip: [], warmup: '' },
  pyspark: {
    label: 'PySpark API · sqlframe on DuckDB',
    packages: ['duckdb', 'pytz', 'micropip'],
    pip: ['sqlframe==4.10.0'],
    warmup: '_spark()',
  },
};
