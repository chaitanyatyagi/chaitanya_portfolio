// Problems removed from content. `npm run seed` unpublishes these ids (never
// deletes them), so their submissions, solves and points stay intact. Listed
// explicitly because problems created through the admin API live only in the
// database and must not be touched by the seed.
export const RETIRED_PROBLEMS = [
  // 2026-11-21: near-duplicates of the original pandas problems
  // (best-equipped-city, time-to-first-scroll, moving-revenue, longest-winning-streak).
  'ds-city-most-amenities', 'ds-time-between-events', 'ds-revenue-rolling-3m', 'ds-longest-win-streak',
  // 2026-11-26: multiple-choice, pick-a-fix and yes/no Data Modeling drills,
  // replaced by canvas design cases and drawn precedence graphs.
  'dm-nf-partial', 'dm-nf-transitive', 'dm-nf-3nf-not-bcnf', 'dm-nf-bcnf',
  'dm-surrogate-vs-natural', 'dm-lossless-rule', 'dm-denormalize-counter', 'dm-4nf-independent-facts',
  'dm-recover-dirty-commit', 'dm-recover-cascading', 'dm-recover-overwrite', 'dm-recover-strict',
  'dm-recover-three-way', 'dm-iso-write-skew', 'dm-iso-lost-update', 'dm-iso-phantom',
  'dm-2pl-guarantee', 'dm-mvcc-why', 'dm-deadlock-detect', 'dm-lsm-vs-btree',
  'dm-bloom-filter', 'dm-clustered-range', 'dm-wal-rule', 'dm-aries-phases',
  'dm-steal-no-force', 'dm-2pc-blocking', 'dm-flaw-csv-column', 'dm-flaw-fanout-shipping',
  'dm-flaw-scd2-natural-key', 'dm-flaw-polymorphic-fk', 'dm-flaw-nullable-parent', 'dm-flaw-hot-partition',
  'dm-er-associative-entity', 'dm-er-subtypes', 'dm-er-self-reference', 'dm-ci-no-double-booking',
  'dm-ci-soft-delete-unique', 'dm-ci-money-type', 'dm-ix-composite-order', 'dm-ix-covering',
  'dm-ix-partial', 'dm-ix-write-cost', 'dm-ix-partition-pruning', 'dm-dim-grain',
  'dm-dim-scd-type', 'dm-dim-semi-additive', 'dm-dim-junk', 'dm-dim-role-playing',
  'dm-dim-accumulating', 'dm-dim-factless', 'dm-dim-bridge', 'dm-wh-data-vault',
  'dm-wh-lake-partitioning', 'dm-wh-obt-vs-star', 'dm-ev-outbox', 'dm-ev-schema-evolution',
  'dm-ev-late-data', 'dm-kv-dynamo-keys', 'dm-kv-cassandra-query-first', 'dm-doc-embed-or-reference',
  'dm-doc-graph-fit', 'dm-rt-star-tree', 'dm-rt-upsert', 'dm-rt-time-column',
  'dm-rt-which-store',
  // 2026-11-27: drill-style Data Modeling problems, replaced by end-to-end
  // canvas cases (relational, warehouse, NoSQL keys, internals board).
  'dm-star-ads', 'dm-star-order-fanout', 'dm-star-trips-scd2', 'xdm-star-subscriptions',
  'dm-sched-two-way-conflict', 'dm-sched-one-direction', 'dm-sched-three-chain', 'dm-sched-three-cycle',
  'dm-sched-blind-writes', 'dm-sched-reads-only', 'dm-sched-four-txn', 'dm-btree-height',
  'dm-bnl-join-cost', 'dm-external-sort', 'dm-quorum-size', 'dm-consistent-hashing-moves',
  'dm-closure-basic', 'dm-closure-composite', 'dm-keys-chain', 'dm-keys-two-keys',
  'dm-keys-cycle', 'dm-keys-order-lines', 'dm-cover-duplicates', 'dm-cover-extraneous',
  'dm-normalize-enrollment', 'dm-normalize-order-lines', 'dm-normalize-teaches-bcnf', 'dm-normalize-teaches-3nf',
  'dm-normalize-shipments', 'dm-normalize-timesheets', 'xdm-bcnf-cascade', 'dm-keys-hidden',
  'dm-design-clinic', 'dm-design-library-fix', 'dm-design-cinema', 'dm-design-shop-orders',
  'dm-design-university', 'dm-design-ride-hailing', 'xdm-design-saas-tenancy',
];
