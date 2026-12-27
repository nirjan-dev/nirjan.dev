---
title: 'Choosing Postgres types and constraints'
excerpt: 'A tour of what Postgres can enforce, from positive prices and valid postal codes to non-overlapping reservations.'
publishDate: '2026-01-01T06:24:35Z'
tags: [postgres, sql]
course: mastering-postgres
order: 1
---

## Where things live

A Postgres cluster can have multiple databases. Each database can have multiple schemas, and each schema can contain tables, types, functions and other objects. In `public.cities`, `public` is the schema and `cities` is the table. I'm already connected to a database.

I want the schema to be small, simple and representative of the data. My first question is usually: what are the smallest and largest values this could reasonably have? A person's height and a count of events might both be numbers, but they're very different numbers.

## Put the rules next to the data

If two applications can update the same table, I'd rather not rely on both of them remembering that a price has to be positive. A named constraint also gives me something recognizable in the error message.

```sql
CREATE TABLE products (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  brand text NOT NULL,
  product_number text NOT NULL,
  abbr text NOT NULL CONSTRAINT abbr_length CHECK (length(abbr) = 5),
  price numeric NOT NULL CONSTRAINT positive_price CHECK (price > 0),
  discount numeric NOT NULL DEFAULT 0,
  CONSTRAINT valid_discount CHECK (discount >= 0 AND discount < price),
  UNIQUE (brand, product_number)
);
```

`positive_price` belongs to one column. `valid_discount` compares two columns, so I wrote it as a table constraint. I wouldn't put every business rule here, but these are conditions I want to hold no matter who writes the row.

`NULL` means the value is unknown or absent. A `CHECK` only rejects a result of `false`. If `price` is `NULL`, `price > 0` is unknown, so the check alone won't reject it. That's why there's also a `NOT NULL`.

If I keep writing the same check on the same type across tables, I can give the combination a name with a domain:

```sql
CREATE DOMAIN us_postal_code AS text
  CONSTRAINT postal_code_format CHECK (VALUE ~ '^[0-9]{5}(-[0-9]{4})?$');

SELECT '02108'::us_postal_code;
```

A postal code looks like a number until I need that leading zero. `VALUE` is the value being checked. This validates the format, not whether the postal code exists.

## Numbers and money

Postgres's regular integer types are signed and only store whole numbers:

- `smallint` (`int2`): 2 bytes, −32,768 to 32,767.
- `integer` (`int4`): 4 bytes, roughly ±2.1 billion.
- `bigint` (`int8`): 8 bytes, roughly ±9.2 quintillion.

The `8` in `int8` means bytes, not bits. Here are the Postgres shorthand and standard SQL syntax for the same cast:

```sql
SELECT 100::int8, CAST(100 AS bigint);
```

### Exact and approximate fractions

`numeric` (also called `decimal`) is useful when decimal digits have to be exact. In `numeric(precision, scale)`, precision is the total number of significant digits allowed and a positive scale tells me how many places to keep after the decimal point. `123.56` fits in `numeric(5, 2)`.

```sql
SELECT 123.567::numeric(5, 2); -- 123.57
SELECT 123.567::numeric(5);    -- 124
```

Postgres rounds to the declared scale, then checks whether the result fits. `numeric(5)` implies a scale of zero. Plain `numeric` doesn't force a scale or a particular precision, though storage limits still apply.

For approximate measurements, floating point is generally faster. `real` (`float4`) uses 4 bytes and gives about 6 significant decimal digits. `double precision` (`float8`) uses 8 bytes and gives about 15. Those aren't digits *after* the decimal point. Two calculations that should give the same result on paper can differ slightly, so exact equality can be a surprise.

### Why I'd skip `money`

`money` has fixed fractional precision determined by `lc_monetary`, often two places. Changing the locale can change the currency symbol without doing any currency conversion. Seeing a different symbol on the same amount is the last thing I want here.

I'd store cents for dollars or paisa for rupees in an integer and convert at the application boundary. If fractional units or decimal arithmetic matter, I'd use `numeric` instead. For multiple currencies I'd keep the currency code in its own column and make the unit explicit.

## Text, bytes and small sets of values

`char(5)` pads shorter strings with spaces. `varchar(30)` (or `character varying(30)`) limits the number of characters but doesn't pad. `text` has no declared length limit. There's no speed bonus for guessing a length, so I usually start with `text` and add a check if the length actually means something.

Postgres can compress large values or move them out of the main row using TOAST. That doesn't make them unlimited: a single `text` or `bytea` field has a practical upper bound of about 1 GB. `bytea` is handy for raw bytes like a checksum. For large files I'd usually put the file in S3-compatible storage and keep its object key in the table.

### UUIDs and booleans

`uuid` holds a 16-byte identifier instead of storing the printable version as text. `gen_random_uuid()` generates a random version 4 UUID. Version 7 puts a timestamp near the front, so IDs sort roughly in creation order, not necessarily in transaction order.

