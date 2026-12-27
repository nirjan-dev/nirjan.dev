---
title: 'Which queries deserve an index?'
excerpt: 'A lookup for Jennifer and a table of ten million users explain why column order, skew and the actual query matter when choosing an index.'
publishDate: '2026-01-07T06:30:18Z'
tags: [postgres, sql, indexes]
course: mastering-postgres
order: 2
---

## Looking for Jennifer

Say I have a table of users and I want everyone named Jennifer. Without a useful index, Postgres might have to read every page of the table, even if there's only one Jennifer.

```sql
CREATE INDEX users_first_name_idx ON users (first_name);

EXPLAIN
SELECT * FROM users WHERE first_name = 'Jennifer';
```

The default index is a B-tree. I picture a branch with two names on it, Isaac and Steve. Jennifer comes between them, so I follow the middle pointer. The next branch says Simon. Jennifer comes before Simon, so I go left. At the leaf, I find the matching entries and pointers to the rows. If there are several Jennifers, their entries are together in index order, even if the rows are scattered across the table.

The table itself is a heap made up of pages. I can see where a particular row version lives with `ctid`:

```sql
SELECT ctid, first_name FROM users WHERE first_name = 'Jennifer';
```

`(0,1)` and `(0,2)` mean two item slots on page zero. That's the kind of physical address a B-tree uses to find a row. An update can give a row a new `ctid`, so I'd never save it as a user ID.

Even the primary key index is separate from the heap. Declaring a primary key enforces `NOT NULL` and uniqueness and normally creates a unique B-tree index. It doesn't keep the table itself sorted by that key, unlike the clustered primary key in MySQL's InnoDB.

## Start with the query, not the list of columns

An index is another structure to store and maintain. Indexing every column means more work on inserts and updates, and it still might not give me the right index for the query I care about.

B-trees can help with equality, inequalities, `BETWEEN` and `ORDER BY`. Ordered input can also help with `GROUP BY`. I use `EXPLAIN` to see what Postgres expects to do, and for a read query I can run safely, I can compare estimates with the actual work:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM users WHERE first_name = 'Jennifer';
```

`ANALYZE` here actually runs the query. I look at estimated versus actual row counts and how many buffers the scan touched. An `Index Scan` isn't automatically a win. If I need half a million rows out of a million, following pointers back and forth to the heap might be more work than reading the table once. A `Seq Scan` can be the right plan. There's no fixed percentage where Postgres switches over.

### Ten million users and a boolean

How many different birthdays are there? How close is the column to being unique?

```sql
SELECT count(DISTINCT birthday) AS distinct_birthdays,
       count(DISTINCT birthday)::numeric / NULLIF(count(*), 0) AS distinct_ratio
FROM users;
```

The first number is the column's cardinality, excluding nulls. The ratio is a useful clue, but it doesn't tell me how many rows a particular filter will return. That's **predicate selectivity**: the fraction of rows that match.

With ten million unique IDs in ten million rows, the distinct ratio is 1. Looking up one ID matches just one ten-millionth of the table. That's a very selective filter.

Now consider `is_pro`. There are only two non-null values, but what if just 40,000 of those ten million users pay for the product? `WHERE is_pro IS TRUE` matches 0.4% of the table. The opposite filter matches almost everybody if the column is non-null. Same column, very different queries.

```sql
SELECT is_pro, count(*) FROM users GROUP BY is_pro;
```

If most of my lookups are by email **among paying users**, I can use that distribution to build a much smaller index.

## Indexing only the rows I care about

```sql
CREATE INDEX users_pro_email_idx ON users (email)
WHERE is_pro IS TRUE;

SELECT * FROM users
WHERE email = 'jennifer@example.com' AND is_pro IS TRUE;
```

This partial index only has entries for paying users. Postgres has to be able to tell at planning time that the query implies the index condition. An email lookup alone can't use it to find every matching user because free users aren't in it.

A different use for a partial index is enforcing uniqueness only for active records:

```sql
CREATE UNIQUE INDEX users_active_email_idx ON users (email)
WHERE deleted_at IS NULL;
```

Now an email can be reused after a soft delete, but two active accounts can't share the same non-null email. A regular `UNIQUE (email, deleted_at)` wouldn't give me that rule: by default two null deletion timestamps count as distinct.

## Composite indexes: which column goes first?

```sql
CREATE INDEX users_name_birthday_idx
ON users USING btree (first_name, last_name, birthday);

SELECT * FROM users
WHERE last_name = 'Smith'
  AND first_name = 'Jennifer'
  AND birthday >= DATE '1990-01-01'
  AND birthday < DATE '2000-01-01';
