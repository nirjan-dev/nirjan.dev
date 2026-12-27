---
title: 'Postgres queries, from joins to ranked search'
excerpt: 'I use bookmarks and movie data to work through missing rows, window frames, recursive queries and full-text search.'
publishDate: '2026-04-07T14:06:08Z'
tags: [postgres, sql]
course: mastering-postgres
order: 4
---

## Which rows do I want to keep?

Suppose I have `users(id, first_name, last_name)` and `bookmarks(id, user_id, url, saved_on)`. Both tables have a primary key called `id`, and `bookmarks.user_id` references `users.id`. For the bookmark examples below, there's no precise creation timestamp. I'll use higher IDs as a stand-in for more recent bookmarks. That's an assumption about this dataset, not a guarantee an ID gives me.

```sql
select u.id, u.first_name, b.url
from users as u
join bookmarks as b on b.user_id = u.id
limit 10;
```

A plain `join` is an inner join. A user with five bookmarks contributes five rows. A user with no bookmarks disappears. So that limit is ten **pairs**, not ten users.

With the same `on` condition, here's what changes with an outer join (`outer` itself is optional):

- `left join` keeps every user. A user without bookmarks gets one row with `null` for the bookmark columns.
- `right join` keeps every bookmark, even one with no matching user, for instance if `user_id` is nullable and unset.
- `full join` keeps matches and unmatched rows from either side.

One index worth checking is on `bookmarks.user_id`. Postgres requires a unique key on the referenced side but doesn't automatically index the referencing column. An index helps when looking up a few users' bookmarks. For a join that needs most of the table, scanning it may still be cheaper.

### Every possible pair

A cross join doesn't look for matches at all. With 100 users and 500 movies, both of these produce 50,000 rows. If either table is empty, I get nothing, unlike a full outer join.

```sql
select * from users cross join movies;
-- Equivalent for these two tables:
select * from users, movies;
```

### Combining results from an active table and an archive

If I move old users to `users_archive`, I can search both tables and keep track of where each result came from:

```sql
select true as active, id, first_name, last_name
from users where first_name = 'Sam'
union all
select false as active, id, first_name, last_name
from users_archive where first_name = 'Sam'
order by active desc, id;
```

The two queries need the same number of columns, with compatible types in corresponding positions. `union all` keeps duplicates. `union` removes duplicate **whole rows**, so even `union` wouldn't merge an active and archived copy here: the flags differ. Neither form guarantees output order without `order by`.

If I only care about IDs, `intersect` finds IDs in both tables, and `except` finds IDs in the first but not the second:

```sql
select id from users
except
select id from users_archive;
```

Both remove duplicates by default. With `except all`, three copies on the left minus one on the right leaves two. `intersect all` would keep one.

## Joining a subquery or filtering with it

I can put a query in parentheses, name its result and join it like a table. Here I want the URL in the output:

```sql
select u.first_name, secure.url
from users as u
join (
  select user_id, url from bookmarks
  where starts_with(url, 'https://')
) as secure on secure.user_id = u.id
limit 100;
```

But if all I want is users with at least 16 bookmarks, I don't need a row for each bookmark. I can use the subquery as a filter:

```sql
select * from users
where id in (
  select user_id from bookmarks
  group by user_id
  having count(*) >= 16
);
```

### One bookmark per user with `lateral`

What if I want the latest URL for each user? Putting `limit 1` in an independent subquery would pick one bookmark for the **entire table**. `lateral` lets the subquery in `from` refer to the user on its left.

```sql
select u.id, u.first_name, latest.url
from users as u
left join lateral (
  select b.url from bookmarks as b
  where b.user_id = u.id
  order by b.id desc
  limit 1
) as latest on true
order by u.id
limit 100;
```

The matching condition is already inside the subquery, hence `on true`. The left join keeps users with no bookmarks. I think of this as a lookup per user, so the cost of each lookup matters. An index on `bookmarks (user_id, id desc)` can find the first matching entry in the right order without sorting each user's bookmarks.

