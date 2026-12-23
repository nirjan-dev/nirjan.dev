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

- `src/pages/index.astro` and `src/pages/about.astro`: current positioning and recent work. The About page curates public project code and working entry points; keep descriptions scoped to implemented behaviour.
- `src/pages/contact.astro`: contact details and the existing Web3Forms contact form. Public email: `hi@nirjan.dev`.
- `src/utils/personSchema.ts`: structured person metadata; keep its title and description aligned with the profile pages.
- `src/layouts/PageLayout.astro`: shared layout and website schema.
- `src/pages/blog.astro` and `src/pages/blog/tags/[...tag].astro`: blog listing metadata and navigation.
- `src/content/blog/`: historical MDX articles and their assets. Profile updates should not rewrite historical posts.
- Sveltia saves drafts on public GitHub branches. Keep private material out of this repository. Use a quoted ISO `publishDate` for writing and optionally `updateDate`, `series`, `source`, `seoTitle`, `seoDescription` or `ogImage`. Blog posts also need `title`, `excerpt` and `tags`. Assets referenced under `/media/writing/` belong in `public/media/writing/`.
- `src/content/notes/`: quick Markdown notes. In Sveltia only the body is required. Title and tags are optional. `/notes` shows the complete text, newest first.
- `src/content/learning/`: reference notes and course lessons. Include a title and Markdown body. The site derives missing excerpts, groups topics by tag, and lists recently updated notes first. A nested file `learning/databases/sqlite/indexes.md` maps to `/learning/databases/sqlite/indexes`.
- `src/content/courses/`: one Markdown overview per course with `title`, `totalLessons` and optional `provider`, `instructor`, `source` and description. Publish it before selecting it on learning notes. Set `course` to the overview filename without `.md` and `order` to a unique lesson number from 1 to `totalLessons`. Set `completed: false` for unfinished lessons. Progress at `/learning/courses` counts finished lessons, not the highest lesson number. Lessons keep their `/learning/` URLs as their order changes.
- `/search` searches published writing and course overviews locally. `isDraft: true` hides an entry from the site, not from GitHub; hiding a course also hides its lessons.
- `/rss.xml` combines public writing. `/blog/rss.xml`, `/notes/rss.xml` and `/learning/rss.xml` are section feeds.
- `src/content/featured/`: homepage featured-post selection.
- `public/`: static assets; `astro.config.ts` sets the canonical site to `https://nirjan.dev`.

Keep experience claims scoped to the actual work: 7+ years refers to overall software development, not time using Go or any cloud provider. Do not present AWS coursework as production experience.

## Deployment

Cloudflare Pages can serve the same static build: use Node 24, `PNPM_VERSION=9.15.9`, `pnpm build` and output directory `dist`. `public/_headers` carries the response headers. Keep branch previews disabled and deploy only approved content. Do not change DNS or remove the Vercel project until production routing and rollback have been reviewed.

Production publishing uses Vercel's native GitHub integration: pushes to `main` deploy to `nkwebdevs-projects/nirjan-dev`, with `nirjan.dev` assigned to production. The project and `package.json` both use Node.js 24.x. Check the Vercel deployment for the pushed commit and then the public site; a successful local build is not deployment proof. `vercel.json` supplies response headers.

Vercel publishes branch previews independently of GitHub Actions. The required **Build and test** check runs `pnpm build` on every pull request to `main` and push to `main`. It skips Playwright and Unlighthouse when all changes are Markdown or MDX under `src/content/` or images (AVIF, GIF, JPEG, PNG, WebP) there or under `public/media/writing/`. Mixed changes run the full suite. Dependabot security fixes require passing checks before auto-merge; major upgrades need manual review.