```

The order of the conditions in `WHERE` doesn't matter here. The order of the columns in the index does. Think of a directory sorted by first name, then by last name within each first name, then by birthday within each pair of names.

- All the Jennifers are together. So are all the Jennifer Smiths.
- Among the Jennifer Smiths, birthdays from the 1990s form one continuous slice. A B-tree can seek to the start of that range and stop at the end.
- If I know Jennifer's birthday but not her last name, that birthday could appear under every last name. Postgres can still check birthdays in the index, but it may need to read a lot more entries.
- If I only know Smith, the Smiths are spread across first names. For frequent surname searches, I'd consider leading with `last_name` instead.

My starting point is equality conditions on the left, followed by the first range condition. Later keys can still filter entries, but they don't usually narrow that single continuous slice. It's a guideline, not a ban on skipping columns. On versions with B-tree skip scans, Postgres can sometimes make repeated searches for each distinct leading value when there are few enough of them.

Separate indexes can work together too. Postgres can combine bitmaps of matching row locations with `BitmapAnd` or `BitmapOr` and then visit the heap pages. That's useful when the individual filters also appear independently. It loses index ordering, though, so an `ORDER BY` might still need a sort.

## Sorting without an extra sort

A B-tree can be scanned forward or backward. With a single column I generally don't need separate indexes for ascending and descending order. With two columns, reversing the scan reverses **both** directions.

```sql
SELECT * FROM users
ORDER BY birthday ASC, created_at DESC
LIMIT 10;

CREATE INDEX users_birthday_created_at_idx
ON users (birthday ASC, created_at DESC);
```

Here I want the earliest birthdays first, but within a birthday I want the newest accounts first. A plain `(birthday, created_at)` index can't supply that exact ordering in either direction. With the mixed order, Postgres can read the first ten matches and stop.

By default, nulls come last for `ASC` and first for `DESC`. If I need a different rule, I can specify `NULLS FIRST` or `NULLS LAST` in both the query and the index definition.

## Can the index answer the whole query?

```sql
CREATE INDEX users_email_lookup_idx ON users (email)
INCLUDE (id, first_name);

SELECT id, first_name FROM users WHERE email = 'jennifer@example.com';
```

This index covers the query. `email` is the search key. `id` and `first_name` are along for the ride so Postgres can return them without fetching the full row. They don't affect the sort order or give me an efficient search by first name.

There's a catch: Postgres still has to know whether the row is visible to my transaction. If the visibility map says the entire heap page is all-visible, an `Index Only Scan` can skip that heap visit. Recently changed pages often need a visit anyway. `Heap Fetches` in `EXPLAIN ANALYZE` tells me how often that happened.

I'd think twice before including a lot of columns on a frequently updated table. The index gets wider and more expensive to maintain, and I might still be visiting the heap.

## Indexing an expression

If I search by email domain, storing the full email in a B-tree doesn't put all the users at `example.com` next to each other. I can index the result of the expression I actually search for:

```sql
CREATE INDEX users_email_domain_idx ON users (split_part(email, '@', 2));

SELECT * FROM users
WHERE split_part(email, '@', 2) = 'example.com';
```

This assumes simple email addresses with one `@`. The same idea works for a key extracted from a JSON document or a case-insensitive comparison:

```sql
CREATE INDEX users_lower_email_idx ON users (lower(email));

SELECT * FROM users WHERE lower(email) = lower('Jennifer@Example.com');
```

The expression is computed when the index entry is written. The query needs to use a matching expression, and functions in the index definition must be immutable.

### What about a hash index?

```sql
CREATE INDEX users_email_hash_idx ON users USING hash (email);
```

Hash indexes support equality, not ranges or ordering. A B-tree already handles equality, so I'd compare the two on the actual workload before choosing a hash index. The email examples here are alternatives, not a list of indexes to install together.

## Checking what's already there

```sql
SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'users';
```

Index names have to be unique within the schema, not across the entire database. `users_first_name_idx` tells me the table and column without opening the definition.

If I have both `(first_name)` and `(first_name, last_name, birthday)`, the longer index can handle many of the same searches. I wouldn't automatically drop the shorter one. It may be much smaller, enforce a different uniqueness rule or have a different predicate or sort order. I check the definitions, constraints and usage before treating anything as redundant.

## The primary key is an index choice too

My default for a database-generated ID is `bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY`. It's eight bytes, has plenty of room to grow and new sequence values generally land near the same end of the B-tree.

A UUID is 16 bytes. Random version 4 IDs scatter inserts across leaf pages, which can mean more page splits and less cache locality. Version 7 puts a timestamp at the front, keeping IDs generated around the same time closer together.

The interesting reason to pick a UUID is when a client needs to generate an ID before the database responds. It can refer to that ID in related work immediately. If the only goal is to avoid exposing sequential IDs or giving away a rough user count, a separate public identifier is another option. Either way, an unpredictable ID isn't an authorization check.
