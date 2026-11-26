// Data Modeling pack 02 — warehouse models (answer type 2). The learner builds
// facts and dimensions on the canvas, chooses each fact's grain (its primary
// key), decides where history must be kept (SCD2 with a surrogate key and
// validity columns), and links columns to the brief's data points.
import { warehouseCase, table, doc, md } from './define.js';

export default {
  problems: [
    warehouseCase({
      id: 'dm-wh-orders-fanout',
      title: 'Orders Mart Without Double-Counted Shipping',
      difficulty: 'Medium',
      topics: ['Dimensional Modeling'],
      domains: ['E-commerce'],
      summary: 'Line-level revenue and order-level shipping in one star schema — every SUM must be right.',
      description: md(
        '**Scenario.** Finance reports revenue by product category and month, and shipping revenue by customer country. Revenue is recorded on each *order line*; shipping is charged *once per order*. The current mart puts everything in one line-level table, and last quarter it reported 2.7× the real shipping revenue — every multi-line order repeated its fee on each line.',
        '',
        '**Your job.** Design the dimensional model: fact tables (set their kind to *Fact*), dimensions, their keys, and which columns hold which data points. A fact’s primary key **is** its grain. Dimensions may use surrogate keys.',
        '',
        '**Deliverable.** A star schema where every measure is correct at its fact’s grain and both reports are one join per dimension.',
      ),
      data: [
        ['order_no', 'Order number', 'Order'], ['line_no', 'Line number within the order', 'Order line'],
        ['product_sku', 'Product SKU', 'Product'], ['category', 'Product category', 'Product'],
        ['customer_no', 'Customer number', 'Customer'], ['country', 'Customer country', 'Customer'],
        ['order_date', 'Order date', 'Date'], ['month', 'Month', 'Date'],
        ['qty', 'Quantity', 'Measures', 'measure'], ['line_revenue', 'Line revenue', 'Measures', 'measure'], ['shipping_fee', 'Shipping fee', 'Measures', 'measure'],
      ],
      rules: [
        ['A line is one product at one quantity and revenue.', 'order_no, line_no -> product_sku, qty, line_revenue'],
        ['An order has one customer, date and shipping fee.', 'order_no -> customer_no, order_date, shipping_fee'],
        ['A product is in one category.', 'product_sku -> category'],
        ['A customer lives in one country.', 'customer_no -> country'],
        ['A date falls in one month.', 'order_date -> month'],
      ],
      queries: [
        ['Revenue by category and month', 'line_revenue, category, month', 2],
        ['Shipping revenue by country', 'shipping_fee, country', 1],
      ],
      hints: ['Every measure must be true at its fact’s grain.', 'You may build more than one fact table; they can share dimensions.'],
      answer: doc(
        table('fact_order_lines', 'fact', ['order_no text pk =order_no', 'line_no int pk =line_no', 'product_key bigint nn fk:dim_product.product_key', 'date_key int nn fk:dim_date.date_key', 'qty int nn =qty', 'line_revenue numeric(12,2) nn =line_revenue']),
        table('fact_orders', 'fact', ['order_no text pk =order_no', 'customer_key bigint nn fk:dim_customer.customer_key', 'date_key int nn fk:dim_date.date_key', 'shipping_fee numeric(10,2) nn =shipping_fee']),
        table('dim_product', 'dim', ['product_key bigint pk', 'sku text nn uq =product_sku', 'category text nn =category']),
        table('dim_customer', 'dim', ['customer_key bigint pk', 'customer_no text nn uq =customer_no', 'country text nn =country']),
        table('dim_date', 'dim', ['date_key int pk', 'date date nn uq =order_date', 'month text nn =month']),
      ),
      explanation: md(
        'shipping_fee depends on the order alone, so at line grain it repeats on every line and SUM inflates it (fan-out). It gets its own order-grain fact. Both facts share the conformed date dimension, and order_no appears in both as a degenerate dimension so the two can be drilled together.',
      ),
    }),

    warehouseCase({
      id: 'dm-wh-trips-scd2',
      title: 'Trip Analytics with Driver History',
      difficulty: 'Hard',
      topics: ['Dimensional Modeling'],
      domains: ['Mobility'],
      summary: 'Trip-request grain, a degenerate status, and driver rating bands as they were at trip time.',
      description: md(
        '**Scenario.** Operations analyses every trip *request*: fare and distance by city and month, cancellations by rider segment, and fare by **driver rating band as it was when the trip happened**. Rating bands are recalculated every few weeks; a report re-run next quarter must still attribute last month’s trips to the band the driver had then.',
        '',
        '**Your job.** Design the star schema. Decide the grain, which dimension needs history (kind *SCD2*: a surrogate key per version plus columns linked to *valid from* / *valid to*), and how the fact points at the right version.',
        '',
        '**Deliverable.** A star schema with correct grain, one-hop dimensions and history where the brief asks for it.',
      ),
      data: [
        ['trip_ref', 'Trip request reference', 'Trip'], ['trip_status', 'Status (completed / cancelled / no-show)', 'Trip', 'low'],
        ['rider_no', 'Rider number', 'Rider'], ['rider_segment', 'Rider segment', 'Rider', 'low'],
        ['driver_no', 'Driver number', 'Driver'], ['rating_band', 'Driver rating band (changes over time)', 'Driver', 'low history'],
        ['zone_code', 'Pickup zone', 'Zone'], ['city', 'City', 'Zone', 'low'],
        ['trip_date', 'Trip date', 'Date'], ['month', 'Month', 'Date'],
        ['fare', 'Fare', 'Measures', 'measure'], ['distance_km', 'Distance (km)', 'Measures', 'measure'],
      ],
      rules: [
        ['A trip request has one rider, driver, zone, date, status, fare and distance.', 'trip_ref -> rider_no, driver_no, zone_code, trip_date, trip_status, fare, distance_km'],
        ['A rider has one segment.', 'rider_no -> rider_segment'],
        ['A driver has one current rating band.', 'driver_no -> rating_band'],
        ['A zone is in one city.', 'zone_code -> city'],
        ['A date falls in one month.', 'trip_date -> month'],
      ],
      queries: [
        ['Fare and distance by city and month', 'fare, distance_km, city, month', 2],
        ['Fare by driver rating band at trip time', 'fare, rating_band', 1],
        ['Cancellations by rider segment', 'trip_ref, trip_status, rider_segment', 1],
      ],
      hints: ['Grain: one row per trip request, whatever its outcome.', 'The fact stores the driver dimension’s surrogate key, so each trip points at the version current at trip time.'],
      answer: doc(
        table('fact_trips', 'fact', ['trip_ref text pk =trip_ref', 'status text nn =trip_status', 'rider_key bigint nn fk:dim_rider.rider_key', 'driver_key bigint nn fk:dim_driver.driver_key', 'zone_key int nn fk:dim_zone.zone_key', 'date_key int nn fk:dim_date.date_key', 'fare numeric(10,2) =fare', 'distance_km numeric(8,2) =distance_km']),
        table('dim_rider', 'dim', ['rider_key bigint pk', 'rider_no text nn uq =rider_no', 'segment text nn =rider_segment']),
        table('dim_driver', 'scd2', ['driver_key bigint pk', 'driver_no text nn =driver_no', 'rating_band text nn =rating_band', 'valid_from timestamptz nn =#from', 'valid_to timestamptz =#to', 'is_current boolean nn =#current']),
        table('dim_zone', 'dim', ['zone_key int pk', 'zone_code text nn uq =zone_code', 'city text nn =city']),
        table('dim_date', 'dim', ['date_key int pk', 'date date nn uq =trip_date', 'month text nn =month']),
      ),
      explanation: md(
        'Trip-request grain answers cancellations; status is a degenerate dimension on the fact. SCD Type 2 on drivers writes a new row (with its own driver_key) whenever the band changes, closing the previous row’s validity; the fact keeps the key that was current at trip time, so history never rewrites itself.',
      ),
    }),

    warehouseCase({
      id: 'xdm-wh-subscription-snapshot',
      title: 'Daily MRR Snapshot with Customer History',
      difficulty: 'Extreme',
      original: true,
      topics: ['Warehouse & Lakehouse', 'Dimensional Modeling'],
      domains: ['SaaS'],
      summary: 'A periodic snapshot fact, semi-additive measures and SCD2 customers in one model.',
      description: md(
        '**Scenario.** Finance needs MRR and seat counts *per subscription per day*, reported by customer segment and region **as they were on that day**, and by plan family and month. Customers move between segments and regions several times a year; plans never change family. The lakehouse loads one snapshot per subscription per day.',
        '',
        '**Your job.** Design the model. MRR is semi-additive — you may sum it across subscriptions on a day, never across days — and the grain you pick decides whether that is even possible.',
        '',
        '**Deliverable.** A periodic snapshot star schema with history kept where the brief requires it.',
      ),
      data: [
        ['subscription_no', 'Subscription number', 'Subscription'], ['customer_no', 'Customer number', 'Customer'],
        ['segment', 'Customer segment (changes)', 'Customer', 'low history'], ['region', 'Customer region (changes)', 'Customer', 'low history'],
        ['plan_code', 'Plan code', 'Plan'], ['plan_family', 'Plan family', 'Plan', 'low'],
        ['snapshot_date', 'Snapshot date', 'Date'], ['month', 'Month', 'Date'],
        ['mrr', 'MRR on that day', 'Measures', 'measure'], ['seats', 'Seats on that day', 'Measures', 'measure'],
      ],
      rules: [
        ['A subscription belongs to one customer and is on one plan.', 'subscription_no -> customer_no, plan_code'],
        ['A customer has one current segment and region.', 'customer_no -> segment, region'],
        ['A plan belongs to one family.', 'plan_code -> plan_family'],
        ['MRR and seats are measured per subscription per day.', 'subscription_no, snapshot_date -> mrr, seats'],
        ['A date falls in one month.', 'snapshot_date -> month'],
      ],
      queries: [
        ['MRR by segment (as it was) and month', 'mrr, segment, month', 2],
        ['Seats by plan family and region', 'seats, plan_family, region', 2],
      ],
      hints: ['One row per subscription per day.', 'The fact needs the customer dimension’s surrogate key to point at the right version.'],
      answer: doc(
        table('fact_subscription_daily', 'fact', ['subscription_no text pk =subscription_no', 'date_key int pk fk:dim_date.date_key', 'customer_key bigint nn fk:dim_customer.customer_key', 'plan_key int nn fk:dim_plan.plan_key', 'mrr numeric(12,2) nn =mrr', 'seats int nn =seats']),
        table('dim_customer', 'scd2', ['customer_key bigint pk', 'customer_no text nn =customer_no', 'segment text nn =segment', 'region text nn =region', 'valid_from date nn =#from', 'valid_to date =#to']),
        table('dim_plan', 'dim', ['plan_key int pk', 'plan_code text nn uq =plan_code', 'plan_family text nn =plan_family']),
        table('dim_date', 'dim', ['date_key int pk', 'date date nn uq =snapshot_date', 'month text nn =month']),
      ),
      explanation: md(
        'A daily periodic snapshot gives MRR a clean grain (subscription, day): sum across subscriptions for a day, take the period-end (or average) across days. Segment and region history lives in an SCD2 customer dimension whose surrogate key is stored on each day’s row; plans never change, so a Type 1 plan dimension suffices.',
      ),
    }),
  ],
};