## Generating the rows a report is missing

For the movie examples, assume `movies(id, title, director, genre, releaseyear, plot)`, with an integer year and one lowercase genre per movie.

```sql
select releaseyear, count(*) as action_movies
from movies
where genre = 'action'
group by releaseyear
order by releaseyear;
```

A year without an action movie doesn't show up with a count of zero. It doesn't show up at all. To get a continuous series from 1923 through 2017, I need to start with the years, not the movies.

```sql
select y.year, coalesce(m.action_movies, 0) as action_movies
from generate_series(1923, 2017) as y(year)
left join (
  select releaseyear, count(*) as action_movies
  from movies
  where genre = 'action'
  group by releaseyear
) as m on m.releaseyear = y.year
order by y.year;
```

The left join preserves every generated year. `coalesce` turns the missing count into zero. If I joined directly to individual movies instead, I'd count `m.id`, not `*`, since even an unmatched year gets a row.

### Putting sequences side by side

Sometimes there isn't a join key. I want the first item from one series beside the first item from another, then the second beside the second, and so on.

```sql
select * from rows from (
  generate_series(1, 10),
  generate_series(101, 110)
) as pairs(low, high);
```

This gives `(1, 101)` through `(10, 110)`, not the 100 combinations of a cross join. If one series runs out first, Postgres pads its column with nulls.

### Other functions I can query like tables

```sql
select * from unnest(array['sql', 'postgres', 'search'])
  with ordinality as tags(tag_name, position);

select * from jsonb_to_recordset(
  '[{"id":1,"name":"sql"},{"id":2,"name":"search"}]'::jsonb
) as tags(id int, name text);

select regexp_matches('item-12 item-34', 'item-([0-9]+)', 'g');

select * from string_to_table('sql,postgres,search', ',') as tags(tag_name);
```

- `unnest` expands an array. `with ordinality` numbers the output starting at 1, regardless of the array's lower bound.
- `json_to_recordset` and `jsonb_to_recordset` expand arrays of objects. I specify the columns and types I want back.
- `regexp_matches` returns an array of captures per match here. The `g` flag gives me all matches rather than just the first.
- `string_to_table` splits on a delimiter and returns one row per piece.

## Grouping and counting

For `sales(employee_id, amount, sale_date)`, grouping by employee gives me one row per employee who made a sale:

```sql
select employee_id, count(*) as sales_count, sum(amount) as total
from sales
group by employee_id
having count(*) >= 5;
```

`where` filters individual rows before grouping. `having` filters the resulting groups. For each selected column outside the grouping key, I usually need to say how to combine its values. Postgres can also recognize that a grouped primary key determines the other columns of its table.

Besides `avg`, `sum`, `min`, `max` and `count`, there's `json_agg` to collect values, `any_value` for an arbitrary non-null value (Postgres 16+), and `bool_and` and `bool_or` to check whether all or any of the non-null inputs are true.

If the filter applies to just one count, I can put it right beside that count:

```sql
select director,
       count(*) as total,
       count(*) filter (where genre = 'horror') as horror_movies
from movies
group by director
order by horror_movies desc;
```

This keeps directors with zero horror movies. A `where genre = 'horror'` on the whole query would lose them and change the total.

### Several breakdowns in one query

```sql
select director, genre, count(*) as movies_count,
       grouping(director) as all_directors,
       grouping(genre) as all_genres
from movies
group by grouping sets ((director), (genre), ());
```

I get counts by director, counts by genre and a grand total. There's no director-and-genre pair in this report. An omitted column shows up as `null`; `grouping(column)` returns 1 when it's omitted, so I can distinguish a subtotal from a movie whose director is unknown.

Two shortcuts for changing that last line:

```sql
-- Each director's genres, each director's total, grand total
select director, genre, count(*) from movies
group by rollup (director, genre);
-- grouping sets ((director, genre), (director), ())

-- Include totals by genre across all directors too
select director, genre, count(*) from movies
group by cube (director, genre);
-- grouping sets ((director, genre), (director), (genre), ())
```

