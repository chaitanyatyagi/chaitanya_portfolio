// ---------------------------------------------------------------------------
// Authoring for the Data Science and ML & AI tracks (docs §13.2). Both run on
// the data-science engine (pandas, NumPy, SciPy, scikit-learn, matplotlib,
// seaborn); the harness mode is chosen per problem (shared/grader/runtime.js
// modeOf): a problem with `schema` is a pandas problem, anything else is a
// plain function call graded on its return value.
//
//   frame({ …, schema: { orders: 'id INTEGER …' }, solution, tests: [{ name, tables, hidden? }] })
//       pandas problem: solve(<one DataFrame per table>) -> DataFrame
//   datasci({ …, signature, solution, tests: [ex(...), hid(...)] })
//   mlai({ … })
//       function problems (same shape as python packs; values frozen in golden.json)
//
// Plot problems use a provided figure inspector (FIG_PRELUDE) and a run()
// driver, so charts are graded by what they contain, not by pixels.
// ---------------------------------------------------------------------------
import { parseColumns } from '../sql/define.js';

export { md } from '../sql/define.js';
export { code, ex, hid } from '../python/define.js';

const DS_ROLES = ['Data Scientist', 'Data Analyst'];

function fn(track, p) {
  const companies = p.companies || [];
  const prelude = p.prelude ? `${p.prelude.trim()}\n\n\n` : '';
  const driver = p.driver ? `\n\n# The tests call run(); don't change it.\n${p.driver.trim()}\n` : '';
  const stub = (p.starter || `def ${p.signature}:\n    # Write your solution here\n    pass\n`).trim();
  return {
    track,
    companies,
    sources: [],
    roles: DS_ROLES,
    interview: companies.length > 0,
    ...p,
    entry: p.driver ? 'run' : p.entry || p.signature.split('(')[0],
    signature: p.driver ? p.runSignature : p.signature,
    starter: `${prelude}${stub}\n${driver}`,
    solution: `${prelude}${p.solution.trim()}\n${driver}`,
    golden: true,
  };
}

export const datasci = (p) => fn('datasci', p);
export const mlai = (p) => fn('mlai', { roles: ['Data Scientist'], ...p });

// pandas problem on the Data Science track.
export function frame(p) {
  const schema = Object.entries(p.schema).map(([name, spec]) => ({ name, columns: parseColumns(spec) }));
  const params = schema.map((t) => t.name).join(', ');
  const companies = p.companies || [];
  const header = 'import pandas as pd\nimport numpy as np\n';
  return {
    track: 'datasci',
    companies,
    sources: [],
    roles: DS_ROLES,
    interview: companies.length > 0,
    entry: 'solve',
    ...p,
    schema,
    signature: `solve(${schema.map((t) => `${t.name}: pd.DataFrame`).join(', ')}) -> pd.DataFrame`,
    starter: p.starter || `${header}\n\ndef solve(${params}):\n    return ${schema[0].name}\n`,
    solution: p.solution.includes('import pandas') ? p.solution : `${header}\n${p.solution}`,
    tests: p.tests.map((t) => ({ ordered: Boolean(p.ordered), ...t })),
    golden: true,
  };
}

// Figure inspector shared by plot problems: summarises every Axes of a
// matplotlib/seaborn Figure into plain data the harness can compare.
export const FIG_PRELUDE = String.raw`
# Provided — don't change. Summarises a matplotlib Figure for grading.
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt


def _r(v):
    return round(float(v), 3)


def _categorical(labels):
    # Numeric tick labels come from the auto-locator; only category names are graded.
    texts = [t.get_text() for t in labels if t.get_text()]
    try:
        [float(t.replace("\u2212", "-")) for t in texts]
        return []
    except ValueError:
        return texts


def describe(fig):
    fig.canvas.draw()
    out = []
    for ax in fig.get_axes():
        legend = ax.get_legend()
        out.append({
            "title": ax.get_title(),
            "xlabel": ax.get_xlabel(),
            "ylabel": ax.get_ylabel(),
            "xscale": ax.get_xscale(),
            "yscale": ax.get_yscale(),
            "lines": [{"label": l.get_label(), "x": [_r(x) for x in l.get_xdata()], "y": [_r(y) for y in l.get_ydata()]}
                      for l in ax.get_lines() if not l.get_label().startswith("_")],
            "bars": [_r(p.get_height()) for p in ax.patches if type(p).__name__ == "Rectangle"],
            "points": sum(len(c.get_offsets()) for c in ax.collections if hasattr(c, "get_offsets")),
            "xticklabels": _categorical(ax.get_xticklabels()),
            "legend": [t.get_text() for t in legend.get_texts()] if legend else [],
            "texts": [t.get_text() for t in ax.texts],
        })
    plt.close(fig)
    return out
`;