A `boolean` takes one byte. It can be `true` or `false`, and a nullable column can also be unknown. The input parser accepts strings like `'t'`, `'true'`, `'1'`, `'on'` and `'yes'`, or `'f'`, `'false'`, `'0'`, `'off'` and `'no'`. In SQL I'd stick to `TRUE` and `FALSE`.

### Enums sort in declaration order

```sql
CREATE TYPE mood AS ENUM ('happy', 'sad', 'neutral');
ALTER TYPE mood ADD VALUE 'afraid' BEFORE 'sad';
```

After committing the change:

```sql
SELECT enum_range(NULL::mood);            -- {happy,afraid,sad,neutral}
SELECT enum_range('happy'::mood, 'sad'::mood); -- {happy,afraid,sad}
```

The labels look like strings, but each value uses a four-byte internal identifier. `ORDER BY` follows the declared order, not alphabetical order. I can append a value or insert it before or after another one. There's no `DROP VALUE`; removing one means replacing the type and migrating its uses. For a list that changes often I'd consider `text` with a check or a lookup table.

## Dates, times and the missing time zone

`timestamp` by itself means `timestamp without time zone`. It records a calendar date and clock reading. `timestamp with time zone`, or `timestamptz`, records an instant. Both use eight bytes. For an event like a payment, I'd use `timestamptz`.

```sql
SHOW DateStyle;
SET DateStyle = 'ISO, DMY';
SHOW TIME ZONE;
SET TIME ZONE 'Asia/Kathmandu';

SELECT '2024-01-31T11:30:00+00:00'::timestamptz;
-- 2024-01-31 17:15:00+05:45

SELECT to_timestamp(1706700600); -- Unix seconds, same instant
SET TIME ZONE 'UTC';
```

Postgres converts the instant to UTC internally and displays it in the session's time zone. It doesn't keep the original zone name. If I leave the offset off a `timestamptz` input, Postgres assumes the session's zone. If I cast a string to `timestamp without time zone`, an offset in that string is ignored. Those are two very different ways to get an unexpected result.

I prefer unambiguous ISO 8601 input and keeping instants in UTC until display. `timestamptz(2)` keeps two fractional digits of a second; `timestamptz(0)` keeps none. The supported precision is 0 through 6.

For a recurring local appointment I'd keep the named zone too. Time zones are political: daylight saving rules change. A name like `America/New_York` lets Postgres use the rules for that date. `-05:00` on an ISO timestamp is a perfectly good offset for one instant, but it can't describe a whole year in New York. Abbreviations can be ambiguous, and POSIX-style zone specifications can even have the opposite sign convention from ISO offsets.

`SET TIME ZONE` changes the current session. For new connections to a particular database, the command is:

```sql
ALTER DATABASE app_db SET TIME ZONE 'UTC';
```

The cluster default is the `timezone` setting in `postgresql.conf`.

### Dates, clock times and intervals

Use `date` for a birthday and `time` for a shop's opening time. `timetz` stores a time with an offset, but without a date I can't work out which daylight saving rule applies. If the date and time describe one event, I'd keep them together.

```sql
SELECT CURRENT_DATE - 1 AS yesterday;
SHOW IntervalStyle;
SELECT '1 year 2 months'::interval;
SELECT CURRENT_DATE + interval '1 month';
```

`IntervalStyle` controls how intervals are displayed. Internally, months, days and microseconds are kept separately. One calendar month isn't a fixed number of days, and one local day isn't always 24 hours.

## When one column holds more than one thing

### JSON or ordinary columns?

If I'm constantly reaching into a JSON document for the same key, that's a good hint it might deserve a column. Doubly so if the shape is already known and different keys get updated independently. Even a small edit to a big document can mean writing a new copy of the value.

- `json` validates the input and keeps the original text, including whitespace, key order and duplicate keys.
- `jsonb` stores a parsed representation. It discards insignificant whitespace and object key order, and only keeps the last value for a duplicate key. It can take more space, but avoids reparsing the text and supports indexing.

I'd start with `jsonb` for querying and use `json` if the original representation matters.

### Arrays and bit strings

```sql
CREATE TABLE samples (readings integer[]);
INSERT INTO samples (readings) VALUES (ARRAY[1, 2, 3]), ('{4,5,6}');
SELECT readings[1] FROM samples;
SELECT unnest(readings) AS reading FROM samples;
```

SQL arrays start at 1 by default, unlike JSON arrays, which start at 0. `unnest` turns the elements into rows. The braces form above is a quoted array literal.

For flags with well-defined bit positions, `bit(3)` holds exactly three **bits** and `bit varying(32)` holds up to 32. A mask can test which bits are set:

```sql
SELECT B'0010' & B'1010'; -- 0010
```

If I have to keep looking up what the third bit means, I'd prefer named boolean columns.

### Networks and addresses