`rollup` drops columns from the right, so their order matters. `cube` includes every subset.

## Window functions keep the original rows

If I group by year, I lose the individual movie titles. With a window I can keep each movie and put the year's count next to it:

```sql
select releaseyear, title, director,
       count(*) over (partition by releaseyear) as movies_in_year,
       count(*) over () as movies_in_result
from movies;
```

`over ()` uses the whole result. `partition by` starts a separate calculation for each year.

### Why does `last_value` return the current bookmark?

```sql
select user_id, id,
       first_value(id) over (partition by user_id order by id) as first_id,
       last_value(id) over (partition by user_id order by id) as last_id
from bookmarks
order by user_id, id;
```

For a user with bookmark IDs 3, 8 and 12, `first_id` is always 3, but `last_id` is 3, then 8, then 12. The partition is all three rows. The **frame** is the part of that partition the function considers for the current row. With `order by`, the default frame ends at the last row tied with the current one. IDs are unique, so that's the current row.

For `last_value` alone, `rows between current row and unbounded following` would reach the end. To get both ends on every row, I can name a window that spans the entire partition:

```sql
select b.*,
       row_number() over w as bookmark_number,
       first_value(id) over w as first_id,
       last_value(id) over w as last_id
from bookmarks as b
window w as (
  partition by user_id order by id
  rows between unbounded preceding and unbounded following
)
order by user_id, id
limit 50;
```

Naming the window keeps the definitions identical without repeating them. It doesn't by itself guarantee a faster plan.

### Five days isn't five rows

Frame boundaries can be `current row`, an offset `preceding` or `following`, or an unbounded start or end. `rows` counts individual rows, `groups` counts groups tied on the ordering key, and `range` works in terms of the ordering values.

```sql
select s.*,
       max(amount) over (
         order by sale_date
         range between interval '5 days' preceding
                   and interval '5 days' following
       ) as nearby_max
from sales as s;
```

With a date-valued `sale_date`, this compares each sale to the largest sale from five days before through five days after, inclusive. There's no partition, so sales by other employees count too.

## Giving a query steps with `with`

A common table expression (CTE) lets me name an intermediate result for one statement. Here's the active and archived user search again, this time with the name filter in one place:

```sql
with all_users as (
  select false as archived, id, first_name, last_name from users
  union all
  select true as archived, id, first_name, last_name from users_archive
)
select * from all_users where first_name = 'Sam';
```

Later CTEs can use earlier ones. A CTE can even hide a table of the same name; I can still use `public.users` to refer to the underlying table in that schema.

A CTE isn't necessarily a stored intermediate result. Postgres can fold a non-recursive, side-effect-free query into its parent, commonly when it's referenced once. `as materialized` keeps it separate; `as not materialized` can allow folding even with multiple references, potentially repeating work. I'd check `explain` before choosing either.

### Latest three bookmarks per user

I need one step to number the bookmarks and another to filter on those numbers. A `limit 3` at the end would give me three bookmarks total.

```sql
with ranked_bookmarks as (
  select b.*,
         row_number() over (partition by user_id order by id desc) as num
  from bookmarks as b
)
select * from ranked_bookmarks
where num <= 3
order by user_id, num;
```

### Only the first and last bookmarks

`lag` looks at the previous row and `lead` at the next. With no default supplied, a missing neighbor gives me `null`. Since a bookmark ID itself can't be null, that's a reliable boundary check here.

```sql
with edges as (
  select b.*,
         (lag(id) over w) is null as is_first,
         (lead(id) over w) is null as is_last
  from bookmarks as b
  window w as (partition by user_id order by id)
)
select * from edges
where is_first or is_last
order by user_id, id;
```

A user with a single bookmark gets one row with both flags true.

### Walking a tree recursively

A recursive CTE needs a starting result and a step that eventually stops producing rows. Counting to ten makes the stopping condition easy to see:

```sql
with recursive nums(n) as (
  select 1
  union all
  select n + 1 from nums where n < 10
)
select n from nums order by n;
```

The more useful case is a table that points back to itself, like employees with a `manager_id`, threaded comments or `categories(id, name, parent_id)`. Suppose each category has one parent except the roots, and the data forms a tree.

```sql
with recursive tree as (
  select id, name, 1 as depth, name::text as path
  from categories
  where parent_id is null
  union all
  select c.id, c.name, t.depth + 1, t.path || ' / ' || c.name
  from tree as t
  join categories as c on c.parent_id = t.id
)
select * from tree order by path;
```

The first query finds the roots. Each pass joins the previous level to its children and extends the path. Once there are no children, the recursion stops. For a graph like links between articles, I'd also need to handle cycles, for example by tracking visited IDs along each path.

## Nulls change how filters work

`null` means there's no known value. It isn't an empty string, and `null = null` evaluates to unknown, not true. That's why the bookmark query uses `is null`. A `where` clause keeps only true results.

```sql
select null is null,                    -- true
       null is distinct from null,      -- false
       null is not distinct from null,  -- true
       coalesce(null, null, 1, 2),      -- 1
       nullif('', '');                  -- null
```

`coalesce` picks the first non-null argument. `nullif(a, b)` gives me null when the values are equal and `a` otherwise. For sorting, Postgres defaults to `nulls last` with ascending order and `nulls first` with descending order. I can specify either explicitly.

A subtle case: `7 not in (2, null)` is unknown. If even one bookmark has a null `user_id`, a `not in` subquery can lose every user I expected to see. To find users without bookmarks, I'd write:

```sql
select u.* from users as u
where not exists (
  select 1 from bookmarks as b where b.user_id = u.id
);
```

If a bookmark must always belong to a user, that's a good reason to make `user_id` `not null` in the first place.

## Cursor pagination needs a unique order

Sorting by first and last names isn't enough. Two users can share both. Adding `id` breaks the tie, and the client can send back all three values from the last row of the previous page.

```sql
select id, first_name, last_name
from users
where (first_name, last_name, id) > ($1, $2, $3)
order by first_name, last_name, id
limit 10;
```

For page one, omit the `where`. After that the comparison checks first name, then last name on a tie, then ID if both names match. This version assumes non-null names and ascending order for every key. If names can be null, adding `nulls last` alone won't fix the cursor comparison.

## Views during a migration

A regular view stores a query, not a snapshot of the rows. That's handy when the app still reads `users` but some rows now live in `users_archive`.

```sql
show search_path;
create schema views;

create view views.users as
select id, first_name, last_name from public.users
union all
select id, first_name, last_name from public.users_archive;

set search_path = views, public;
select * from users;
reset search_path;
```

This assumes both base tables are in `public` and the three columns are what the reader needs. The usual default path includes `"$user"` and `public`. Here the session looks in `views` first, so the unqualified read finds the view. I'd only put trusted schemas on that path. A `union all` view isn't automatically updatable, so this trick doesn't transparently migrate writes.

### Historical counts plus live data

A materialized view stores its result. That can save a lot of repeated grouping, but the counts stay frozen until a refresh. Suppose `saved_on` is a non-null date and older counts can lag behind changes. I'd like to read recent days directly from `bookmarks`.

```sql
create materialized view bookmarks_rollup_historic as
select saved_on, count(*) as saves
from bookmarks
where saved_on < current_date - 1
group by saved_on;

create view bookmarks_rollup as
select saved_on, saves from bookmarks_rollup_historic
union all
select saved_on, count(*) as saves
from bookmarks
where saved_on > (
  select coalesce(max(saved_on), '-infinity'::date)
  from bookmarks_rollup_historic
)
group by saved_on;

refresh materialized view bookmarks_rollup_historic;
```

