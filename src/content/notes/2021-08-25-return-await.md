---
title: When I need return await
publishDate: '2021-08-25T08:54:03Z'
tags: [javascript, promises]
---

I used to read `return await` as an extra step. Inside a `try` block, though, it changes which errors I can catch.

```js
async function readSettings(response) {
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) return {};
    throw error;
  }
}
```

With `return response.json()`, the function has already left the `try` block when the promise rejects. The caller gets the parsing error instead of the fallback.

[Dmitri Pavlutin’s comparison of the two forms](https://dmitripavlutin.com/return-await-promise-javascript/)
