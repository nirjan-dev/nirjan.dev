import MarkdownIt from "markdown-it";
import sanitizeHtml from "sanitize-html";

const markdown = new MarkdownIt({ html: true });

export function markdownText(body: string | undefined): string {
  return body ? htmlText(markdown.render(body)) : "";
}

// Keep block boundaries even in compact HTML. Return text, not safe HTML;
// callers must render it as text, including literal angle brackets in code.
export function htmlText(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["p", "div", "br", "li", "td", "th", "pre", "h1", "h2", "h3", "h4", "h5", "h6"],
    allowedAttributes: {},
    nonTextTags: ["script", "style", "textarea", "option", "xmp", "template", "svg", "button"],
  })
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ")
    .trim();
}
