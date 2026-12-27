---
title: 'When a JSON key deserves a column'
excerpt: 'A theme setting is a good way to see how extracting, updating and indexing a JSON value fit together in Postgres.'
publishDate: '2026-01-10T05:29:54Z'
tags: [postgres, sql, json]
course: mastering-postgres
order: 5
---

## Would I give this key its own column?

If I'm always filtering users by `settings->>'theme'`, it's worth asking why `theme` lives in JSON in the first place. If the keys are known, their types are fixed and I query them individually all the time, regular columns make those types and constraints explicit. A collection of optional settings that varies from user to user is a better candidate for JSON.

I'd usually choose `jsonb`. Postgres stores it in a parsed binary format, so it doesn't have to parse the text every time I ask for a key. It also supports indexing. The trade-off is some conversion work on input, and the binary representation can take more space. If storage is the deciding factor, I'd compare sizes with real payloads.

`json` validates the input but keeps the original text, including whitespace, key order and duplicate keys. That matters for something like a log where I want to read back exactly what the app sent. With `jsonb`, only the last value for a repeated key survives.

### Check before converting

On Postgres 16+, `IS JSON` lets me check text without throwing a cast error. I can also ask whether it's a `SCALAR`, `ARRAY` or `OBJECT`.

```sql
select
  '42' is json scalar,
  '[1, 2]' is json array,
  '{"theme":"dark","theme":"light"}' is json object,
  '{"theme":"dark","theme":"light"}' is json with unique keys;
-- true, true, true, false
```

That last distinction is easy to miss. Before migrating a `json` column to `jsonb`, I'd look for rows like this while the duplicate keys are still there:

```sql
select user_id, settings
from config
where settings is not null
  and not (settings::text is json with unique keys);
```

## Build a response in SQL

`json_build_object` takes alternating keys and values. The values don't all have to be strings. Here `id` stays a number and `roles` is an array, not a string containing array syntax.

```sql
select json_build_object(
  'id', 123,
  'name', 'nirjan',
  'roles', json_build_array('reader', 'author')
);
```

If I'm sending that straight back to a client, `json` is fine. If I'm going to keep working on it in SQL, there are `jsonb_build_object` and `jsonb_build_array`. To convert an existing SQL value, including an array or a whole row, there's `to_json` or `to_jsonb`.

For a list of users, I can pick the fields in a subquery and let `row_to_json` use the column names as keys:

```sql
select row_to_json(u) as user_json
from (select id, email from users) as u;
```

That still gives me one row per user. To get one row containing a single array, I can use `json_agg(row_to_json(u) order by u.id)` instead. Or I can build each object inside the aggregate if I want different names in the response:

```sql
select json_agg(
  json_build_object('userId', id, 'email', email) order by id
) as users_json
from users;
```

## Do I want JSON or text back?

I use `->` while I'm still navigating the document and `->>` when I want text. The path versions, `#>` and `#>>`, save some typing for nested values.

```sql
with example(doc) as (
  values ('{"user":{"name":"nirjan","roles":["author"]}}'::jsonb)
)
select
  doc -> 'user' -> 'name' as json_name,
  doc -> 'user' ->> 'name' as text_name,
  doc #> '{user,roles}' as roles,
  doc #>> '{user,roles,0}' as first_role
from example;
```

The first two results are `"nirjan"` as JSON and `nirjan` as text. Even a number comes back as text with `->>`, so I'd cast it before doing arithmetic. A missing key or array index gives me SQL `NULL` instead of an error. Text extraction also turns a JSON `null` into SQL `NULL`, so I can't use that alone to tell whether the key was present.

For a path that can match several values, `jsonb_path_query` returns a row per match. The empty path in `#>> '{}'` extracts the matched value itself as text.

```sql
select item #>> '{}' as name
from jsonb_path_query(
  '{"users":[{"name":"nirjan"},{"name":"sam"}]}'::jsonb,
  '$.users[*].name'
) as names(item);
```

### Containment and existence

