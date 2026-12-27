---
title: Two ways to export a default
publishDate: '2021-07-18T03:13:51Z'
tags: [javascript, modules]
---

What does a default import of this module give me?

```js
let count = 1;
export default count;
count = 2;
```

It’s `1`. Change the middle line to `export { count as default }` and it’s `2`. The first form evaluates the expression right there. The second exports a live binding to `count`.

Reassigning the variable is the important bit. If it held an object, changing a property on that same object would still be visible in both cases.

[Jake Archibald’s examples](https://jakearchibald.com/2021/export-default-thing-vs-thing-as-default/)
