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
- `src/content/{blog,notes,learning}/`: approved articles only. A nested path such as `learning/databases/sqlite/indexes.md` maps to `/learning/databases/sqlite/indexes`. Keep private drafts and review builds out of this repository, including branches.
- Writing frontmatter: `title`, `excerpt`, `tags` (an array), `publishDate` (quoted ISO date), optional `updateDate`, `series`, `source`, `seoTitle`, `seoDescription` and `ogImage`. The site image is the fallback. Assets referenced under `/media/writing/` belong in `public/media/writing/`.
- `/rss.xml` combines public writing. `/blog/rss.xml`, `/notes/rss.xml` and `/learning/rss.xml` are section feeds.
- `src/content/featured/`: homepage featured-post selection.
- `public/`: static assets; `astro.config.ts` sets the canonical site to `https://nirjan.dev`.

Keep experience claims scoped to the actual work: 7+ years refers to overall software development, not time using Go or any cloud provider. Do not present AWS coursework as production experience.

## Deployment

Cloudflare Pages can serve the same static build: use Node 24, `PNPM_VERSION=9.15.9`, `pnpm build` and output directory `dist`. `public/_headers` carries the response headers. Keep branch previews disabled and deploy only approved content. Do not change DNS or remove the Vercel project until production routing and rollback have been reviewed.

Production publishing uses Vercel's native GitHub integration: pushes to `main` deploy to `nkwebdevs-projects/nirjan-dev`, with `nirjan.dev` assigned to production. The project and `package.json` both use Node.js 24.x. Check the Vercel deployment for the pushed commit and then the public site; a successful local build is not deployment proof. `vercel.json` supplies response headers.

Vercel publishes branch previews independently of GitHub Actions. The required **Build and test** check runs `pnpm build` on every pull request to `main` and push to `main`. It skips Playwright and Unlighthouse when all changes are Markdown or MDX under `src/content/` or images (AVIF, GIF, JPEG, PNG, WebP) there or under `public/media/writing/`. Mixed changes run the full suite. Dependabot security fixes require passing checks before auto-merge; major upgrades need manual review.
