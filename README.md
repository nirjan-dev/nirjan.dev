# nirjan.dev

Nirjan Khadka's personal website and software development blog, built with Astro 7, Markdown, MDX and Tailwind CSS. The profile focuses on backend and full-stack engineering while keeping the existing frontend writing and personal interests.

## Local setup

Use Node.js 24 LTS (`.nvmrc`) and pnpm 9, matching the GitHub workflows. `package.json` pins Vercel builds to `24.x`.

```sh
pnpm install
pnpm dev
```

The development server runs at `http://localhost:4321`.

| Command | Purpose |
| --- | --- |
| `pnpm build` | Run Astro checks and generate the static site in `dist/` |
| `pnpm preview` | Preview the production build locally |
| `pnpm test:e2e` | Run Playwright tests; install browsers with `pnpm exec playwright install --with-deps` first |
| `pnpm test:perf` | Run Unlighthouse against a local server at port 4321 |

## Content locations

- `src/pages/index.astro` and `src/pages/about.astro`: introduction and recent work. `/projects` links to code and working examples.
- Contact: the public inbox is `hi@nirjan.dev`. Readers can reply by email or reach `@nirjan.dev` on Bluesky. Vercel redirects old `/contact` links to `/about`.
- `src/utils/personSchema.ts`: structured person metadata; keep its title and description aligned with the profile pages.
- `src/layouts/PageLayout.astro`: shared layout and website schema.
- `/blog`, `/notes` and `/learning` show recent writing. Add `/tags` for the full tag directory or `/tags/javascript` for a single topic. Page one uses the base URL; later pages use `/page/2`, `/page/3` and so on, including within tags. Reserve `tags/` and `page/` for navigation, plus `standalone/` and `courses/` under Learning.
- `src/content/blog/`: Markdown articles and their images. See [Writing a blog post](#writing-a-blog-post).
- Sveltia saves drafts on public GitHub branches. Keep private material out of this repository. Use a quoted ISO `publishDate` for writing and optionally `updateDate`, `series`, `source`, `seoTitle` or `seoDescription`.
- **AI Assistant** offers **Review draft** using the selected provider. **View Preview** shows the last saved version. Vercel’s preview link on a CMS pull request opens the entry when present; deletions and hidden entries keep the homepage.
- `src/content/notes/`: quick Markdown notes. In Sveltia only the body is required. The title or opening text suggests the URL. Adjust **Slug** before publishing. Published URLs stay locked. `/notes` shows five full notes at a time, newest first.
- Save a draft before linking to it from another entry. Search by title or slug in **Link**, or use Markdown such as `[Go build flags](/notes/go-release-binary)`. Update links after renaming a draft. Each preview builds one branch, so publish the destination first.
- `src/content/learning/`: reference notes and course lessons. Include a title and Markdown body. The site derives missing excerpts, groups topics by tag, and lists recently updated notes first. `/learning/standalone` shows only notes without a course. A nested file `learning/databases/sqlite/indexes.md` maps to `/learning/databases/sqlite/indexes`.
- `src/content/courses/`: one Markdown overview per course with `title`, `totalLessons` and optional `provider`, `instructor`, `source` and description. Publish it before selecting it on learning notes. Set `course` to the overview filename without `.md` and `order` to a unique lesson number from 1 to `totalLessons`. Set `completed: false` for unfinished lessons. Progress at `/learning/courses` counts finished lessons, not the highest lesson number. Lessons keep their `/learning/` URLs as their order changes.
- `/search` searches published writing and course overviews locally. Open it with Ctrl+K or Cmd+K. `isDraft: true` hides an entry from the site, not from GitHub; hiding a course also hides its lessons.
- `/rss.xml` combines public writing. `/blog/rss.xml`, `/notes/rss.xml` and `/learning/rss.xml` are section feeds.
- The homepage lists the five most recent entries across sections. `src/content/featured/` adds selected blog posts without repeating recent entries.
- The homepage animation follows two experiments on a homemade computer: moving the sun and making stars twinkle. Use the pause control or your device’s reduced-motion setting for a still illustration.
- `public/`: static assets; `astro.config.ts` sets the canonical site to `https://nirjan.dev`.

Keep experience claims scoped to the actual work: 7+ years refers to overall software development, not time using Go or any cloud provider. Do not present AWS coursework as production experience.

## Writing a blog post

In Sveltia, start a new blog post, enter a title and write the body. The editor supplies the publication date. Upload images in the Markdown editor and add descriptive alt text. The site uses the opening text as the summary unless you supply an `excerpt`. Tags are optional, and the site’s default sharing image works without `ogImage`.

To write by hand, save `src/content/blog/my-first-post/index.md` for `/blog/my-first-post`:

```md
---
title: My first post
publishDate: "2026-01-20"
---

Here’s what I learned while building my first prototype.
```

Keep images beside `index.md` and link them as `![Prototype on the workbench](./prototype.webp)`. Astro optimizes these images. Notes and learning uploads still use `/media/writing/`.

For an article that needs imported components, use `index.mdx` **instead of** `index.md`. Edit MDX in Git, not Sveltia. Both formats use the same blog URLs, so each slug must be unique.

## Deleting content

Delete the entry in Sveltia or remove its source file. Before deleting a course, move or delete its lessons, or remove both `course` and `order` to keep them as standalone notes. Check hand-written links and remove images only if no other entry uses them.

The homepage skips deleted and draft posts, even when listed in `src/content/featured/index.md`. Remove stale slugs there before reusing them for unrelated posts.

## Monthly newsletter

`pnpm newsletter:preview` builds the site, initializes local D1 and serves both the site and signup Worker at `http://localhost:8787/newsletter` using Wrangler. Use a test address. No Cloudflare login or email delivery is needed. The local build posts to `/signup`, so use Wrangler, not `pnpm preview`, to test the form. `pnpm build` restores the normal site with signup closed.

Local preview uses Cloudflare’s Turnstile test keys. The widget and server verification need internet access, but no live credentials. For production, restrict the Turnstile widget to `nirjan.dev`, set `PUBLIC_TURNSTILE_SITE_KEY` for the site build, and store `TURNSTILE_SECRET` only as a Worker secret. Never commit keys or put the secret in site build variables.

Run `pnpm test:newsletter` for the Worker tests. Preview requests stay in a per-user database outside the shared checkout. Existing test data in `newsletter/.wrangler` is left untouched. To inspect local requests from `newsletter/`:

```sh
pnpm dlx wrangler@4.177.0 d1 execute nirjan-newsletter --local --persist-to "${XDG_STATE_HOME:-$HOME/.local/state}/nirjan-newsletter" --command 'SELECT email, name, status, requested_at FROM newsletter_signups'
```

Requests stay pending until the reader confirms. There is no sender yet. Duplicate requests leave existing consent and unsubscribe status untouched. Keep `.wrangler/` and exports private. Before enabling `NEWSLETTER_SIGNUP=production`, provision D1, apply `newsletter/schema.sql`, bind the database as `DB`, and deploy the Worker at `letters.nirjan.dev` with rate limiting. Only `https://nirjan.dev` can submit to that endpoint from a browser. Never enable `LOCAL_PREVIEW` on a deployed Worker.

## Deployment

Cloudflare Pages can serve the same static build: use Node 24, `PNPM_VERSION=9.15.9`, `pnpm build` and output directory `dist`. `public/_headers` carries the response headers. Keep branch previews disabled and deploy only approved content. Do not change DNS or remove the Vercel project until production routing and rollback have been reviewed.

Production publishing uses Vercel's native GitHub integration: pushes to `main` deploy to `nkwebdevs-projects/nirjan-dev`, with `nirjan.dev` assigned to production. The project and `package.json` both use Node.js 24.x. Check the Vercel deployment for the pushed commit and then the public site; a successful local build is not deployment proof. `vercel.json` supplies response headers.

Vercel publishes branch previews independently of GitHub Actions. The required **Build and test** check runs `pnpm build` on every pull request to `main` and push to `main`. It skips Playwright and Unlighthouse when all changes are Markdown or MDX under `src/content/` or images (AVIF, GIF, JPEG, PNG, WebP) there or under `public/media/writing/`. Mixed changes run the full suite. Dependabot security fixes require passing checks before auto-merge; major upgrades need manual review.
