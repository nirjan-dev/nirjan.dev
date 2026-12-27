---
title: Stop the page jumping when a panel changes
publishDate: '2020-11-05T02:02:52Z'
tags: [css, layout]
---

If I switch between a chart and its text description, I don’t want everything below them to move. I also don’t know which one will be taller on a phone.

```css
.panel { display: grid; }
.panel > * { grid-area: 1 / 1; }
.panel > .inactive { visibility: hidden; }
```

Both views occupy the same grid cell. The hidden one still contributes to its height, so the taller view wins. `display: none` would take it out of the calculation.

[Prevent layout shifts with CSS grid stacks](https://www.hsablonniere.com/prevent-layout-shifts-with-css-grid-stacks--qcj5jo/)