`@>` asks whether the left side contains the JSON on the right. I don't need to supply the entire document. `?` checks for a top-level object key or a string element in a top-level array. `?|` checks for any of the supplied strings and `?&` checks for all of them.

```sql
select '["apple", "banana"]'::jsonb @> '["apple"]'::jsonb; -- true
select '["apple", "banana"]'::jsonb ? 'apple';             -- true
select '{"user":"nirjan"}'::jsonb ? 'user';               -- true
select '{"user":"nirjan"}'::jsonb ? 'nirjan';             -- false
select '["apple", "banana"]'::jsonb ?| array['apple', 'pear']; -- true
select '["apple", "banana"]'::jsonb ?& array['apple', 'pear']; -- false
```

## Turn a document back into rows

For an object, `jsonb_each` gives me a row per key with the value still in `jsonb`. `jsonb_each_text` gives me text values instead.

```sql
select key, value
from jsonb_each('{"theme":"dark","notifications":true}'::jsonb);
```

For an array of objects, I can tell Postgres what the columns should be and then query them like any other rows:

```sql
select product, price
from jsonb_to_recordset('[
  {"product":"headphones","price":222},
  {"product":"cable","price":12}
]'::jsonb) as items(product text, price numeric)
where price > 100;
```

For one object, `jsonb_to_record` saves me from wrapping it in `jsonb_build_array` just to use the recordset version.

## Change one setting without rebuilding the object in the app

`jsonb_set` returns a new document, so I have to assign it back to the column. `to_jsonb('light'::text)` makes a JSON string, complete with the quotes JSON requires. On Postgres 17+, `json_scalar('light'::text)::jsonb` works too.

```sql
update config
set settings = jsonb_set(settings, '{theme}', to_jsonb('light'::text))
where user_id = 1;
```

By default, `jsonb_set` can add the final key if it's missing, but it won't create missing parent objects. To remove a top-level key I can use `settings - 'theme'`. For a nested key, `#-` takes the whole path:

```sql
select '{"customer":{"name":"Sam","age":30}}'::jsonb #- '{customer,age}';
-- {"customer": {"name": "Sam"}}
```

The distinction I want to remember for arrays is **replace versus insert**. `jsonb_set` at an existing index replaces that item. `jsonb_insert` keeps it and adds another one. Its fourth argument is `insert_after`: `true` puts the new item after index zero, and the default, `false`, puts it before.

```sql
select jsonb_insert(
  '{"items":[{"product":"cable","price":12}]}'::jsonb,
  '{items,0}',
  '{"product":"headphones","price":222}'::jsonb,
  true
);
```

## Index the question I'm asking

For a lookup by one setting, a B-tree expression index can be enough. The extra parentheses tell Postgres I'm indexing an expression, and `->>` already returns text.

```sql
create index config_settings_theme_idx on config ((settings ->> 'theme'));

select user_id from config where settings ->> 'theme' = 'dark';
```

Another option is a generated column. This gives the expression a name, but I need to use that name in the query to take advantage of its index.

```sql
alter table config add column theme text
  generated always as (settings ->> 'theme') stored;
create index config_theme_idx on config (theme);

select user_id from config where theme = 'dark';
```

If the questions vary across keys, a GIN index on the whole `jsonb` document can support both containment and existence checks:

```sql
create index config_settings_idx on config using gin (settings);

select user_id from config where settings @> '{"theme":"dark"}'::jsonb;
select user_id from config where settings ? 'theme';
```

That first query asks for the same users as the earlier text comparison, but it uses a different operator on a different expression. That's why the shape of the query matters when choosing an index.

The default GIN operator class is `jsonb_ops`. If I mostly use containment, `using gin (settings jsonb_path_ops)` can give me a smaller, faster index for that workload. It also supports the JSONPath operators `@?` and `@@`, but not `?`, `?|` or `?&`. A whole-document GIN index can cost more space and write time than a B-tree on one key, so I wouldn't add all of these by default.
