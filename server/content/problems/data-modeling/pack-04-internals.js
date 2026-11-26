// Data Modeling pack 04 — DBMS internals on the board (answer type 4): draw
// the graph a database engine builds (precedence, wait-for) and work a crash
// recovery. Graded against the computed graph / recovery plan.
import { boardCase, md } from './define.js';

const notation = 'Notation: `R1(A)` = T1 reads A · `W2(B)` = T2 writes B · `C1` = T1 commits.';
const SDE = { roles: ['Data Engineer'] };

export default {
  problems: [
    boardCase({
      ...SDE,
      id: 'dm-board-serializable-order',
      title: 'Precedence Graph: Find the Serial Order',
      difficulty: 'Medium',
      task: 'precedence',
      topics: ['Transactions & Concurrency'],
      domains: ['Banking'],
      summary: 'Draw the conflict graph of a three-transaction schedule and give an equivalent serial order.',
      description: md(
        '**Scenario.** A bank’s nightly batch interleaves three jobs. Before allowing this interleaving in production, the DBA must prove it is **conflict-serializable** — equivalent to running the jobs one after another.',
        '',
        '**Your job.** On the board, draw an edge Ti → Tj for every pair of conflicting operations (same item, at least one write) where Ti’s operation comes first. Then put the transactions in an equivalent serial order — or leave it empty if the graph has a cycle.',
        '',
        notation,
      ),
      ops: 'R1(X) W1(X) R2(X) R3(Y) W2(X) W3(Y) R2(Y) W2(Z) C1 C2 C3',
      order: ['T1', 'T3', 'T2'],
      hints: ['Look at X and Y separately.', 'Any order consistent with every edge is accepted.'],
      answer: { edges: [['T1', 'T2'], ['T3', 'T2']], fields: { order: ['T1', 'T3', 'T2'] } },
      explanation: md('On X, T1’s write precedes T2’s read and write: T1 → T2. On Y, T3’s write precedes T2’s read: T3 → T2. No cycle, so T1, T3, T2 (or T3, T1, T2) is an equivalent serial order.'),
    }),

    boardCase({
      ...SDE,
      id: 'dm-board-hidden-cycle',
      title: 'Precedence Graph: The Four-Way Cycle',
      difficulty: 'Hard',
      task: 'precedence',
      topics: ['Transactions & Concurrency'],
      domains: ['Inventory'],
      summary: 'Four transactions, no pair conflicting both ways — yet not serializable.',
      description: md(
        '**Scenario.** Four warehouse jobs touch stock records A–D. Each pair looks harmless in isolation; a reviewer approved the interleaving after checking pairs only.',
        '',
        '**Your job.** Draw the full precedence graph and decide: give an equivalent serial order, or leave it empty if none exists.',
        '',
        notation,
      ),
      ops: 'R1(A) R2(B) W1(A) R3(A) W2(B) R1(B) W3(C) R4(C) W4(D) R2(D) C1 C2 C3 C4',
      hints: ['Write down the conflict for each item A, B, C, D.', 'Follow the arrows: do they come back to where they started?'],
      answer: { edges: [['T1', 'T3'], ['T2', 'T1'], ['T3', 'T4'], ['T4', 'T2']], fields: { order: [] } },
      explanation: md('A: T1 → T3. B: T2 → T1. C: T3 → T4. D: T4 → T2. Together: T1 → T3 → T4 → T2 → T1, a cycle — so no serial order exists. Pairwise checks miss it; the graph doesn’t.'),
    }),

    boardCase({
      ...SDE,
      id: 'dm-board-deadlock',
      title: 'Wait-For Graph: Find the Deadlock and the Victim',
      difficulty: 'Medium',
      task: 'waitfor',
      topics: ['Transactions & Concurrency'],
      domains: ['General'],
      summary: 'Build the wait-for graph from a lock log, find the cycle, and pick the victim.',
      description: md(
        '**Scenario.** Four transactions request locks in the order below. `S1(A)` = T1 requests a shared lock on A; `X2(B)` = T2 requests an exclusive lock on B. A request is granted if no other transaction holds a conflicting lock (shared locks are compatible with each other); otherwise the requester **waits for every holder**, and a waiting transaction issues no further requests.',
        '',
        '**Your job.** Draw the wait-for graph (Ti → Tj when Ti waits for Tj). The database breaks deadlocks by aborting the **youngest transaction on the cycle** (highest number). Pick the victim, or “none” if there is no deadlock.',
      ),
      locks: 'S1(A) X2(B) S3(C) X1(B) X2(C) X3(A) X4(A)',
      hints: ['T1 waits for T2 on B; follow who waits for whom on C and A.', 'T4 waits too, but is it on the cycle?'],
      answer: { edges: [['T1', 'T2'], ['T2', 'T3'], ['T3', 'T1'], ['T4', 'T1']], fields: { victim: 'T3' } },
      explanation: md('T1 → T2 (B), T2 → T3 (C), T3 → T1 (A): a cycle. T4 waits for T1 but isn’t on the cycle, so aborting it wouldn’t help; the youngest on the cycle is T3. After T3 aborts, T2 gets C, finishes, and the rest proceed.'),
    }),

    boardCase({
      ...SDE,
      id: 'xdm-board-aries',
      title: 'ARIES Crash Recovery: Analysis, Redo, Undo',
      difficulty: 'Extreme',
      original: true,
      task: 'aries',
      topics: ['Recovery & Durability'],
      domains: ['General'],
      summary: 'Work the three recovery passes over a log with a fuzzy checkpoint.',
      description: md(
        '**Scenario.** The database crashed right after LSN 90. The log (shown on the board) includes a fuzzy checkpoint at LSN 30 holding the active-transaction table and the dirty-page table (page → recLSN, the first LSN that dirtied it).',
        '',
        '**Your job.** Run ARIES:',
        '1. **Analysis** — which transactions are *losers* (active at the crash: neither committed nor ended)?',
        '2. **Redo** — at which LSN does redo start? (the smallest recLSN in the dirty-page table after analysis, including pages first dirtied after the checkpoint)',
        '3. **Undo** — list the loser updates to roll back, in the order ARIES undoes them.',
      ),
      log: [
        { lsn: 10, txn: 'T1', type: 'update', page: 'P1' },
        { lsn: 20, txn: 'T2', type: 'update', page: 'P2' },
        { lsn: 30, type: 'checkpoint', att: ['T1', 'T2'], dpt: { P1: 10, P2: 20 } },
        { lsn: 40, txn: 'T1', type: 'commit' },
        { lsn: 50, txn: 'T3', type: 'update', page: 'P3' },
        { lsn: 60, txn: 'T2', type: 'update', page: 'P1' },
        { lsn: 70, txn: 'T1', type: 'end' },
        { lsn: 80, txn: 'T4', type: 'update', page: 'P4' },
        { lsn: 90, txn: 'T3', type: 'commit' },
      ],
      hints: ['T3 committed but never wrote an end record — is it a loser?', 'Undo goes backwards through the losers’ updates, newest first.'],
      answer: { edges: [], fields: { losers: ['T2', 'T4'], redo: 10, undo: [80, 60, 20] } },
      explanation: md('Analysis: T1 ended; T3 committed (a winner even without its end record); T2 and T4 are losers. Redo starts at min recLSN = 10 (P1). Undo walks the losers’ updates newest first: 80 (T4), 60 and 20 (T2), writing a compensation log record for each.'),
    }),
  ],
};
