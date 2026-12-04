import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Marked } from 'marked';

const target = process.argv[2] ?? 'dist';
mkdirSync(target, { recursive: true });
const documents = [
  { input: '功能与场景指南.md', output: 'index.html', title: '功能与场景' },
  { input: '使用手册.md', output: 'manual.html', title: '操作使用手册', includeSubsections: true },
];
const escape = value => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const bookletStyles = readFileSync(new URL('../styles/handbook.css', import.meta.url), 'utf8');

for (const document of documents) {
  const headings = [];
  const marked = new Marked({
    renderer: {
      heading({ depth, tokens, text }) {
        if (depth === 1) return '';
        const id = `section-${headings.length + 1}`;
        const label = this.parser.parseInline(tokens);
        headings.push({ depth, text, id });
        return `<h${depth} id="${id}">${label} <a class="anchor" href="#${id}" aria-label="链接到这一节">#</a></h${depth}>\n`;
      },
      html({ text }) { return escape(text); },
    },
  });
  const source = readFileSync(document.input, 'utf8')
    .replaceAll('](功能与场景指南.md)', '](index.html)')
    .replaceAll('](使用手册.md)', '](manual.html)')
    .replace(/!\[([^\]]*)\]\(docs\/images\/(setup-check|delivery-check)\.png\)/g, (_match, alt, name) => {
      const image = readFileSync(new URL(`../docs/images/${name}.png`, import.meta.url));
      return `![${alt}](data:image/png;base64,${image.toString('base64')})`;
    });
  const firstHeading = marked.lexer(source).find(token => token.type === 'heading' && token.depth === 1);
  const article = marked.parse(source);
  const navigation = documents.map(item => `<a href="${item.output}"${item === document ? ' aria-current="page"' : ''}>${item.title}</a>`).join('');
  const chapters = [];
  for (const heading of headings) {
    if (heading.depth === 2) {
      chapters.push({ ...heading, children: [] });
    } else if (document.includeSubsections && heading.depth === 3 && chapters.length > 0) {
      chapters.at(-1).children.push(heading);
    }
  }
  const headingLink = heading => `<a href="#${heading.id}">${escape(heading.text)}</a>`;
  const toc = chapters.map(chapter => {
    const subsections = chapter.children.map(heading => `<li>${headingLink(heading)}</li>`).join('');
    return `<li>${headingLink(chapter)}${subsections ? `<ul>${subsections}</ul>` : ''}</li>`;
  }).join('');
  const tocAttributes = document.includeSubsections ? ' class="manual-toc"' : '';
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(firstHeading.text)}</title>
<style>${bookletStyles}</style>
</head>
<body>
<a class="skip" href="#content">跳到正文</a>
<header class="mast">
  <a class="brand" href="index.html">Factory 学习中心</a>
  <nav aria-label="文档">${navigation}<a href="https://ganggangtian.github.io/mastra-factory-bookstore-demo/">书店演示</a></nav>
</header>
<div class="spread">
  <aside>
    <details open><summary>本页目录</summary><nav aria-label="本页目录"><ol${tocAttributes}>${toc}</ol></nav></details>
  </aside>
  <main id="content">
    <h1>${escape(firstHeading.text)}</h1>
    <article>${article}</article>
    <a class="return" href="#content">回到顶部</a>
  </main>
</div>
</body>
</html>\n`;
  writeFileSync(join(target, document.output), html, 'utf8');
}
console.log(`Wrote ${documents.length} HTML pages to ${target}`);
