// Difficulty levels, shared by server, scripts and frontend (docs §8.13).
// "Extreme" is the top tier: DataDrill Original problems (multi-step, tricky
// logic) worth twice a Hard.
export const DIFFICULTIES = ['Easy', 'Medium', 'Hard', 'Extreme'];
export const BASE_POINTS = { Easy: 10, Medium: 20, Hard: 40, Extreme: 80 };
export const DIFF_ORDER = Object.fromEntries(DIFFICULTIES.map((d, i) => [d, i]));
export const zeroByDifficulty = () => Object.fromEntries(DIFFICULTIES.map((d) => [d, 0]));
export const totalOf = (counts) => DIFFICULTIES.reduce((s, d) => s + (Number(counts[d]) || 0), 0);
