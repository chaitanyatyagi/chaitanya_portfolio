// Data Modeling pack 03 — NoSQL and distributed key design (answer type 3).
// Access-pattern-first modeling: the learner creates tables / collections,
// chooses partition and sort keys and secondary indexes, and denormalizes as
// needed so every pattern is ONE query, without hot partitions.
import { nosqlCase, table, doc, md } from './define.js';

export default {
  problems: [
    nosqlCase({
      id: 'dm-nosql-dynamo-orders',
      title: 'DynamoDB: Orders by Customer, Order and Email',
      difficulty: 'Medium',
      engine: 'dynamodb',
      topics: ['Key-Value & Wide-Column'],
      domains: ['E-commerce'],
      summary: 'Design keys and a GSI so every screen is a single Query or GetItem.',
      description: md(
        '**Scenario.** A shop moves orders to DynamoDB: 40 million customers, 1 billion orders, 20,000 reads per second at peak. DynamoDB has no joins and scans are forbidden in production — every access pattern below must be **one** `Query` or `GetItem` against a table or a global secondary index.',
        '',
        '**Your job.** Create the table(s), choose each one’s partition key and sort key, add GSIs where a pattern needs a different key, and copy (denormalize) attributes where a pattern needs them together.',
        '',
        '**Deliverable.** Keys that serve every pattern with one query and spread load evenly.',
      ),
      data: [
        ['customer_id', 'Customer id', 'Customer'], ['customer_email', 'Customer email', 'Customer'], ['customer_name', 'Customer name', 'Customer'],
        ['order_id', 'Order id', 'Order'], ['order_date', 'Order date-time', 'Order'], ['order_status', 'Order status', 'Order', 'low'], ['order_total', 'Order total', 'Order'],
      ],
      patterns: [
        ['Order page: get an order by id', 'order_id', null, 'order_date, order_status, order_total, customer_id'],
        ['My orders: a customer’s orders, newest first', 'customer_id', 'order_date', 'order_id, order_status, order_total'],
        ['Login: find a customer by email', 'customer_email', null, 'customer_id, customer_name'],
      ],
      hints: ['Partition orders by customer and sort by date; add a GSI keyed by order id.', 'Customers need their own access path by email.'],
      answer: doc(
        table('orders', 'table', ['customer_id string =customer_id', 'order_date string =order_date', 'order_id string =order_id', 'status string =order_status', 'total number =order_total'],
          { partition: ['customer_id'], sort: 'order_date', gsis: [{ name: 'by_order_id', partition: ['order_id'] }] }),
        table('customers', 'table', ['customer_id string =customer_id', 'email string =customer_email', 'name string =customer_name'],
          { partition: ['customer_id'], gsis: [{ name: 'by_email', partition: ['email'] }] }),
      ),
      explanation: md('Design from the access patterns: the customer partition holds orders sorted by date (pattern 2 is one Query with ScanIndexForward=false), a GSI on order_id serves direct lookups, and a GSI on email serves login. No pattern needs a scan or a join.'),
    }),

    nosqlCase({
      id: 'dm-nosql-cassandra-chat',
      title: 'Cassandra: Chat Messages with Bounded Partitions',
      difficulty: 'Hard',
      engine: 'cassandra',
      topics: ['Key-Value & Wide-Column', 'Distributed Databases'],
      domains: ['Messaging'],
      summary: 'Query-first tables, time bucketing and clustering order for a chat app.',
      description: md(
        '**Scenario.** A chat product stores 4 billion messages a month. Some group conversations run for years and receive millions of messages, and Cassandra partitions must stay well under ~100 MB — so a conversation cannot be a single partition. The app always opens a conversation at its newest messages, one month at a time, and lists each user’s conversations by when they joined.',
        '',
        '**Your job.** Design one table per query (Cassandra has no joins): partition keys (composite allowed), clustering (sort) keys, and the columns each table holds.',
        '',
        '**Deliverable.** Tables that serve both patterns with one query and keep partitions bounded and evenly spread.',
      ),
      data: [
        ['conversation_id', 'Conversation id', 'Conversation'], ['month_bucket', 'Month bucket (yyyy-mm)', 'Message', 'low'],
        ['message_id', 'Message id (timeuuid)', 'Message'], ['sent_at', 'Sent at', 'Message'], ['sender_id', 'Sender id', 'Message'], ['body', 'Message body', 'Message'],
        ['member_id', 'Member user id', 'Membership'], ['joined_at', 'Joined at', 'Membership'],
      ],
      patterns: [
        ['Open a conversation: newest messages of one month first', 'conversation_id, month_bucket', 'sent_at', 'message_id, sender_id, body'],
        ['Inbox: a user’s conversations by join time', 'member_id', 'joined_at', 'conversation_id'],
      ],
      hints: ['Partition messages by (conversation, month) so no partition grows forever.', 'Clustering by sent_at (descending) returns newest first without sorting.'],
      answer: doc(
        table('messages_by_conversation', 'table', ['conversation_id uuid =conversation_id', 'month_bucket text =month_bucket', 'sent_at timestamp =sent_at', 'message_id timeuuid =message_id', 'sender_id uuid =sender_id', 'body text =body'],
          { partition: ['conversation_id', 'month_bucket'], sort: 'sent_at' }),
        table('conversations_by_member', 'table', ['member_id uuid =member_id', 'joined_at timestamp =joined_at', 'conversation_id uuid =conversation_id'],
          { partition: ['member_id'], sort: 'joined_at' }),
      ),
      explanation: md('Time bucketing caps each partition at one conversation-month; clustering by sent_at DESC returns the newest rows first. The inbox is a separate table because Cassandra models tables per query — duplicating conversation_id is the price of no joins.'),
    }),

    nosqlCase({
      id: 'dm-nosql-mongo-catalog',
      title: 'MongoDB: Product Catalog with Variants',
      difficulty: 'Medium',
      engine: 'mongodb',
      topics: ['Document, Graph & Search'],
      domains: ['Retail'],
      summary: 'Embed or reference? Design the documents and indexes for three catalog screens.',
      description: md(
        '**Scenario.** A fashion retailer’s product page shows a product with all its variants (colour × size, each with its own SKU, price and stock) — at most 40 variants per product. Store staff scan a variant’s barcode (its SKU) to check stock, and shoppers browse a category sorted by price.',
        '',
        '**Your job.** Design the collection(s): which data lives in each document (embedding), the document key (the “partition” key here), and the secondary indexes each screen needs.',
        '',
        '**Deliverable.** Documents and indexes so each screen is one indexed query returning everything it shows.',
      ),
      data: [
        ['product_id', 'Product id', 'Product'], ['title', 'Title', 'Product'], ['brand', 'Brand', 'Product'], ['category', 'Category', 'Product', 'low'],
        ['variant_sku', 'Variant SKU (barcode)', 'Variant'], ['color', 'Colour', 'Variant', 'low'], ['size', 'Size', 'Variant', 'low'],
        ['price', 'Price', 'Variant'], ['stock', 'Stock on hand', 'Variant'],
      ],
      patterns: [
        ['Product page: a product with all variants', 'product_id', null, 'title, brand, variant_sku, color, size, price, stock'],
        ['Barcode scan: stock of a variant by SKU', 'variant_sku', null, 'product_id, price, stock'],
        ['Browse: a category by price', 'category', 'price', 'product_id, title, price'],
      ],
      hints: ['A bounded list (≤ 40 variants) read with its parent is a classic embedding case.', 'Indexes on embedded array fields (multikey) serve the barcode lookup.'],
      answer: doc(
        table('products', 'collection', ['_id string =product_id', 'title string =title', 'brand string =brand', 'category string =category', 'variants.sku string =variant_sku', 'variants.color string =color', 'variants.size string =size', 'variants.price decimal =price', 'variants.stock int =stock'],
          { partition: ['_id'], gsis: [{ name: 'variants_sku', partition: ['variants.sku'] }, { name: 'category_price', partition: ['category'], sort: 'variants.price' }] }),
      ),
      explanation: md('Variants are bounded and always read with their product, so they are embedded: the product page is one document read. A multikey index on variants.sku serves barcode scans, and a compound index (category, price) serves browsing. Unbounded children (reviews, say) would be referenced instead.'),
    }),

    nosqlCase({
      id: 'dm-nosql-pinot-merchant',
      title: 'Real-Time OLAP: Merchant Dashboards in Pinot',
      difficulty: 'Easy',
      engine: 'pinot',
      topics: ['Real-time OLAP'],
      domains: ['Payments'],
      summary: 'Partition and sort a real-time table so each merchant’s dashboard reads only its own data.',
      description: md(
        '**Scenario.** A payments company shows each of its 2 million merchants a live dashboard of the last 24 hours of their payments, refreshed every few seconds, with thousands of concurrent viewers. Support staff also look up a single payment by id. Events stream from Kafka into Apache Pinot.',
        '',
        '**Your job.** Define the table: the partition column (Pinot routes queries to the segments of one partition), the sorted column inside segments, and an inverted index for direct lookups.',
        '',
        '**Deliverable.** A table layout where both queries touch only the data they need.',
      ),
      data: [
        ['merchant_id', 'Merchant id', 'Payment'], ['event_time', 'Event time', 'Payment'], ['payment_id', 'Payment id', 'Payment'],
        ['amount', 'Amount', 'Payment'], ['status', 'Status', 'Payment', 'low'], ['country', 'Card country', 'Payment', 'low'],
      ],
      patterns: [
        ['Merchant dashboard: one merchant’s payments in a time range', 'merchant_id', 'event_time', 'payment_id, amount, status'],
        ['Support: look up one payment', 'payment_id', null, 'merchant_id, amount, status, country'],
      ],
      hints: ['Partition by merchant so a dashboard query hits one partition; sort by event time for range pruning.'],
      answer: doc(
        table('payments_rt', 'table', ['merchant_id string =merchant_id', 'event_time timestamp =event_time', 'payment_id string =payment_id', 'amount double =amount', 'status string =status', 'country string =country'],
          { partition: ['merchant_id'], sort: 'event_time', gsis: [{ name: 'inverted_payment_id', partition: ['payment_id'] }] }),
      ),
      explanation: md('Partitioning on merchant_id lets the broker prune to one partition per dashboard query; sorting segments on event_time prunes by time range; an inverted index on payment_id makes the support lookup a point query. Partitioning by status or country would create hot partitions.'),
    }),

    nosqlCase({
      id: 'dm-nosql-sharded-saas',
      title: 'Sharding a Multi-Tenant Task Tracker',
      difficulty: 'Medium',
      engine: 'sharded',
      topics: ['Distributed Databases'],
      domains: ['SaaS'],
      summary: 'Choose shard (partition) keys so every query stays on one shard.',
      description: md(
        '**Scenario.** A project tool outgrew one Postgres node and is moving to a sharded database (Citus / Vitess style). Every request is made inside one tenant (workspace). Cross-shard queries are 20× slower and must be avoided on hot paths. The biggest tenant has 5% of all tasks.',
        '',
        '**Your job.** Design the distributed tables: their shard (partition) keys, local sort keys and secondary indexes, so each pattern is answered on a single shard.',
        '',
        '**Deliverable.** A layout where every access pattern routes to one shard and no shard runs hot.',
      ),
      data: [
        ['tenant_id', 'Tenant (workspace) id', 'Tenant'], ['project_id', 'Project id', 'Project'], ['task_id', 'Task id', 'Task'],
        ['title', 'Task title', 'Task'], ['status', 'Status', 'Task', 'low'], ['assignee_id', 'Assignee user id', 'Task'], ['due_date', 'Due date', 'Task'],
      ],
      patterns: [
        ['Project board: a project’s tasks by due date', 'tenant_id, project_id', 'due_date', 'task_id, title, status'],
        ['My work: a user’s tasks by due date', 'tenant_id, assignee_id', 'due_date', 'task_id, title, project_id'],
        ['Open a task', 'tenant_id, task_id', null, 'title, status, assignee_id, due_date'],
      ],
      hints: ['Co-locate everything of a tenant: shard by tenant, then add local indexes for each pattern.'],
      answer: doc(
        table('tasks', 'table', ['tenant_id bigint =tenant_id', 'project_id bigint =project_id', 'task_id bigint =task_id', 'title text =title', 'status text =status', 'assignee_id bigint =assignee_id', 'due_date date =due_date'],
          { partition: ['tenant_id', 'project_id'], sort: 'due_date', gsis: [{ name: 'by_assignee', partition: ['tenant_id', 'assignee_id'], sort: 'due_date' }, { name: 'by_task', partition: ['tenant_id', 'task_id'] }] }),
      ),
      explanation: md('Every pattern carries the tenant, so routing by tenant keeps each query on one shard; the local key extends the tenant with the pattern’s equality column, and due_date is the sort. Sharding by status (few values) would create hot shards; sharding by task_id alone would scatter a project’s board across shards.'),
    }),
  ],
};
