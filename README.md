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
- `src/content/{blog,notes,learning}/`: public writing. A nested path such as `learning/databases/sqlite/indexes.md` maps to `/learning/databases/sqlite/indexes`. Keep private drafts out of this repository, including branches.
- Writing frontmatter: `title`, `excerpt`, `tags` (an array), `publishDate` (quoted ISO date), optional `updateDate`, `series`, `source`, `seoTitle`, `seoDescription` and `ogImage`. The site image is the fallback. Assets referenced under `/media/writing/` belong in `public/media/writing/`.
- `/rss.xml` combines public writing. `/blog/rss.xml`, `/notes/rss.xml` and `/learning/rss.xml` are section feeds.
- `src/content/featured/`: homepage featured-post selection.
- `public/`: static assets; `astro.config.ts` sets the canonical site to `https://nirjan.dev`.

Keep experience claims scoped to the actual work: 7+ years refers to overall software development, not time using Go or any cloud provider. Do not present AWS coursework as production experience.

## Editing with Sveltia CMS

Open [nirjan.dev/admin](https://nirjan.dev/admin) on a trusted device and choose **Sign In Using Access Token**. Use an expiring [fine-grained GitHub token](https://github.com/settings/personal-access-tokens/new?name=nirjan.dev+CMS&contents=write&pull_requests=write) for **only** `nirjan-dev/nirjan.dev`, with **Contents** and **Pull requests** set to **Read and write**. For preview links in the editor, allow read access to **Deployments** and **Commit statuses**. Never paste the token into a branch preview or commit it.

- **Blog posts:** edit an existing article as MDX source. Keep imports, components and relative image paths intact. Articles already marked `isDraft` stay off the site, including previews.
- **Notes:** create a note with a title, excerpt for listings, tags, date and Markdown body. Its filename determines the URL, e.g. `src/content/notes/first-note.md` becomes `/notes/first-note`.
- **Save Draft** creates or updates a **public** GitHub pull request, not a private draft. Check the diff, build and Vercel preview there. Reopen the draft and choose **Publish Entry** to merge it into `main` and trigger production deployment. For a test, discard the draft instead. Discarding does not erase public history.

## Deployment

Cloudflare Pages can serve the same static build: use Node 24, `PNPM_VERSION=9.15.9`, `pnpm build` and output directory `dist`. `public/_headers` carries the response headers. Keep branch previews disabled and deploy only approved content. Do not change DNS or remove the Vercel project until production routing and rollback have been reviewed.

Production publishing uses Vercel's native GitHub integration: pushes to `main` deploy to `nkwebdevs-projects/nirjan-dev`, with `nirjan.dev` assigned to production. The project and `package.json` both use Node.js 24.x. Check the Vercel deployment for the pushed commit and then the public site; a successful local build is not deployment proof. `vercel.json` supplies response headers.

Vercel also publishes branch previews. GitHub Actions does not deploy or need Vercel secrets. On pull requests to `main` and pushes to `main`, it builds the site and runs Playwright and Unlighthouse against the local build. Dependabot security fixes require passing checks before auto-merge; major upgrades need manual review.
