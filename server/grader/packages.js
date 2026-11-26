// Pyodide packages each track's sandbox loads (from the local package cache —
// warmed by `npm run grader:prepare`, so sandboxes never touch the network).
// Engines that need pure-Python wheels install them from grader/wheels
// (downloaded and checksummed by `npm run grader:prepare`).
export const SANDBOX_PACKAGES = {
  python: [], // also DSA problems (they grade on the Python engine)
  sql: ['duckdb', 'pytz'],
  pyspark: ['duckdb', 'pytz', 'micropip', 'more-itertools', 'typing-extensions', 'wcwidth'],
  // Data Science + ML & AI tracks. scikit-learn pulls scipy, joblib, threadpoolctl.
  datasci: ['numpy', 'pandas', 'scipy', 'scikit-learn', 'matplotlib', 'micropip'],
  shell: [], // no Pyodide at all — just-bash (see sandbox.js)
  model: [], // no Pyodide — Data Modeling drills are checked in plain JS
};

// Wheel name prefixes per engine (files in grader/wheels).
export const SANDBOX_WHEELS = {
  pyspark: ['sqlframe', 'sqlglot', 'prettytable'],
  datasci: ['seaborn'],
};
export const wheelsFor = (files, engine) =>
  files.filter((f) => (SANDBOX_WHEELS[engine] || []).some((name) => f.startsWith(`${name}-`)));

// Python run once after packages/wheels load (headless matplotlib, warm imports).
export const SANDBOX_WARMUP = {
  // Grader sandboxes are pre-warmed spares, so pay the heavy imports up front.
  datasci: 'import matplotlib\nmatplotlib.use("Agg")\nimport numpy, pandas, matplotlib.pyplot, scipy.stats, sklearn.linear_model',
};
