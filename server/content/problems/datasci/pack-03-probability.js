// Data Science pack 03 — probability & simulation: exact answers with
// fractions or closed forms next to seeded Monte Carlo (NumPy Generator),
// Bayes updates, Markov chains, classic puzzles interviews keep asking.
import { datasci, md, code, ex, hid } from './define.js';
import { dl, tag } from './sources.js';

const P = ['Probability'];
const SIM = ['Simulation (Monte Carlo)'];

export default {
  problems: [
    datasci({
      id: 'ds-coin-fairness-test',
      title: 'Is This Coin Fair? (Exact Binomial Test)',
      difficulty: 'Easy',
      topics: ['Hypothesis Testing', ...P],
      patterns: ['Exact two-sided binomial test'],
      domains: ['Experimentation'],
      ...tag(dl('Facebook', 'Coin Fairness Test')),
      summary: 'p-value for k heads in n flips under p = 0.5, and the decision at α.',
      description: md('For each `[heads, flips, alpha]` return `[p_value (4 decimals), "reject" | "keep"]` for the two-sided exact binomial test of H₀: p = 0.5.'),
      hints: ['`scipy.stats.binomtest(k, n, 0.5).pvalue` — or sum the probabilities of all outcomes at most as likely as the observed one.'],
      signature: 'coin_tests(cases: list[list]) -> list[list]',
      solution: code`from scipy.stats import binomtest

def coin_tests(cases):
    out = []
    for k, n, alpha in cases:
        p = binomtest(k, n, 0.5).pvalue
        out.append([round(p, 4), "reject" if p < alpha else "keep"])
    return out
`,
      explanation: md('With small samples the normal approximation is poor; the exact test sums binomial probabilities of every outcome as or less likely than the one observed. "Keep" is not "the coin is fair" — only "no evidence it isn’t".'),
      tests: [
        ex('Example', [[60, 100, 0.05], [7, 10, 0.05]]),
        hid('Extreme', [[0, 10, 0.01], [10, 20, 0.05]]),
        hid('Large sample small bias', [[5200, 10000, 0.05]]),
      ],
    }),

    datasci({
      id: 'ds-biased-coin-posterior',
      title: 'Was It the Biased Coin? (Bayes Update)',
      difficulty: 'Medium',
      topics: [...P],
      patterns: ['Posterior ∝ prior × likelihood'],
      domains: ['Experimentation'],
      ...tag(dl('D.E. Shaw', 'Biased Coin?')),
      summary: 'Posterior probability the coin is biased after a sequence of flips, as an exact fraction.',
      description: md('A bag has `fair` fair coins and `biased` coins with P(heads) = `p_heads` (a fraction string like `"3/4"`). One coin is drawn and flipped; `flips` is a string of `H`/`T`. Return the posterior probability that the coin is biased as a reduced fraction string `"a/b"`.'),
      hints: ['Use `fractions.Fraction` for exact arithmetic; likelihood of a sequence = p^heads · (1−p)^tails.'],
      signature: 'posterior_biased(fair: int, biased: int, p_heads: str, flips: str) -> str',
      solution: code`from fractions import Fraction

def posterior_biased(fair, biased, p_heads, flips):
    p = Fraction(p_heads)
    h, t = flips.count("H"), flips.count("T")
    lb = p ** h * (1 - p) ** t
    lf = Fraction(1, 2) ** (h + t)
    num = biased * lb
    post = num / (num + fair * lf)
    return f"{post.numerator}/{post.denominator}"
`,
      explanation: md('Bayes’ rule with exact rationals avoids rounding that hides the classic answer (e.g. 1 biased of 2 coins, three heads with p=1 → 8/9). The prior matters as much as the data when the evidence is weak.'),
      tests: [
        ex('Example', 1, 1, '1', 'HHH'),
        hid('Tails rules out a two-headed coin', 9, 1, '1', 'HHT'),
        hid('Mild bias', 3, 1, '3/4', 'HHTH'),
      ],
    }),

    datasci({
      id: 'ds-min-two-uniforms',
      title: 'Expected Minimum of Uniform Draws — Exact and Simulated',
      difficulty: 'Medium',
      topics: [...P, ...SIM],
      patterns: ['Order statistics + seeded Monte Carlo'],
      domains: ['Quant / Research'],
      ...tag(dl('Google', 'Minimum of Two Uniform Variables')),
      summary: 'E[min of k Uniform(0,1)] = 1/(k+1); check it with a seeded simulation.',
      description: md('For `k` independent Uniform(0,1) variables return `[exact, simulated]`: the exact E[min] as a fraction string, and the Monte Carlo estimate from `n` trials using `np.random.default_rng(seed).random((n, k))`, rounded to 4.'),
      hints: ['P(min > x) = (1 − x)^k, so E[min] = ∫(1−x)^k dx = 1/(k+1).'],
      signature: 'min_uniform(k: int, n: int, seed: int) -> list',
      solution: code`import numpy as np

def min_uniform(k, n, seed):
    sims = np.random.default_rng(seed).random((n, k)).min(axis=1).mean()
    return [f"1/{k + 1}", round(float(sims), 4)]
`,
      explanation: md('Order statistics have tidy closed forms via the survival function; a seeded simulation is the quickest sanity check — and reproducible, because the generator and seed fix every draw.'),
      tests: [
        ex('Example', 2, 100000, 7),
        hid('Single variable', 1, 50000, 1),
        hid('Five variables', 5, 80000, 42),
      ],
    }),

    datasci({
      id: 'ds-consecutive-fives',
      title: 'Expected Rolls Until Two Fives in a Row',
      difficulty: 'Hard',
      topics: [...P],
      patterns: ['Markov chain expected hitting time'],
      domains: ['Quant / Research'],
      ...tag(dl('Akuna Capital', 'Consecutive Fives')),
      summary: 'Expected number of die rolls to see the same face r times consecutively.',
      description: md('A fair `sides`-sided die is rolled until a chosen face appears `r` times in a row. Return the expected number of rolls as an exact integer (or fraction string if not integral).'),
      hints: ['States = current streak length 0..r−1; E_i = 1 + p·E_{i+1} + (1−p)·E_0. Solve the linear system (or use the closed form (s^r − 1)/(s − 1) · … ).'],
      signature: 'expected_rolls(sides: int, r: int) -> int | str',
      solution: code`from fractions import Fraction

def expected_rolls(sides, r):
    p = Fraction(1, sides)
    # E_i = a_i + b_i * E_0, built backwards from E_r = 0
    a, b = Fraction(0), Fraction(0)
    for _ in range(r):
        a, b = 1 + p * a, (1 - p) + p * b
    e0 = a / (1 - b)
    return int(e0) if e0.denominator == 1 else f"{e0.numerator}/{e0.denominator}"
`,
      explanation: md('Each state depends on the next streak state and on the reset state; expressing every E_i as aᵢ + bᵢ·E₀ and solving once gives the exact answer: 6 + 36 = 42 for two sixes-in-a-row on a d6, and s·(s^r − 1)/(s − 1) in general.'),
      tests: [
        ex('Example', 6, 2),
        hid('Coin, three heads in a row', 2, 3),
        hid('Single occurrence', 6, 1),
      ],
    }),

    datasci({
      id: 'ds-product-vs-square',
      title: 'Which Is Bigger: E[X·Y] or E[X²]?',
      difficulty: 'Easy',
      topics: [...P],
      patterns: ['Expectation algebra + independence'],
      domains: ['Quant / Research'],
      ...tag(dl('Facebook', 'Product vs. Square')),
      summary: 'For two independent fair dice, compare E[XY] with E[X²] exactly.',
      description: md('X and Y are independent fair dice with `sides` faces. Return `[E[XY], E[X^2], difference]` as fraction strings, where difference = E[X²] − E[XY] (= Var X).'),
      hints: ['Independence: E[XY] = E[X]E[Y]. E[X²] − E[X]² is the variance.'],
      signature: 'product_vs_square(sides: int) -> list[str]',
      solution: code`from fractions import Fraction

def product_vs_square(sides):
    faces = range(1, sides + 1)
    ex = Fraction(sum(faces), sides)
    ex2 = Fraction(sum(f * f for f in faces), sides)
    s = lambda f: f"{f.numerator}/{f.denominator}" if f.denominator != 1 else str(f.numerator)
    return [s(ex * ex), s(ex2), s(ex2 - ex * ex)]
`,
      explanation: md('E[X²] ≥ E[X]² always (Jensen), and the gap is exactly the variance — the one-line insight interviewers look for.'),
      tests: [
        ex('Example', 6),
        hid('Coin-like', 2),
        hid('d20', 20),
      ],
    }),

    datasci({
      id: 'ds-mle-vs-posterior',
      title: 'Frequentist vs Bayesian Estimates of a Rate',
      difficulty: 'Medium',
      topics: [...P, 'Confidence Intervals & Bootstrap'],
      patterns: ['MLE vs Beta posterior mean + credible interval'],
      domains: ['Experimentation'],
      ...tag(dl('Microsoft', 'Frequentist vs. Bayesian')),
      summary: 'Click-through: MLE, Wald CI, and Beta(α, β) posterior mean with a 95% credible interval.',
      description: md('Given `clicks` out of `views` and a Beta(`a`, `b`) prior, return `[mle, wald_low, wald_high, post_mean, cred_low, cred_high]` rounded to 4 (Wald interval clipped to [0, 1]; credible interval from the Beta posterior’s 2.5% and 97.5% quantiles).'),
      hints: ['Posterior is Beta(a + clicks, b + views − clicks); `scipy.stats.beta.ppf`.'],
      signature: 'rate_estimates(clicks: int, views: int, a: float, b: float) -> list[float]',
      solution: code`import math
from scipy.stats import beta

def rate_estimates(clicks, views, a, b):
    p = clicks / views
    se = math.sqrt(p * (1 - p) / views)
    lo, hi = max(0.0, p - 1.96 * se), min(1.0, p + 1.96 * se)
    pa, pb = a + clicks, b + views - clicks
    r = lambda v: round(float(v), 4)
    return [r(p), r(lo), r(hi), r(pa / (pa + pb)), r(beta.ppf(0.025, pa, pb)), r(beta.ppf(0.975, pa, pb))]
`,
      explanation: md('With little data the Wald interval collapses (0 clicks → [0, 0]) while the Bayesian posterior still reflects uncertainty and the prior. With lots of data they agree.'),
      tests: [
        ex('Example', 30, 1000, 1, 1),
        hid('Zero clicks', 0, 20, 1, 1),
        hid('Informative prior', 2, 10, 20, 180),
      ],
    }),

    datasci({
      id: 'ds-monty-hall',
      title: 'Monty Hall: Exact Odds and a Seeded Simulation',
      difficulty: 'Easy',
      topics: [...P, ...SIM],
      patterns: ['Vectorised simulation'],
      domains: ['Quant / Research'],
      summary: 'Win rates for stay vs switch with n doors and k doors opened by the host.',
      description: md('With `doors` doors, the host opens `opened` goat doors (never yours or the car). Return `[stay_exact, switch_exact]` as fraction strings, then `[stay_sim, switch_sim]` from `trials` vectorised trials using `rng = np.random.default_rng(seed)`: `car = rng.integers(doors, size=trials)`, `pick = rng.integers(doors, size=trials)`; switching wins when the car is not your pick and the switch picks it uniformly among the remaining closed doors — simulate that choice with `rng.random(trials) < 1/(doors - 1 - opened)`.'),
      hints: ['Switch wins with probability (n−1)/n · 1/(n−1−k).'],
      signature: 'monty(doors: int, opened: int, trials: int, seed: int) -> list',
      solution: code`from fractions import Fraction
import numpy as np

def monty(doors, opened, trials, seed):
    stay = Fraction(1, doors)
    switch = Fraction(doors - 1, doors) * Fraction(1, doors - 1 - opened)
    rng = np.random.default_rng(seed)
    car = rng.integers(doors, size=trials)
    pick = rng.integers(doors, size=trials)
    lucky = rng.random(trials) < 1 / (doors - 1 - opened)
    f = lambda x: f"{x.numerator}/{x.denominator}"
    return [f(stay), f(switch), round(float((car == pick).mean()), 4), round(float(((car != pick) & lucky).mean()), 4)]
`,
      explanation: md('The host’s choice is informative: your first pick keeps its 1/n, and the remaining probability concentrates on the doors left closed. Vectorising trials as arrays makes a million-trial check instant.'),
      tests: [
        ex('Example', 3, 1, 100000, 1),
        hid('Ten doors, eight opened', 10, 8, 50000, 3),
        hid('Five doors, one opened', 5, 1, 50000, 9),
      ],
    }),

    datasci({
      id: 'ds-birthday-threshold',
      title: 'Smallest Group Where a Shared Birthday Is Likely',
      difficulty: 'Medium',
      topics: [...P],
      patterns: ['Complement probability with a running product'],
      domains: ['Quant / Research'],
      summary: 'Probability of a collision among k items in d buckets, and the smallest k reaching a target.',
      description: md('For `[days, target]` return `[k, p_k]`: the smallest group size `k` with P(at least two share a day) ≥ target, and that probability rounded to 4.'),
      hints: ['P(no collision) = ∏_{i=0}^{k−1} (d − i)/d; stop when 1 − that ≥ target.'],
      signature: 'birthday(cases: list[list]) -> list[list]',
      solution: code`def birthday(cases):
    out = []
    for d, target in cases:
        none, k = 1.0, 0
        while 1 - none < target:
            none *= (d - k) / d
            k += 1
        out.append([k, round(1 - none, 4)])
    return out
`,
      explanation: md('Collisions grow with the number of *pairs* (~k²/2d), so 23 people suffice for 50% with 365 days — the same arithmetic sizes hash tables and ID spaces.'),
      tests: [
        ex('Example', [[365, 0.5], [365, 0.99]]),
        hid('Hash buckets', [[1000000, 0.5]]),
        hid('Tiny space', [[2, 0.5], [2, 1]]),
      ],
    }),

    datasci({
      id: 'ds-ppv-base-rate',
      title: 'A Positive Test: How Likely Is It Real?',
      difficulty: 'Easy',
      topics: [...P],
      patterns: ['Bayes with base rates'],
      domains: ['Healthcare'],
      summary: 'Positive predictive value across prevalences for a fixed sensitivity/specificity.',
      description: md('For sensitivity `sens`, specificity `spec` and a list of prevalences, return the probability that a positive result is a true positive for each prevalence, rounded to 4.'),
      hints: ['PPV = sens·prev / (sens·prev + (1−spec)·(1−prev)).'],
      signature: 'ppv(sens: float, spec: float, prevalences: list[float]) -> list[float]',
      solution: code`def ppv(sens, spec, prevalences):
    return [round(sens * p / (sens * p + (1 - spec) * (1 - p)), 4) for p in prevalences]
`,
      explanation: md('A 99%-accurate test for a 1-in-1000 condition is mostly false alarms — base-rate neglect is the most common probability mistake in products (fraud alerts, spam filters).'),
      tests: [
        ex('Example', 0.99, 0.99, [0.001, 0.01, 0.1]),
        hid('Perfect specificity', 0.8, 1.0, [0.01]),
        hid('Coin-flip test', 0.5, 0.5, [0.2, 0.7]),
      ],
    }),

    datasci({
      id: 'ds-markov-stationary',
      title: 'Long-Run Share of Each App Screen (Stationary Distribution)',
      difficulty: 'Medium',
      topics: [...P, 'Linear Algebra'],
      patterns: ['Solve πP = π, Σπ = 1'],
      domains: ['Product analytics'],
      summary: 'Stationary distribution of a navigation Markov chain.',
      description: md('`P[i][j]` is the probability of moving from screen i to j. Return the stationary distribution (4 decimals) by solving the linear system πP = π with Σπ = 1, and the expected number of steps to return to screen 0 (1/π₀, 2 decimals).'),
      hints: ['Stack (Pᵀ − I) with a row of ones and solve with least squares.'],
      signature: 'stationary(P: list[list[float]]) -> list',
      solution: code`import numpy as np

def stationary(P):
    P = np.asarray(P, float)
    n = len(P)
    A = np.vstack([P.T - np.eye(n), np.ones(n)])
    b = np.zeros(n + 1); b[-1] = 1
    pi = np.linalg.lstsq(A, b, rcond=None)[0]
    return [np.round(pi, 4).tolist(), round(float(1 / pi[0]), 2)]
`,
      explanation: md('The stationary distribution is the left eigenvector for eigenvalue 1; adding the normalisation row makes it a well-posed linear system. Expected return time is its reciprocal (Kac’s lemma).'),
      tests: [
        ex('Example', [[0.5, 0.5, 0], [0.2, 0.6, 0.2], [0, 0.5, 0.5]]),
        hid('Two states', [[0.9, 0.1], [0.5, 0.5]]),
        hid('Cycle', [[0, 1, 0], [0, 0, 1], [1, 0, 0]]),
      ],
    }),

    datasci({
      id: 'ds-coupon-collector',
      title: 'How Many Packs to Collect Every Sticker?',
      difficulty: 'Medium',
      topics: [...P, ...SIM],
      patterns: ['Linearity of expectation (harmonic numbers)'],
      domains: ['Gaming'],
      summary: 'Expected draws to see all n equally likely items, exact and simulated.',
      description: md('Return `[exact, simulated]`: exact expected draws `n·H_n` rounded to 4, and the mean over `trials` simulations using `rng = np.random.default_rng(seed)` where each trial draws `rng.integers(n)` one at a time until all n items were seen (rounded to 2).'),
      hints: ['After collecting i items, the wait for a new one is geometric with mean n/(n−i).'],
      signature: 'coupons(n: int, trials: int, seed: int) -> list[float]',
      solution: code`import numpy as np

def coupons(n, trials, seed):
    exact = n * sum(1 / i for i in range(1, n + 1))
    rng = np.random.default_rng(seed)
    total = 0
    for _ in range(trials):
        seen, draws = set(), 0
        while len(seen) < n:
            seen.add(int(rng.integers(n)))
            draws += 1
        total += draws
    return [round(exact, 4), round(total / trials, 2)]
`,
      explanation: md('Linearity of expectation splits the hard problem into n easy geometric waits; the last few items dominate (n/1 for the final one). Same math estimates "time to see every user at least once" in A/A tests.'),
      tests: [
        ex('Example', 6, 2000, 5),
        hid('Two items', 2, 3000, 11),
        hid('Ten items', 10, 1000, 2),
      ],
    }),

    datasci({
      id: 'ds-clt-sampling',
      title: 'The Central Limit Theorem, Measured',
      difficulty: 'Medium',
      topics: [...SIM, 'Descriptive Statistics'],
      patterns: ['Sampling distribution of the mean'],
      domains: ['Experimentation'],
      summary: 'Means of exponential samples: compare the simulated std of the mean with σ/√n.',
      description: md('Draw `reps` samples of size `n` from Exponential(scale=`scale`) with `np.random.default_rng(seed).exponential(scale, size=(reps, n))`. Return `[mean_of_means, std_of_means (ddof=1), theory_se, skew_of_means]` rounded to 4, where theory_se = scale/√n and skew uses `scipy.stats.skew`.'),
      hints: ['Row means are the sampling distribution; their spread should approach σ/√n and their skew shrink like 2/√n.'],
      signature: 'clt(n: int, reps: int, scale: float, seed: int) -> list[float]',
      solution: code`import numpy as np
from scipy.stats import skew

def clt(n, reps, scale, seed):
    m = np.random.default_rng(seed).exponential(scale, size=(reps, n)).mean(axis=1)
    r = lambda v: round(float(v), 4)
    return [r(m.mean()), r(m.std(ddof=1)), r(scale / np.sqrt(n)), r(skew(m))]
`,
      explanation: md('Even a strongly skewed population gives nearly normal sample means for moderate n; the standard error shrinks with √n, which is why quadrupling an experiment only halves its noise.'),
      tests: [
        ex('Example', 30, 5000, 2.0, 0),
        hid('Tiny samples stay skewed', 2, 20000, 1.0, 3),
        hid('Large samples', 200, 3000, 5.0, 8),
      ],
    }),
  ],
};