The important detail is where the live query starts. If both queries used yesterday as a moving cutoff, midnight could push a day out of the live results before the next refresh picked it up. Using the last **stored** date keeps the two ranges together. If the snapshot is empty, the live query covers all ordinary dates. Backdated edits within the stored range still need a refresh.

## Upserts for cache entries and counters

Assume `kv` has a unique text `key` and an integer `value`. I can insert a cache entry or replace its value in one statement:

```sql
insert into kv (key, value)
values ('cache:foo', 345)
on conflict (key) do update set value = excluded.value
returning *;
```

`excluded.value` is what I tried to insert. `kv.value` is what's already stored. For an event counter, the distinction lets me add rather than replace:

```sql
insert into kv (key, value)
values ('events:opened', 1)
on conflict (key) do update set value = kv.value + excluded.value
returning value;
```

## Searching movie titles and plots

For a case-insensitive substring, `ilike` may be all I need:

```sql
select title, releaseyear from movies
where title ilike '%oregon%'
order by releaseyear desc;
```

For words and phrases, full-text search asks a different question. `to_tsvector` turns the document into normalized terms called lexemes, `to_tsquery` builds a query, and `@@` tests whether the document matches it.

```sql
select title from movies
where to_tsvector('english', title)
      @@ to_tsquery('english', 'star <-> (wars | trek)')
limit 40;
```

`&` requires both terms, `|` allows either, and `<->` requires the next position. Here I want “star” immediately followed by “wars” or “trek”. A single term like `star` works too. For input from a search box, I don't want to require people to write those operators.

```sql
select plainto_tsquery('english', 'star wars'),
       phraseto_tsquery('english', 'star wars'),
       websearch_to_tsquery('english', '"star wars" OR trek -trailer');
```

The first requires all surviving terms in any order. The second preserves order and distance, including gaps from stop words. It's still a normalized phrase, not an exact substring. The last understands quoted phrases, `OR` and exclusions. I'd pass the search string as a query parameter.

### Ranking the matches

```sql
with search as (
  select websearch_to_tsquery('english', 'fight') as q
)
select m.title, ts_rank(to_tsvector('english', m.title), s.q) as rank
from movies as m cross join search as s
where to_tsvector('english', m.title) @@ s.q
order by rank desc, m.id
limit 40;
```

A repeated term can push *Fight, Zatoichi, Fight* above *Fight Club*. If short titles should get more credit, the third argument to `ts_rank` accepts normalization flags. `1` divides by one plus the logarithm of document length, while `2` divides by length. These are options, not points on a strength scale.

### Weighting and indexing two fields

I can concatenate two vectors directly with `||`. `setweight` labels their lexemes so a match in the title can count for more than one buried in the plot. The labels run from `A` to `D`, with `A` highest by default and unlabelled terms treated as `D`.

```sql
alter table movies add column search_vectors tsvector
generated always as (
  setweight(to_tsvector('english', coalesce(title, '')), 'B') ||
  to_tsvector('english', coalesce(plot, ''))
) stored;

create index idx_movies_search_gin on movies using gin (search_vectors);
```

`coalesce` keeps a missing plot from wiping out the title vector. Specifying `english` makes the expression independent of the session's default text search configuration. The stored column moves vector generation to writes, and the GIN index helps find matches. I still need to rank the matching rows.

Here's a search that gives action movies a small extra boost and highlights matching words in the title:

```sql
with search as (
  select websearch_to_tsquery('english', 'fight') as q
)
select m.title,
       ts_rank(m.search_vectors, s.q, 1)
         + case when m.genre = 'action' then 0.1 else 0 end as rank,
       ts_headline('english', m.title, s.q,
                   'StartSel=<mark>,StopSel=</mark>') as highlighted
from movies as m cross join search as s
where m.search_vectors @@ s.q
order by rank desc, m.id
limit 40;
```

The genre bonus changes the order, not which movies qualify. A plot-only match can leave the title unmarked. `ts_headline` uses `<b>` by default; the fourth argument changes the wrappers. It doesn't sanitize the original text, so I wouldn't render the result as trusted HTML.
