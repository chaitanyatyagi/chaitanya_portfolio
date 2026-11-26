// The four Data Modeling answer types (docs §13.2): how each is submitted,
// shown on the track page and in the studio.
export const ANSWER_TYPES = [
  {
    id: 'schema',
    name: 'Relational schema',
    tagline: 'Tables, keys, constraints and indexes',
    pattern: 'Relational schema',
    video: '/modeling/schema.mp4', poster: '/modeling/schema.jpg',
    steps: [
      'Read the brief and the data points it must store.',
      'Add tables (double-click the canvas) and drag data points onto them as columns.',
      'Pick each column’s type; mark primary keys, NOT NULL and UNIQUE in the inspector.',
      'Drag a table’s ⇢ onto its parent to add a foreign key; add composite UNIQUEs and ordered indexes.',
      'Check for instant feedback, then Submit — normal form, “never” rules and query budgets are graded.',
    ],
  },
  {
    id: 'warehouse',
    name: 'Warehouse model',
    tagline: 'Facts, dimensions, grain and SCD2 history',
    pattern: 'Warehouse model',
    video: '/modeling/warehouse.mp4', poster: '/modeling/warehouse.jpg',
    steps: [
      'Add fact and dimension tables (the + menu, or set Kind in the inspector).',
      'A fact’s primary key is its grain — pick it so no measure fans out.',
      'Give dimensions surrogate keys; link facts to them with ⇢.',
      'Where the brief needs history, make the dimension SCD2 with valid-from / valid-to columns.',
      'Submit — grain, fan-out, one-join dimensions and history are graded.',
    ],
  },
  {
    id: 'nosql',
    name: 'NoSQL key design',
    tagline: 'Partition and sort keys, secondary indexes',
    pattern: 'NoSQL keys',
    video: '/modeling/nosql.mp4', poster: '/modeling/nosql.jpg',
    steps: [
      'Read the access patterns: what each query filters on, ranges over and returns.',
      'Add tables or collections and drag in the attributes they store.',
      'Choose each table’s partition key and sort key in the inspector.',
      'Add secondary indexes for patterns the base key can’t serve.',
      'Submit — every pattern must be one query, with no hot partition.',
    ],
  },
  {
    id: 'board',
    name: 'Internals board',
    tagline: 'Precedence and wait-for graphs, crash recovery',
    pattern: 'Internals board',
    video: '/modeling/board.mp4', poster: '/modeling/board.jpg',
    steps: [
      'Study the schedule, lock log or write-ahead log on the left.',
      'Draw the graph: drag from one transaction to another to add an edge; click an edge to remove it.',
      'Fill the answer fields — a serial order, a deadlock victim, losers, redo LSN, undo order.',
      'Submit — the graph and every field are checked against what the engine computes.',
    ],
  },
];

export const TYPE_BY_ID = Object.fromEntries(ANSWER_TYPES.map((t) => [t.id, t]));
export const TYPE_BY_PATTERN = Object.fromEntries(ANSWER_TYPES.map((t) => [t.pattern, t]));

export const ENGINE_LABEL = { dynamodb: 'DynamoDB', cassandra: 'Cassandra', mongodb: 'MongoDB', pinot: 'Apache Pinot', sharded: 'Sharded PostgreSQL' };
