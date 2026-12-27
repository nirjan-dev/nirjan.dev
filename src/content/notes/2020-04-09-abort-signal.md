---
title: What if the signal was already aborted?
publishDate: '2020-04-09T09:17:09Z'
tags: [javascript, async]
---

The easy case to miss when [making a task cancellable](https://ckeditor.com/blog/Aborting-a-signal-how-to-cancel-an-asynchronous-task-in-JavaScript/): the caller can cancel **before** handing me the signal. An event listener won’t hear an `abort` event that already happened.

```js
function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    function cancel() {
      clearTimeout(timer);
      reject(new DOMException('Cancelled', 'AbortError'));
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
  });
}
```

I need both pieces: the current state for a cancellation I’ve missed, and the listener for one that might happen later.
