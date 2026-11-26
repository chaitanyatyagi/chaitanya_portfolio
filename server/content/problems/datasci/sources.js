// ---------------------------------------------------------------------------
// Public pages that attribute a data-science question TYPE to a company
// (docs §8.12). Problems are original; the source names the kind of task.
// Checked 2026-11-22.
// ---------------------------------------------------------------------------
const SS = {
  pandas1: 'https://www.stratascratch.com/blog/python-pandas-interview-questions-for-data-science',
  pandas2: 'https://www.stratascratch.com/blog/python-pandas-interview-questions-for-data-science-part-2',
  product: 'https://www.stratascratch.com/blog/product-analytics-data-scientist-interview-questions',
  coding: 'https://www.stratascratch.com/blog/python-coding-interview-questions',
};
// StrataScratch: company + question title as listed on the page.
export const ss = (company, title, page) => ({ company, label: `StrataScratch — ${company} "${title}"`, url: SS[page] });

// DataLemur statistics / probability questions (company + title).
export const dl = (company, title) => ({ company, label: `DataLemur — ${company} "${title}"`, url: 'https://datalemur.com/questions?category=Statistics' });

// Let's Data Science company problem lists.
export const lds = (company, slug, title) => ({ company, label: `Let's Data Science — ${company} interview problem "${title}"`, url: `https://letsdatascience.com/problems/companies/${slug}` });

// GeeksforGeeks interview write-ups.
const GFG = {
  'amazon-ml-intern': ['Amazon', 'https://geeksforgeeks.org/interview-experience-at-amazon-ml-intern-position-2025', 'Amazon ML Intern interview (GfG)'],
  'amazon-applied-scientist': ['Amazon', 'https://www.geeksforgeeks.org/interview-experiences/amazon-interview-experience-for-applied-scientist/', 'Amazon Applied Scientist interview (GfG)'],
};
export function gfg(key, what) {
  const [company, url, page] = GFG[key];
  return { company, label: `${page}: "${what}"`, url };
}

// Facebook is listed as Meta across the bank; the label keeps the source's wording.
const COMPANY = { Facebook: 'Meta' };
export const tag = (...sources) => {
  const list = sources.map((s) => ({ ...s, company: COMPANY[s.company] || s.company }));
  return { companies: [...new Set(list.map((s) => s.company))], sources: list };
};
