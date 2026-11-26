// ---------------------------------------------------------------------------
// Compact authoring for Shell problem packs (docs §13.2).
//
//   shell({ id, title, difficulty, topics, patterns, domains, summary,
//           description, hints, explanation, solution, starter?, tests })
//   tests: [ex('Example', { 'access.log': text }), hid('Edge', files, { stdin })]
//
// Expected stdout is NOT hand-typed: `npm run problems:freeze` runs the
// reference script in the same just-bash sandbox the grader uses
// (shared/grader/shell.js) and stores the normalised output in
// shell/golden.json. Review it with `-- --show`.
// ---------------------------------------------------------------------------
export { md } from '../sql/define.js';

// Scripts are bash source: String.raw keeps every backslash as written.
// Bash's \${var…} collides with JS interpolation, so write it as \${…} in a
// pack and this tag turns it back into ${…}.
export const code = (strings, ...values) => String.raw(strings, ...values).replace(/\\\$\{/g, '${');

// Test cases: files land in the script's working directory; optional stdin.
export const ex = (name, files, extra = {}) => ({ name, files, ...extra });
export const hid = (name, files, extra = {}) => ({ name, hidden: true, files, ...extra });

// Lines → file text with a trailing newline.
export const lines = (...rows) => `${rows.join('\n')}\n`;

export function shell(p) {
  const companies = p.companies || [];
  const files = Object.keys(p.tests[0].files || {});
  return {
    track: 'shell',
    companies,
    sources: [],
    roles: ['Data Engineer'],
    interview: companies.length > 0,
    ...p,
    starter: p.starter || `#!/usr/bin/env bash\n# Input file(s) in the current directory: ${files.join(', ') || '(none — read stdin)'}\n\n${files.length ? `head -n 3 ${files[0]}` : 'cat'}\n`,
    golden: true,
  };
}
