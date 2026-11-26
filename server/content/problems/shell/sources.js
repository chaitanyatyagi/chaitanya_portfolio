// ---------------------------------------------------------------------------
// Public interview write-ups that report a shell/Unix question TYPE at a
// company (docs §8.12). Problems are original; the source names the kind of
// task (parse a log, count a word, print a line range…), never our text.
// Pages checked 2026-11-22.
// ---------------------------------------------------------------------------
const PAGES = {
  'amazon-ae-326': ['Amazon', 'https://www.geeksforgeeks.org/interview-experiences/amazon-interview-experience-set-326-application-engineer/', 'Amazon Application Engineer interview (GfG)'],
  'amazon-ae-237': ['Amazon', 'https://www.geeksforgeeks.org/amazon-interview-experience-set-237-for-application-engineer/', 'Amazon Application Engineer written Unix test (GfG)'],
  'amazon-devops': ['Amazon', 'https://www.geeksforgeeks.org/amazon-interview-experience-for-support-engineerdevops-5-years-experienced/', 'Amazon Support/DevOps Engineer interview (GfG)'],
  'amazon-ae2': ['Amazon', 'https://www.geeksforgeeks.org/interview-experiences/amazon-interview-experience-application-engineer-2-2-3-years-experienced/', 'Amazon Application Engineer 2 interview (GfG)'],
  'gs-3': ['Goldman Sachs', 'https://www.geeksforgeeks.org/interview-experiences/goldman-sachs-interview-set-3/', 'Goldman Sachs interview (GfG)'],
  'oracle-29': ['Oracle', 'https://www.geeksforgeeks.org/interview-experiences/oracle-interview-experience-set-29-on-campus-for-server-technology/', 'Oracle Server Technology interview (GfG)'],
  'ms-1-5': ['Morgan Stanley', 'https://www.geeksforgeeks.org/interview-experiences/morgan-stanley-interview-experience-1-5-years-experienced/', 'Morgan Stanley interview (GfG)'],
};

// src('amazon-ae-326', 'count occurrences of a word in a file')
export function src(key, what) {
  const [company, url, page] = PAGES[key];
  return { company, label: `${page}: "${what}"`, url };
}

export const tag = (...sources) => ({ companies: [...new Set(sources.map((s) => s.company))], sources });
