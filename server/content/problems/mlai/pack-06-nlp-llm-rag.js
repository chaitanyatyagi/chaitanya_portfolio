// ML & AI pack 06 — NLP, LLMs and retrieval-augmented generation: TF-IDF,
// BPE, n-gram perplexity, decoding (temperature / top-k / top-p, beam
// search), BLEU and ROUGE-L, embeddings retrieval, chunking, BM25, hybrid
// fusion, MMR, positional encodings, context packing, and the LLM-serving
// arithmetic (KV cache, LoRA parameters) that GenAI interviews now ask.
import { mlai, md, code, ex, hid } from './define.js';

const NLP = ['NLP'];
const LLM = ['LLMs & Generative AI'];
const RAG = ['Retrieval & RAG'];

export default {
  problems: [
    mlai({
      id: 'ml-tfidf',
      title: 'TF-IDF from Scratch (Matching scikit-learn’s Defaults)',
      difficulty: 'Medium',
      topics: [...NLP, 'Feature Engineering'],
      patterns: ['Smooth idf + L2 row normalisation'],
      domains: ['Search'],
      summary: 'Tokenise, build the vocabulary, weight by smoothed IDF and normalise each document.',
      description: md('Tokens are lowercase matches of `[a-z0-9]{2,}` (two or more characters, like sklearn’s default pattern). Vocabulary sorted alphabetically. tf = raw count; idf = ln((1 + n)/(1 + df)) + 1; each row L2-normalised (all-zero rows stay zero). Return `[vocab, matrix]` (4 decimals).'),
      hints: ['`re.findall(r"[a-z0-9]{2,}", doc.lower())`. Compare with `TfidfVectorizer().fit_transform(docs)`.'],
      signature: 'tfidf(docs: list[str]) -> list',
      solution: code`import math
import re
from collections import Counter
import numpy as np

def tfidf(docs):
    toks = [re.findall(r"[a-z0-9]{2,}", d.lower()) for d in docs]
    vocab = sorted({t for ts in toks for t in ts})
    idx = {t: i for i, t in enumerate(vocab)}
    n = len(docs)
    df = Counter(t for ts in toks for t in set(ts))
    idf = np.array([math.log((1 + n) / (1 + df[t])) + 1 for t in vocab])
    M = np.zeros((n, len(vocab)))
    for r, ts in enumerate(toks):
        for t, c in Counter(ts).items():
            M[r, idx[t]] = c
    M *= idf
    norms = np.linalg.norm(M, axis=1, keepdims=True)
    M = np.divide(M, norms, out=np.zeros_like(M), where=norms > 0)
    return [vocab, np.round(M, 4).tolist()]
`,
      explanation: md('TF-IDF up-weights words frequent in a document but rare in the corpus; smoothing (+1) avoids division by zero and keeps every term’s idf ≥ 1. L2 normalisation makes cosine similarity a plain dot product — still a strong retrieval baseline.'),
      tests: [
        ex('Example', ['The cat sat on the mat.', 'The dog sat.', 'Cats and dogs!']),
        hid('Single-character tokens dropped', ['a b c', 'I am ok']),
        hid('Repeated terms', ['spam spam spam eggs', 'eggs']),
      ],
    }),

    mlai({
      id: 'ml-bpe-merges',
      title: 'Learn Byte-Pair Encoding Merges',
      difficulty: 'Hard',
      topics: [...NLP, ...LLM],
      patterns: ['Count adjacent symbol pairs, merge the most frequent'],
      domains: ['LLMs'],
      summary: 'Train k BPE merges from a word-frequency table and tokenise a new word with them.',
      description: md('Each word starts as its characters plus an end marker `</w>`. Repeat `k` times: count adjacent symbol pairs weighted by word frequency, merge the most frequent pair everywhere (ties → lexicographically smallest pair as a tuple). Stop early if no pair occurs. Return `[merges, segmentation]` where merges are `[a, b]` pairs in order and segmentation is `word` (plus `</w>`) tokenised by applying the merges in learned order.'),
      hints: ['Merging is left-to-right and non-overlapping: "a a a" with merge (a, a) → "aa a".'],
      signature: 'bpe(freqs: dict, k: int, word: str) -> list',
      solution: code`from collections import Counter

def _merge(sym, a, b):
    out, i = [], 0
    while i < len(sym):
        if i + 1 < len(sym) and sym[i] == a and sym[i + 1] == b:
            out.append(a + b)
            i += 2
        else:
            out.append(sym[i])
            i += 1
    return out

def bpe(freqs, k, word):
    vocab = {w: list(w) + ["</w>"] for w in freqs}
    merges = []
    for _ in range(k):
        pairs = Counter()
        for w, sym in vocab.items():
            for p in zip(sym, sym[1:]):
                pairs[p] += freqs[w]
        if not pairs:
            break
        best = min(pairs, key=lambda p: (-pairs[p], p))
        merges.append(list(best))
        vocab = {w: _merge(sym, *best) for w, sym in vocab.items()}
    seg = list(word) + ["</w>"]
    for a, b in merges:
        seg = _merge(seg, a, b)
    return [merges, seg]
`,
      explanation: md('BPE builds a subword vocabulary bottom-up: frequent words become single tokens, rare ones split into pieces, and nothing is ever out-of-vocabulary. GPT-style tokenisers run the same algorithm on bytes; tie-breaking and merge order are what make tokenisation deterministic.'),
      tests: [
        ex('Example', { low: 5, lower: 2, newest: 6, widest: 3 }, 6, 'lowest'),
        hid('Early stop', { a: 1 }, 5, 'aa'),
        hid('Overlapping pairs', { aaa: 4, ab: 1 }, 2, 'aaaa'),
      ],
    }),

    mlai({
      id: 'ml-bigram-perplexity',
      title: 'Bigram Language Model and Perplexity',
      difficulty: 'Medium',
      topics: [...NLP, ...LLM, 'Probability & Statistics'],
      patterns: ['Add-k smoothing over a closed vocabulary'],
      domains: ['NLP'],
      summary: 'Train add-k bigram probabilities with sentence markers and score held-out text.',
      description: md('Lowercase, split on whitespace. Each sentence is wrapped as `<s> … </s>`. Vocabulary V = training tokens ∪ {`</s>`, `<unk>`}; test tokens not in training become `<unk>`. P(w | v) = (count(v, w) + k) / (count(v) + k·|V|) where count(v) counts v as a bigram *history*. Return `[perplexity, log_prob_per_sentence]`: perplexity = exp(−Σ log P / N) over all predicted test tokens (including `</s>`), and the natural-log probability of each test sentence (4 decimals).'),
      hints: ['`<s>` is a history but never predicted, so it isn’t in V.'],
      signature: 'bigram_ppl(train: list[str], test: list[str], k: float) -> list',
      solution: code`import math
from collections import Counter

def bigram_ppl(train, test, k):
    sents = [["<s>"] + s.lower().split() + ["</s>"] for s in train]
    vocab = {t for s in sents for t in s[1:]} | {"</s>", "<unk>"}
    big, hist = Counter(), Counter()
    for s in sents:
        for a, b in zip(s, s[1:]):
            big[(a, b)] += 1
            hist[a] += 1
    V = len(vocab)
    total, N, per = 0.0, 0, []
    for s in test:
        toks = ["<s>"] + [t if t in vocab else "<unk>" for t in s.lower().split()] + ["</s>"]
        lp = sum(math.log((big[(a, b)] + k) / (hist[a] + k * V)) for a, b in zip(toks, toks[1:]))
        per.append(round(lp, 4))
        total += lp
        N += len(toks) - 1
    return [round(math.exp(-total / N), 4), per]
`,
      explanation: md('Perplexity is the exponentiated average negative log-likelihood — the effective number of choices the model is unsure between. Smoothing keeps unseen bigrams from making perplexity infinite; LLM evaluation uses exactly the same quantity over subword tokens.'),
      tests: [
        ex('Example', ['the cat sat', 'the dog sat', 'a cat ran'], ['the cat ran', 'a dog sat'], 1),
        hid('Unknown words', ['hello world'], ['hello there friend'], 0.5),
        hid('Seen sentence', ['x y', 'x y'], ['x y'], 0.01),
      ],
    }),

    mlai({
      id: 'ml-sampling-filters',
      title: 'Decoding Knobs: Temperature, Top-k and Top-p (Nucleus)',
      difficulty: 'Medium',
      topics: [...LLM, 'Probability & Statistics'],
      patterns: ['Scale logits, filter, renormalise'],
      domains: ['LLMs'],
      summary: 'Produce the final sampling distribution an LLM decoder would draw from.',
      description: md('Given `logits` over a vocabulary: if temperature = 0 return a one-hot on the argmax (lowest index on ties). Otherwise softmax(logits / T); keep the top `top_k` tokens (0 = no limit; ties at the cut → lower index); then keep the smallest prefix of the remaining tokens sorted by probability (desc, ties → lower index) whose cumulative probability ≥ `top_p` (renormalising after top-k first). Return the final distribution over the full vocabulary (4 decimals).'),
      hints: ['Top-k and top-p compose: k bounds the candidate count, p trims the long tail adaptively.'],
      signature: 'sample_dist(logits: list[float], temperature: float, top_k: int, top_p: float) -> list[float]',
      solution: code`import numpy as np

def sample_dist(logits, temperature, top_k, top_p):
    z = np.asarray(logits, float)
    n = len(z)
    if temperature == 0:
        out = np.zeros(n); out[int(np.argmax(z))] = 1
        return out.tolist()
    z = z / temperature
    p = np.exp(z - z.max()); p /= p.sum()
    order = sorted(range(n), key=lambda i: (-p[i], i))
    keep = order[:top_k] if top_k > 0 else order
    q = np.zeros(n); q[keep] = p[keep]; q /= q.sum()
    cum, final = 0.0, []
    for i in sorted(keep, key=lambda i: (-q[i], i)):
        final.append(i)
        cum += q[i]
        if cum >= top_p - 1e-12:
            break
    r = np.zeros(n); r[final] = q[final]; r /= r.sum()
    return np.round(r, 4).tolist()
`,
      explanation: md('Low temperature sharpens toward greedy decoding; high temperature flattens toward uniform. Top-p adapts the candidate set to the model’s confidence: one token when it is sure, many when it isn’t — usually better than a fixed k.'),
      tests: [
        ex('Example', [2.0, 1.0, 0.5, 0.1, -1.0], 1.0, 0, 0.9),
        hid('Greedy', [0.1, 3, 3, -2], 0, 0, 1),
        hid('Top-k then top-p with temperature', [1, 2, 3, 4, 5], 2.0, 3, 0.6),
      ],
    }),

    mlai({
      id: 'ml-beam-search',
      title: 'Beam Search with Length Normalisation',
      difficulty: 'Hard',
      topics: [...LLM, ...NLP],
      patterns: ['Keep the best B partial hypotheses by summed log-prob'],
      domains: ['LLMs'],
      summary: 'Decode from a bigram "model" given as a transition table; finished beams are length-normalised.',
      description: md('`probs[a][b]` is P(next = b | last = a) over tokens named by strings; decoding starts from `"<s>"` and ends when `"</s>"` is produced. At each step expand every live beam with every next token of positive probability, keep the top `B` by total log-prob (ties → lexicographically smaller token sequence). Hypotheses ending in `</s>` move to the finished list (they don’t use beam slots afterwards). Stop after `max_len` tokens or when no live beams remain; unfinished beams are then finished as-is. Score = total log-prob / (length^α) where length counts generated tokens including `</s>`. Return `[best_tokens_without_markers, score]` (score 4 decimals).'),
      hints: ['Without length normalisation (α = 0) beam search prefers short outputs, because every token multiplies in a probability ≤ 1.'],
      signature: 'beam_search(probs: dict, B: int, max_len: int, alpha: float) -> list',
      solution: code`import math

def beam_search(probs, B, max_len, alpha):
    live, done = [(0.0, ["<s>"])], []
    for _ in range(max_len):
        cand = []
        for lp, seq in live:
            for tok, p in probs.get(seq[-1], {}).items():
                if p > 0:
                    cand.append((lp + math.log(p), seq + [tok]))
        cand.sort(key=lambda c: (-c[0], c[1]))
        live = []
        for c in cand[:B]:
            (done if c[1][-1] == "</s>" else live).append(c)
        if not live:
            break
    done += live
    score = lambda c: c[0] / ((len(c[1]) - 1) ** alpha)
    best = max(done, key=lambda c: (score(c), [-ord(ch) for ch in " ".join(c[1])]))
    toks = [t for t in best[1] if t not in ("<s>", "</s>")]
    return [toks, round(score(best), 4)]
`,
      explanation: md('Greedy decoding can commit to a locally likely token that leads nowhere; beam search keeps B alternatives. Length normalisation (α ≈ 0.6–1) counteracts the bias toward short sequences. LLM chat mostly samples instead, but translation and constrained generation still use beams.'),
      tests: [
        ex('Example', { '<s>': { the: 0.5, a: 0.4, '</s>': 0.1 }, the: { cat: 0.6, dog: 0.4 }, a: { cat: 0.9, '</s>': 0.1 }, cat: { '</s>': 0.7, sat: 0.3 }, dog: { '</s>': 1.0 }, sat: { '</s>': 1.0 } }, 2, 4, 1.0),
        hid('Raw log-prob (alpha = 0)', { '<s>': { x: 0.6, '</s>': 0.4 }, x: { y: 0.9, '</s>': 0.1 }, y: { '</s>': 1.0 } }, 2, 5, 0),
        hid('Max length cuts off', { '<s>': { a: 1.0 }, a: { a: 1.0 } }, 1, 3, 1.0),
      ],
    }),

    mlai({
      id: 'ml-sentence-bleu',
      title: 'Sentence BLEU with Clipped Counts and Brevity Penalty',
      difficulty: 'Medium',
      topics: [...NLP, 'Model Evaluation & Metrics'],
      patterns: ['Modified n-gram precision, geometric mean, BP'],
      domains: ['NLP'],
      summary: 'BLEU-N against multiple references, with optional +1 smoothing for higher-order n-grams.',
      description: md('Tokens are whitespace-split. For n = 1..N, modified precision pₙ = Σ min(count_cand(g), max_ref count(g)) / Σ count_cand(g). With `smooth`, add 1 to numerator and denominator for n ≥ 2 (Lin & Och). BP = 1 if c > r else exp(1 − r/c), where r is the reference length closest to c (ties → shorter). BLEU = BP·exp(mean log pₙ); 0 if any pₙ is 0 or the candidate is empty. Return `[bleu, precisions]` (4 decimals).'),
      hints: ['Clipping stops "the the the the" from scoring perfect unigram precision.'],
      signature: 'bleu(candidate: str, references: list[str], N: int, smooth: bool) -> list',
      solution: code`import math
from collections import Counter

def _ngrams(t, n):
    return Counter(tuple(t[i:i + n]) for i in range(len(t) - n + 1))

def bleu(candidate, references, N, smooth):
    c = candidate.split()
    refs = [r.split() for r in references]
    if not c:
        return [0.0, [0.0] * N]
    precs = []
    for n in range(1, N + 1):
        cand = _ngrams(c, n)
        mx = Counter()
        for r in refs:
            for g, v in _ngrams(r, n).items():
                mx[g] = max(mx[g], v)
        num = sum(min(v, mx[g]) for g, v in cand.items())
        den = sum(cand.values())
        if smooth and n >= 2:
            num, den = num + 1, den + 1
        precs.append(num / den if den else 0.0)
    r = min((abs(len(x) - len(c)), len(x)) for x in refs)[1]
    bp = 1.0 if len(c) > r else math.exp(1 - r / len(c))
    score = 0.0 if min(precs) == 0 else bp * math.exp(sum(math.log(p) for p in precs) / N)
    return [round(score, 4), [round(p, 4) for p in precs]]
`,
      explanation: md('BLEU rewards n-gram overlap with references and penalises short outputs (precision alone would favour one-word answers). Sentence-level BLEU is noisy and zero without smoothing whenever a 4-gram is missing — corpus BLEU or chrF/COMET are preferred for evaluation.'),
      tests: [
        ex('Example', 'the cat is on the mat', ['the cat is on the mat today', 'there is a cat on the mat'], 4, false),
        hid('Clipping', 'the the the the', ['the cat'], 2, false),
        hid('Smoothing short candidate', 'a cat', ['a cat sat on a mat'], 4, true),
      ],
    }),

    mlai({
      id: 'ml-rouge-l',
      title: 'ROUGE-L via Longest Common Subsequence',
      difficulty: 'Easy',
      topics: [...NLP, 'Model Evaluation & Metrics'],
      patterns: ['LCS dynamic programming'],
      domains: ['Summarisation'],
      summary: 'Precision, recall and F1 of the LCS between a summary and a reference.',
      description: md('Lowercase and whitespace-split. LCS length via DP; precision = LCS/len(candidate), recall = LCS/len(reference), F1 = 2PR/(P + R) (0 when P + R = 0 or either text is empty). Return `[precision, recall, f1, lcs_tokens]` (4 decimals) where lcs_tokens is one LCS (reconstructed preferring to move up in the DP table on ties, i.e. skip a candidate token first).'),
      hints: ['Backtrack from dp[m][n]: if tokens match take it; else go to the larger of dp[i−1][j] and dp[i][j−1], preferring dp[i−1][j] on ties.'],
      signature: 'rouge_l(candidate: str, reference: str) -> list',
      solution: code`def rouge_l(candidate, reference):
    a, b = candidate.lower().split(), reference.lower().split()
    m, n = len(a), len(b)
    dp = [[0] * (n + 1) for _ in range(m + 1)]
    for i in range(1, m + 1):
        for j in range(1, n + 1):
            dp[i][j] = dp[i - 1][j - 1] + 1 if a[i - 1] == b[j - 1] else max(dp[i - 1][j], dp[i][j - 1])
    i, j, seq = m, n, []
    while i and j:
        if a[i - 1] == b[j - 1]:
            seq.append(a[i - 1]); i -= 1; j -= 1
        elif dp[i - 1][j] >= dp[i][j - 1]:
            i -= 1
        else:
            j -= 1
    L = dp[m][n]
    p = L / m if m else 0.0
    r = L / n if n else 0.0
    f = 2 * p * r / (p + r) if p + r else 0.0
    return [round(p, 4), round(r, 4), round(f, 4), seq[::-1]]
`,
      explanation: md('ROUGE-L credits in-order overlap without requiring contiguity, which suits summaries that paraphrase. Like BLEU it measures surface overlap, not meaning — LLM-as-judge or embedding metrics complement it.'),
      tests: [
        ex('Example', 'the police killed the gunman', 'police kill the gunman'),
        hid('No overlap', 'alpha beta', 'gamma delta'),
        hid('Empty candidate', '', 'some reference'),
      ],
    }),

    mlai({
      id: 'ml-cosine-retrieval',
      title: 'Embedding Retrieval: Cosine Top-k with a Score Threshold',
      difficulty: 'Easy',
      topics: [...RAG, 'Linear Algebra'],
      patterns: ['Normalise once, matrix-multiply, argsort'],
      domains: ['RAG'],
      summary: 'Rank documents for several queries by cosine similarity; drop low-similarity hits.',
      description: md('For each query return the top `k` document indices by cosine similarity (ties → lower index), keeping only those with similarity ≥ `min_score`, as `[[index, score]…]` (score 4 decimals). Zero vectors have similarity 0 to everything.'),
      hints: ['Normalise rows with a safe divide, then `Q @ D.T`; `np.lexsort((idx, -scores))` gives the tie-break.'],
      signature: 'retrieve(queries: list[list[float]], docs: list[list[float]], k: int, min_score: float) -> list',
      solution: code`import numpy as np

def _unit(A):
    n = np.linalg.norm(A, axis=1, keepdims=True)
    return np.divide(A, n, out=np.zeros_like(A), where=n > 0)

def retrieve(queries, docs, k, min_score):
    Q, D = _unit(np.asarray(queries, float)), _unit(np.asarray(docs, float))
    S = Q @ D.T
    out = []
    for row in S:
        order = sorted(range(len(row)), key=lambda i: (-round(row[i], 12), i))[:k]
        out.append([[i, round(float(row[i]), 4)] for i in order if row[i] >= min_score - 1e-12])
    return out
`,
      explanation: md('Dense retrieval is nearest-neighbour search in embedding space; normalising makes cosine a dot product (what vector databases index). A similarity floor lets a RAG system say "no relevant context" instead of stuffing the prompt with noise.'),
      tests: [
        ex('Example', [[1, 0, 0], [0.5, 0.5, 0]], [[1, 0, 0], [0.9, 0.1, 0], [0, 1, 0], [0, 0, 1]], 2, 0.1),
        hid('Zero vectors', [[0, 0]], [[1, 0], [0, 0]], 2, 0),
        hid('Threshold filters all', [[1, 0]], [[0, 1], [-1, 0]], 2, 0.5),
      ],
    }),

    mlai({
      id: 'ml-chunk-overlap',
      title: 'Chunk Documents with Overlap for RAG',
      difficulty: 'Medium',
      topics: [...RAG],
      patterns: ['Sliding window with stride = size − overlap'],
      domains: ['RAG'],
      summary: 'Word-based chunks with overlap that never emit a redundant tail chunk.',
      description: md('Split `text` on whitespace into words. Chunks have at most `size` words; consecutive chunks start `size − overlap` words apart. Stop once a chunk reaches the last word (don’t emit a final chunk fully contained in the previous one). If `overlap ≥ size` return `{"error": "overlap must be smaller than size"}`. Return `[[start_word_index, chunk_text]…]`.'),
      hints: ['Loop `start` from 0 in steps of `size − overlap`, break after the chunk whose end reaches len(words).'],
      signature: 'chunk(text: str, size: int, overlap: int) -> list',
      solution: code`def chunk(text, size, overlap):
    if overlap >= size:
        return {"error": "overlap must be smaller than size"}
    words = text.split()
    out, start = [], 0
    while start < len(words):
        out.append([start, " ".join(words[start:start + size])])
        if start + size >= len(words):
            break
        start += size - overlap
    return out
`,
      explanation: md('Chunk size trades retrieval precision (small chunks) against context (large chunks); overlap keeps a sentence split across a boundary retrievable from either side. Real pipelines chunk on tokens and respect headings or sentences, but the stride arithmetic is the same.'),
      tests: [
        ex('Example', 'one two three four five six seven eight nine ten', 4, 1),
        hid('Exact fit', 'a b c d', 2, 0),
        hid('Bad overlap', 'x y z', 2, 2),
        hid('Empty text', '', 3, 1),
      ],
    }),

    mlai({
      id: 'ml-bm25',
      title: 'BM25 Ranking from Scratch',
      difficulty: 'Medium',
      topics: [...RAG, ...NLP],
      patterns: ['Saturating tf, document length normalisation'],
      domains: ['Search'],
      summary: 'Score documents for a query with Okapi BM25 (k1, b) and the non-negative idf.',
      description: md('Lowercase, whitespace-split. idf(t) = ln((N − df + 0.5)/(df + 0.5) + 1). score(d) = Σ over query terms (with repeats) idf·tf·(k1 + 1) / (tf + k1·(1 − b + b·|d|/avgdl)). Return `[[doc_index, score]…]` for docs with score > 0, sorted by score desc (ties → index), 4 decimals.'),
      hints: ['The +1 inside the log keeps idf positive even for terms in more than half the documents.'],
      signature: 'bm25(docs: list[str], query: str, k1: float, b: float) -> list',
      solution: code`import math
from collections import Counter

def bm25(docs, query, k1, b):
    toks = [d.lower().split() for d in docs]
    N = len(toks)
    avg = sum(len(t) for t in toks) / N
    df = Counter(w for t in toks for w in set(t))
    out = []
    for i, t in enumerate(toks):
        tf = Counter(t)
        s = 0.0
        for q in query.lower().split():
            if tf[q]:
                idf = math.log((N - df[q] + 0.5) / (df[q] + 0.5) + 1)
                s += idf * tf[q] * (k1 + 1) / (tf[q] + k1 * (1 - b + b * len(t) / avg))
        if s > 0:
            out.append([i, round(s, 4)])
    return sorted(out, key=lambda r: (-r[1], r[0]))
`,
      explanation: md('BM25 is TF-IDF with two fixes: term frequency saturates (the 10th mention adds little), and long documents are normalised so they don’t win by sheer size. It remains the lexical half of most hybrid RAG retrievers.'),
      tests: [
        ex('Example', ['the quick brown fox', 'the lazy dog', 'quick quick quick fox jumps over the lazy dog'], 'quick fox', 1.5, 0.75),
        hid('No length normalisation', ['a a a a b', 'a b'], 'a', 1.2, 0),
        hid('No matches', ['x y'], 'z', 1.5, 0.75),
      ],
    }),

    mlai({
      id: 'ml-reciprocal-rank-fusion',
      title: 'Hybrid Search with Reciprocal Rank Fusion',
      difficulty: 'Easy',
      topics: [...RAG],
      patterns: ['Σ 1/(k + rank)'],
      domains: ['RAG'],
      summary: 'Merge a keyword ranking and a vector ranking without calibrating their scores.',
      description: md('Each ranking is a list of doc ids, best first (ranks start at 1). RRF score(d) = Σ over rankings containing d of 1/(k + rank). Return the top `n` as `[[id, score]…]` sorted by score desc (ties → id ascending), score 6 decimals.'),
      hints: ['Docs missing from a ranking simply get no contribution from it.'],
      signature: 'rrf(rankings: list[list[str]], k: int, n: int) -> list',
      solution: code`from collections import defaultdict

def rrf(rankings, k, n):
    s = defaultdict(float)
    for r in rankings:
        seen = set()
        for rank, d in enumerate(r, start=1):
            if d not in seen:
                seen.add(d)
                s[d] += 1 / (k + rank)
    return [[d, round(v, 6)] for d, v in sorted(s.items(), key=lambda t: (-t[1], t[0]))[:n]]
`,
      explanation: md('BM25 scores and cosine similarities live on different scales; RRF uses only ranks, so it needs no normalisation and is robust to outlier scores. k ≈ 60 dampens the advantage of the very top positions.'),
      tests: [
        ex('Example', [['d1', 'd2', 'd3', 'd4'], ['d3', 'd1', 'd5']], 60, 3),
        hid('Single ranking', [['a', 'b']], 1, 5),
        hid('Duplicate within a ranking', [['x', 'x', 'y'], ['y']], 0, 2),
      ],
    }),

    mlai({
      id: 'ml-mmr',
      title: 'Maximal Marginal Relevance for Diverse Context',
      difficulty: 'Medium',
      topics: [...RAG],
      patterns: ['Greedy λ·relevance − (1 − λ)·max similarity to selected'],
      domains: ['RAG'],
      summary: 'Select k passages that are relevant to the query but not redundant with each other.',
      description: md('Using cosine similarity, greedily pick k documents: each step choose argmax of λ·sim(q, d) − (1 − λ)·max_{s ∈ selected} sim(d, s) (the second term is 0 when nothing is selected yet); ties → lower index. Return the selected indices in pick order.'),
      hints: ['λ = 1 is plain top-k by relevance; λ = 0 picks the most mutually dissimilar set.'],
      signature: 'mmr(query: list[float], docs: list[list[float]], k: int, lam: float) -> list[int]',
      solution: code`import numpy as np

def mmr(query, docs, k, lam):
    D = np.asarray(docs, float)
    D = D / np.linalg.norm(D, axis=1, keepdims=True)
    q = np.asarray(query, float); q = q / np.linalg.norm(q)
    rel, sim = D @ q, D @ D.T
    chosen = []
    while len(chosen) < min(k, len(D)):
        best, best_s = None, -np.inf
        for i in range(len(D)):
            if i in chosen:
                continue
            red = max(sim[i, j] for j in chosen) if chosen else 0.0
            s = lam * rel[i] - (1 - lam) * red
            if s > best_s + 1e-12:
                best, best_s = i, s
        chosen.append(best)
    return chosen
`,
      explanation: md('Top-k retrieval often returns five near-duplicates of the same paragraph, wasting the context window. MMR trades a little relevance for coverage so the LLM sees distinct evidence.'),
      tests: [
        ex('Example', [1, 0], [[1, 0], [0.99, 0.1], [0.7, 0.7], [0, 1]], 3, 0.3),
        hid('Pure relevance', [1, 1], [[1, 0], [1, 1], [0.9, 1]], 2, 1.0),
        hid('k larger than docs', [0, 1], [[0, 1], [1, 0]], 5, 0.7),
      ],
    }),

    mlai({
      id: 'ml-sinusoidal-positions',
      title: 'Sinusoidal Positional Encodings',
      difficulty: 'Easy',
      topics: [...LLM, 'Deep Learning (NumPy)'],
      patterns: ['PE[pos, 2i] = sin(pos / 10000^(2i/d)), PE[pos, 2i+1] = cos(…)'],
      domains: ['LLMs'],
      summary: 'Build the Transformer’s fixed position matrix and the dot products between positions.',
      description: md('Return `[PE, dots]` for `n` positions and even dimension `d` (4 decimals): PE as above, and `dots[i]` = PE[0] · PE[i] for i = 0..n−1, which depends only on the offset.'),
      hints: ['Vectorise: positions as a column, frequencies as a row.'],
      signature: 'positional(n: int, d: int) -> list',
      solution: code`import numpy as np

def positional(n, d):
    pos = np.arange(n)[:, None]
    freq = 1 / 10000 ** (np.arange(0, d, 2) / d)
    PE = np.zeros((n, d))
    PE[:, 0::2] = np.sin(pos * freq)
    PE[:, 1::2] = np.cos(pos * freq)
    return [np.round(PE, 4).tolist(), np.round(PE @ PE[0], 4).tolist()]
`,
      explanation: md('Attention is permutation-invariant, so order must be injected. Sinusoids at geometric frequencies let relative offsets be expressed as linear functions of the encodings; modern LLMs mostly use rotary embeddings (RoPE), which apply the same frequencies as rotations.'),
      tests: [
        ex('Example', 4, 4),
        hid('Single position', 1, 6),
        hid('Wider model', 3, 8),
      ],
    }),

    mlai({
      id: 'ml-context-packing',
      title: 'Pack Retrieved Chunks into a Context Budget',
      difficulty: 'Medium',
      topics: [...RAG, ...LLM],
      patterns: ['Greedy by rank with a hard token budget and de-duplication'],
      domains: ['RAG'],
      summary: 'Fit the best chunks into the model’s window after reserving space for the prompt and the answer.',
      description: md('Budget = `window − system_tokens − question_tokens − answer_reserve`. Walk `chunks` (`{"id", "doc", "tokens", "score"}`) in score order (desc, ties → id) and include a chunk if it fits in the remaining budget, its score ≥ `min_score`, and fewer than `per_doc` chunks from its `doc` are already included; skip (don’t stop) when it doesn’t fit. Return `{"budget", "ids", "used"}` with ids in inclusion order. A negative budget returns `{"budget": b, "ids": [], "used": 0}`.'),
      hints: ['Skipping a large chunk can still let smaller lower-ranked ones fit — the greedy rule specified here is "skip and continue".'],
      signature: 'pack_context(chunks: list[dict], window: int, system_tokens: int, question_tokens: int, answer_reserve: int, min_score: float, per_doc: int) -> dict',
      solution: code`from collections import Counter

def pack_context(chunks, window, system_tokens, question_tokens, answer_reserve, min_score, per_doc):
    budget = window - system_tokens - question_tokens - answer_reserve
    if budget < 0:
        return {"budget": budget, "ids": [], "used": 0}
    left, ids, per = budget, [], Counter()
    for c in sorted(chunks, key=lambda c: (-c["score"], c["id"])):
        if c["score"] < min_score or per[c["doc"]] >= per_doc or c["tokens"] > left:
            continue
        ids.append(c["id"])
        per[c["doc"]] += 1
        left -= c["tokens"]
    return {"budget": budget, "ids": ids, "used": budget - left}
`,
      explanation: md('The context window is shared by instructions, the question, retrieved evidence and the answer itself. Reserving output tokens prevents truncated answers; a per-document cap keeps one long source from crowding out the rest.'),
      tests: [
        ex('Example', [{ id: 'a1', doc: 'A', tokens: 300, score: 0.9 }, { id: 'a2', doc: 'A', tokens: 250, score: 0.85 }, { id: 'b1', doc: 'B', tokens: 500, score: 0.8 }, { id: 'c1', doc: 'C', tokens: 120, score: 0.4 }, { id: 'a3', doc: 'A', tokens: 100, score: 0.7 }], 2000, 400, 100, 800, 0.5, 2),
        hid('Negative budget', [{ id: 'x', doc: 'X', tokens: 10, score: 1 }], 100, 80, 30, 10, 0, 1),
        hid('Skip large, take small', [{ id: 'big', doc: 'D', tokens: 900, score: 0.99 }, { id: 'small', doc: 'E', tokens: 50, score: 0.5 }], 1000, 100, 50, 200, 0, 3),
      ],
    }),

    mlai({
      id: 'ml-kv-cache-memory',
      title: 'KV-Cache Memory and the Effect of Grouped-Query Attention',
      difficulty: 'Medium',
      topics: [...LLM],
      patterns: ['2 · layers · kv_heads · head_dim · tokens · bytes'],
      domains: ['LLM serving'],
      summary: 'Size the KV cache for a serving config and find the max concurrent sequences in a memory budget.',
      description: md('For each config `{"layers", "q_heads", "kv_heads", "head_dim", "seq_len", "batch", "bytes"}` compute KV-cache bytes = 2·layers·kv_heads·head_dim·seq_len·batch·bytes. Return per config `[gib, mha_gib, max_batch]`: GiB (bytes / 2³⁰, 3 decimals), the same with kv_heads = q_heads (plain multi-head attention), and the largest batch whose cache fits in `budget_gib`.'),
      hints: ['The 2 is for keys and values. GQA shares each K/V head across q_heads/kv_heads query heads.'],
      signature: 'kv_cache(configs: list[dict], budget_gib: float) -> list',
      solution: code`def kv_cache(configs, budget_gib):
    out = []
    for c in configs:
        per_seq = 2 * c["layers"] * c["kv_heads"] * c["head_dim"] * c["seq_len"] * c["bytes"]
        mha = 2 * c["layers"] * c["q_heads"] * c["head_dim"] * c["seq_len"] * c["bytes"] * c["batch"]
        out.append([round(per_seq * c["batch"] / 2 ** 30, 3), round(mha / 2 ** 30, 3), int(budget_gib * 2 ** 30 // per_seq)])
    return out
`,
      explanation: md('During generation every past token’s keys and values are cached, so memory grows linearly with sequence length and batch — often exceeding the weights themselves. GQA/MQA cut it by sharing K/V heads; quantising the cache to 8 bits halves it again.'),
      tests: [
        ex('Example', [{ layers: 32, q_heads: 32, kv_heads: 8, head_dim: 128, seq_len: 8192, batch: 4, bytes: 2 }], 40),
        hid('Multi-query attention', [{ layers: 24, q_heads: 16, kv_heads: 1, head_dim: 64, seq_len: 2048, batch: 16, bytes: 2 }], 1),
        hid('Two configs', [{ layers: 80, q_heads: 64, kv_heads: 8, head_dim: 128, seq_len: 4096, batch: 1, bytes: 1 }, { layers: 2, q_heads: 2, kv_heads: 2, head_dim: 8, seq_len: 16, batch: 1, bytes: 4 }], 0.5),
      ],
    }),

    mlai({
      id: 'ml-lora-parameters',
      title: 'LoRA vs Full Fine-Tuning: Count the Trainable Parameters',
      difficulty: 'Easy',
      topics: [...LLM],
      patterns: ['r·(d_in + d_out) per adapted matrix'],
      domains: ['LLMs'],
      summary: 'Trainable parameters and their share for LoRA adapters on chosen projection matrices.',
      description: md('A model has `layers` identical blocks; `matrices` maps a projection name to `[d_in, d_out]`. LoRA with rank r on the names in `targets` adds A (d_in × r) and B (r × d_out) per targeted matrix per layer. Return `{"full": total params of all listed matrices across layers, "lora": trainable LoRA params, "share": lora/full (6 decimals), "merged_extra": params added at inference after merging (always 0)}`.'),
      hints: ['After training, BA can be added into W, so a merged LoRA model costs nothing extra at inference.'],
      signature: 'lora_params(layers: int, matrices: dict, targets: list[str], r: int) -> dict',
      solution: code`def lora_params(layers, matrices, targets, r):
    full = layers * sum(a * b for a, b in matrices.values())
    lora = layers * sum(r * (matrices[t][0] + matrices[t][1]) for t in targets)
    return {"full": full, "lora": lora, "share": round(lora / full, 6), "merged_extra": 0}
`,
      explanation: md('A rank-r update to a d × d matrix needs 2dr parameters instead of d² — under 1% for typical ranks — so fine-tuning fits on one GPU and many adapters can share one base model. Choosing which projections to adapt (q, v, or all) is the main quality/size knob.'),
      tests: [
        ex('Example', 32, { q: [4096, 4096], k: [4096, 1024], v: [4096, 1024], o: [4096, 4096] }, ['q', 'v'], 8),
        hid('All projections, higher rank', 2, { q: [512, 512], v: [512, 512] }, ['q', 'v'], 64),
        hid('No targets', 1, { w: [10, 10] }, [], 4),
      ],
    }),
  ],
};
