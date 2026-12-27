---
title: Reading a Postgres query plan
excerpt: 'How I read an EXPLAIN tree, compare estimates with actual rows and work out where Postgres found the data.'
publishDate: '2026-01-07T07:02:19Z'
tags: [postgres, sql, explain]
course: mastering-postgres
order: 3
---

I can ask Postgres for the five most recent posts without telling it whether to read an index or sort a whole table. `EXPLAIN` lets me see which approach it picked.

## Start with the most indented line

Here’s a small example I can run in a fresh session. There’s no index on `published_at`.

```sql
create temporary table posts as
select id, date '2025-01-01' + id as published_at
from generate_series(1, 1000) as series(id);

analyze posts;

explain
select id, published_at
from posts
order by published_at desc
limit 5;
```

Leaving out the estimates for a moment, the plan looks like this:

```text
Limit
  ->  Sort
        Sort Key: published_at DESC
        ->  Seq Scan on posts
```

The arrows mark child nodes. `Sort Key` is indented too, but it describes the sort. It isn’t another step.

Reading from the inside out, the sequential scan supplies rows to the sort, and the limit asks for the first five. Even if the sort only keeps the best five rows in memory, it still needs to look at all 1,000 candidates. The last row it sees might be the most recent one.

## Cost isn’t time

A line like `cost=0.00..15.00 rows=1000 width=8` tells me four things:

- `0.00` is the estimated startup cost before the node can produce its first row.
- `15.00` is the estimated cost of getting all the rows from that node.
- `1000` is how many rows the planner expects the node to **return**, not necessarily how many it has to read.
- `8` is the estimated average size of an output row in bytes.

Costs are planner units, not milliseconds. A parent’s cost already accounts for work it expects its children to do. Adding every line together would count the same work several times. With `LIMIT`, the parent may only need part of a child’s output.

## Give Postgres another option

```sql
create index posts_by_date on posts (published_at);

explain (analyze, buffers)
select id, published_at
from posts
order by published_at desc
limit 5;
```

A B-tree can be scanned backwards. If Postgres chooses that path, it can get the newest rows first and stop after five without a separate sort. I look for `Index Scan Backward` and check how many rows the scan actually returned.

Other scan nodes I look out for:

- **Seq Scan** reads the table, applying filters as it goes. That can be cheaper than lots of separate lookups.
- **Index Scan** finds matching entries in the index and visits the table for the rows.
- **Bitmap Index Scan** builds a map of possible matches. A **Bitmap Heap Scan** uses that map to visit table pages in physical order rather than jumping around for individual matches.
- **Index Only Scan** can get the requested values from the index. Check `Heap Fetches`: Postgres may still visit the table to check which rows are visible to this transaction.

## Compare estimates with actuals

`ANALYZE posts` above collected statistics. `EXPLAIN ANALYZE` does something different: **it runs the statement**. I’m careful with it on writes. Plain `EXPLAIN` is enough when I only want the proposed plan.

I compare estimated and actual rows at each node, starting at the leaves. If they’re orders of magnitude apart early on, that’s where I’d investigate before adding another index. When `loops` is greater than one, actual rows and times are averages per loop.

Planning time and execution time are listed separately. For a plan I want to process with a script, I can also ask for `EXPLAIN (FORMAT JSON)`.
