---
title: 'Finding related articles with pgvector'
excerpt: 'Article recommendations and semantic search use almost the same SQL, but adding a vector index can change which results come back.'
publishDate: '2026-01-09T07:36:06Z'
tags: [postgres, sql, pgvector]
course: mastering-postgres
order: 6
---

## Start with four numbers

An embedding model can turn a piece of text into a list of floating-point numbers. The useful part is how those lists relate to each other. Two articles can use different words for the same idea and still end up close together in the model's vector space.

The model produces the embeddings. [pgvector](https://github.com/pgvector/pgvector#installation) lets me store and compare them in Postgres. Once it's installed on the server, I need to enable the extension in the database. The extension name in SQL is `vector`, not `pgvector`.

```sql
create extension if not exists vector;

create table products_v (
  name text not null,
  embedding vector(4) not null
);

insert into products_v (name, embedding) values
  ('product a', '[1,2,3,4]'),
  ('product b', '[1,2,3,10]');
```

Four dimensions make the arithmetic easy to follow. In practice, I'd set the dimension to the output size of the embedding model. Two models producing the same number of dimensions doesn't mean their embeddings are comparable.

```sql
select name, embedding <-> '[1,2,3,12]' as distance
from products_v
order by distance;
```

`<->` measures Euclidean distance. Only the last coordinate differs here, so product B comes first with a distance of `2`, then product A with `8`.

## Related articles and search are almost the same query

Say `articles` has an `id`, a `title` and an `embedding` generated from the article text. If I'm reading article 18, I already have the vector I need to find five similar articles. I want to leave article 18 out, or it'll be its own closest match.

```sql
select a.id, a.title
from articles as a
join articles as current_article on current_article.id = 18
where a.id <> current_article.id
  and current_article.embedding is not null
  and a.embedding is not null
order by a.embedding <-> current_article.embedding
limit 5;
```

The join also handles a missing article or one that hasn't been embedded yet. In either case I get no recommendations instead of five unrelated rows.

For semantic search, the starting point is the reader's search text. I'd embed that using the model's query settings and pass the resulting vector as `$1` from the app:

```sql
select id, title
from articles
where embedding is not null
order by embedding <-> $1::vector
limit 5;
```

The part that's easy to forget is what happens when I edit an article. If the text used for the embedding changes, the old vector still describes the old article. A background job can regenerate it and save it back to the row. If edits can happen in quick succession, the job should check that it's still writing against the same revision it read.

## Which way do I sort?

The operator depends on what the embedding model was trained for. I'd start with the provider's recommendation and compare results on searches that matter for my data.

- `<->` is L2, or Euclidean distance.
- `<+>` is L1, or Manhattan distance: add up the absolute differences in each coordinate.
- `<=>` is cosine distance. Subtract it from `1` to get cosine similarity.
- `<#>` is the **negative** inner product. Multiply it by `-1` to get the inner product.

The minus sign on `<#>` lets me sort in ascending order just like the distance operators. For an index-friendly cosine query, I can display similarity in the result but still order by the distance operator directly:

```sql
select title, 1 - (embedding <=> $1::vector) as similarity
from articles
where embedding is not null
order by embedding <=> $1::vector
limit 5;
```

## An index can change the recommendations

Normally I'd expect an index to change how fast I get an answer, not which rows I get. Without an approximate index, pgvector does an exact nearest-neighbor search. If Postgres uses an IVFFlat or HNSW index, the search is approximate. It can miss a close match.

I'd keep the exact results for a few representative queries and compare how many of the same top five articles come back after tuning the index. That's a more useful comparison than timing the query alone.

### IVFFlat

IVFFlat groups vectors into lists and searches a subset of the lists closest to the query. It learns those groups from existing vectors, so I'd load representative data before building the index.

```sql
create index articles_embedding_ivfflat on articles
using ivfflat (embedding vector_cosine_ops) with (lists = 10);
```

A starting point for `lists` is the row count divided by 1,000 up to a million rows, then the square root of the row count above that. So `10` here would be a starting point for 10,000 articles. `ivfflat.probes` controls how many lists to search at query time. Searching more lists can find more of the true nearest neighbors at the cost of more work.

### HNSW

HNSW builds a graph of nearby vectors. It doesn't need a training step, so I can create it before loading the data. It often gives better recall at the same query speed than IVFFlat, but the index takes more memory and longer to build.

```sql
create index articles_embedding_hnsw on articles
using hnsw (embedding vector_ip_ops);
```

These examples intentionally use different metrics. The IVFFlat index above is for cosine distance (`<=>`), while the HNSW one is for negative inner product (`<#>`). Neither matches the original `<->` recommendations query. For that I'd use `vector_l2_ops` with either index. For L1, `vector_l1_ops` is available with HNSW, not IVFFlat.
