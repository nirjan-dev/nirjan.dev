import type { Section, Writing } from './writing';

type Topic = { tag: string; count: number };
export type Archive = {
  section: Section;
  view: 'recent' | 'standalone' | 'tags';
  tag?: string;
  topics: Topic[];
  posts: Writing[];
  total: number;
  page: number;
  pages: number;
  base: string;
};

export function pageUrl(base: string, page: number) {
  return page === 1 ? base : `${base}/page/${page}`;
}

export function modified({ data }: Writing) {
  return (data.updateDate ?? data.publishDate).getTime();
}

export function archivePaths(section: Section, writing: Writing[]) {
  const posts = writing.filter((post) => post.collection === section);
  if (section === 'learning') posts.sort((a, b) => modified(b) - modified(a));
  const groups = new Map<string, Writing[]>();
  for (const post of posts) {
    for (const tag of post.data.tags) {
      const group = groups.get(tag);
      if (group) group.push(post);
      else groups.set(tag, [post]);
    }
  }
  const topics = Array.from(groups, ([tag, group]) => ({ tag, count: group.length }))
    .sort((a, b) => a.tag.localeCompare(b.tag));
  const size = section === 'blog' ? 8 : 5;
  const paths: { params: { section: Section; slug?: string }; props: Archive }[] = [];

  function add(view: Archive['view'], entries: Writing[], tag?: string) {
    const prefix = view === 'recent' ? '' : tag ? `tags/${tag}` : view;
    const base = prefix ? `/${section}/${prefix}` : `/${section}`;
    const total = entries.length;
    // Empty sections still need a landing page.
    const pages = Math.max(1, Math.ceil(total / size));
    for (let page = 1; page <= pages; page++) {
      const slug = pageUrl(base, page).slice(section.length + 2) || undefined;
      paths.push({
        params: { section, slug },
        props: {
          section, view, tag, topics, base, total, page, pages,
          posts: pages === 1 ? entries : entries.slice((page - 1) * size, page * size),
        },
      });
    }
  }

  add('recent', posts);
  add('tags', []);
  for (const [tag, group] of groups) add('tags', group, tag);
  if (section === 'learning') add('standalone', posts.filter((post) => !post.data.course));
  return paths;
}