`inet` stores an IPv4 or IPv6 address with an optional network prefix. Unlike a string, it knows which part is the host and which part is the network. `cidr` is for networks, and `macaddr` and `macaddr8` hold six- and eight-byte hardware addresses.

```sql
SELECT host(ip), masklen(ip), network(ip), abbrev(ip)
FROM (VALUES ('192.168.1.42/24'::inet)) AS addresses(ip);
-- host: 192.168.1.42, mask length: 24, network: 192.168.1.0/24
```

For a postal address I can group several fields into a composite type:

```sql
CREATE TYPE address AS (
  number text,
  street text,
  city text
);
```

I can't declare field constraints like `NOT NULL` inside that definition. Separate columns are often easier if each part needs its own rules.

### Ranges and reservations

There are built-in range types for integers (`int4range`, `int8range`), decimals (`numrange`), dates (`daterange`) and timestamps (`tsrange`, `tstzrange`). `@>` tests containment and `&&` tests overlap.

```sql
SELECT int4range(1, 5, '[)') @> 4;                 -- true
SELECT int4range(1, 5, '[)') && int4range(5, 8);  -- false
```

`[)` includes the start and excludes the end. That's exactly what I want when one booking ends at 11 and the next starts at 11. For a single meeting room I can make the database reject overlaps:

```sql
CREATE TABLE reservations (
  reservation_period tsrange NOT NULL,
  CHECK (NOT isempty(reservation_period)),
  EXCLUDE USING gist (reservation_period WITH &&)
);
```

The exclusion constraint uses a GiST index and the overlap operator. This rule applies to every pair of reservations in the table. For multiple rooms I'd also need to compare room IDs so different rooms can be booked at the same time.

## Keys and relationships

### Generating an ID isn't the same as making it unique

`serial` isn't a separate type. It creates an integer column, a sequence owned by the column and a default along the lines of `nextval('cities_id_seq')`. `bigserial` does the same for `bigint`. Neither makes the column a primary key on its own.

Since Postgres 10, I'd use an identity column instead:

```sql
CREATE TABLE states (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE cities (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  state_id bigint NOT NULL REFERENCES states(id) ON DELETE RESTRICT,
  name text NOT NULL,
  UNIQUE (state_id, name)
);
```

`GENERATED ALWAYS` rejects an explicit ID on a normal insert. I can omit it or pass `DEFAULT`. For an intentional import there's `OVERRIDING SYSTEM VALUE`. `GENERATED BY DEFAULT` accepts an explicit ID without that override.

`PRIMARY KEY` supplies uniqueness and `NOT NULL`. A plain `UNIQUE` constraint still checks non-null values, but by default multiple nulls are allowed. Since Postgres 15, `UNIQUE NULLS NOT DISTINCT (email)` allows at most one null in that single column. On a composite key it's the whole combination that has to be unique.

### What happens to the cities if I delete a state?

`REFERENCES states(id)` makes Postgres enforce the relationship. I match the key types and point at a primary or unique key. A foreign key can also reference a combination of columns.

- `RESTRICT` prevents deleting a state while a city references it. The default, `NO ACTION`, also rejects an unresolved reference, but its check can be deferred if the constraint is deferrable.
- `CASCADE` deletes the referencing cities on deletion, or propagates a changed key on update.
- `SET NULL` and `SET DEFAULT` replace the referencing value. The replacement still has to satisfy the constraints. `SET NULL` wouldn't work with the `NOT NULL` above.

`ON DELETE` and `ON UPDATE` can have different rules.

## Generated columns and text search

A generated column reminds me of a computed property in Vue or a formula in a spreadsheet. I enter a height once and let Postgres do the conversion:

```sql
CREATE TABLE people (
  height_cm numeric,
  height_in numeric GENERATED ALWAYS AS (height_cm / 2.54) STORED
);
```

The expression can use the current row, not another row or another generated column. Functions have to be immutable, so `random()` is out. `STORED` means the result is computed on write and saved with the row.

Encoding tells Postgres how characters are represented as bytes. The database has one server encoding, commonly UTF-8, and the client can use a different supported encoding. Collation governs how text is compared and sorted. Unlike encoding, a collation can be chosen per column or expression.

```sql
SHOW server_encoding;
SHOW client_encoding;
```

Full-text search has another choice to make: which language rules should normalize the words?

```sql
SELECT to_tsvector('english', 'the quick brown fox')
       @@ to_tsquery('english', 'brown & fox'); -- true

CREATE TABLE articles (
  content text NOT NULL,
  search_vector_en tsvector GENERATED ALWAYS AS (
    to_tsvector('english', content)
  ) STORED
);

SELECT content FROM articles
WHERE search_vector_en @@ to_tsquery('english', 'brown & fox');
```

`to_tsvector` produces a sorted collection of distinct normalized terms, or lexemes, with their positions. `to_tsquery` builds a search expression; here `&` requires both terms. `@@` asks whether the document matches. Specifying `english` in the generated column keeps the result independent of the session's default search configuration.
