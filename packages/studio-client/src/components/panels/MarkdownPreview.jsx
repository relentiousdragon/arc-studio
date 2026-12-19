import React from 'react';

const INLINE_MARKDOWN = /(`[^`]+`|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*]+\*|_[^_]+_|https?:\/\/[^\s]+)/g;
//
function safeMarkdownUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function renderInlineMarkdown(value, keyPrefix) {
  const text = String(value ?? '');
  const output = [];
  let cursor = 0;
  for (const match of text.matchAll(INLINE_MARKDOWN)) {
    const token = match[0];
    const start = match.index ?? cursor;
    if (start > cursor) output.push(text.slice(cursor, start));
    const key = `${keyPrefix}-${start}`;
    if (token.startsWith('`')) output.push(<code key={key}>{token.slice(1, -1)}</code>);
    else if (token.startsWith('**') || token.startsWith('__')) output.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    else if (token.startsWith('~~')) output.push(<del key={key}>{token.slice(2, -2)}</del>);
    else if (token.startsWith('[')) {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      const href = link && safeMarkdownUrl(link[2]);
      output.push(href ? <a key={key} href={href} target="_blank" rel="noreferrer">{link[1]}</a> : token);
    } else if (token.startsWith('*') || token.startsWith('_')) output.push(<em key={key}>{token.slice(1, -1)}</em>);
    else {
      const href = safeMarkdownUrl(token.replace(/[.,;:!?]+$/, ''));
      output.push(href ? <a key={key} href={href} target="_blank" rel="noreferrer">{token}</a> : token);
    }
    cursor = start + token.length;
  }
  if (cursor < text.length) output.push(text.slice(cursor));
  return output.length ? output : ' ';
}

function isBlockStart(line) {
  return /^\s*(?:#{1,6}\s|>\s?|[-*+]\s|\d+\.\s|```|(?:-{3,}|_{3,}|\*{3,}|={3,})\s*$)/.test(line);
}

export function MarkdownPreview({ value = '', className = '', label }) {
  const lines = String(value ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index += 1; continue; }

    const fence = /^\s*```([^`]*)$/.exec(line);
    if (fence) {
      const code = [];
      index += 1;
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) code.push(lines[index++]);
      if (index < lines.length) index += 1;
      blocks.push(<pre key={`code-${index}`}><code>{code.join('\n')}</code></pre>);
      continue;
    }

    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line.trim());
    if (heading) {
      const Tag = `h${heading[1].length}`;
      blocks.push(<Tag key={`heading-${index}`}>{renderInlineMarkdown(heading[2], `heading-${index}`)}</Tag>);
      index += 1;
      continue;
    }

    if (/^\s*(?:-{3,}|_{3,}|\*{3,}|={3,})\s*$/.test(line)) {
      blocks.push(<hr key={`rule-${index}`} />);
      index += 1;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quote = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) quote.push(lines[index++].replace(/^\s*>\s?/, ''));
      blocks.push(<blockquote key={`quote-${index}`}>{quote.map((entry, quoteIndex) => <p key={quoteIndex}>{renderInlineMarkdown(entry, `quote-${index}-${quoteIndex}`)}</p>)}</blockquote>);
      continue;
    }

    const unordered = /^\s*[-*+]\s+(.+)$/.exec(line);
    const ordered = /^\s*\d+\.\s+(.+)$/.exec(line);
    if (unordered || ordered) {
      const List = unordered ? 'ul' : 'ol';
      const items = [];
      while (index < lines.length) {
        const item = /^(?:\s*[-*+]\s+|\s*\d+\.\s+)(.+)$/.exec(lines[index]);
        if (!item) break;
        items.push(item[1]);
        index += 1;
      }
      blocks.push(<List key={`list-${index}`}>{items.map((item, itemIndex) => <li key={itemIndex}>{renderInlineMarkdown(item, `list-${index}-${itemIndex}`)}</li>)}</List>);
      continue;
    }

    const paragraph = [line.trim()];
    index += 1;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index])) paragraph.push(lines[index++].trim());
    blocks.push(<p key={`paragraph-${index}`}>{paragraph.map((part, partIndex) => <React.Fragment key={partIndex}>{partIndex > 0 && ' '}{renderInlineMarkdown(part, `paragraph-${index}-${partIndex}`)}</React.Fragment>)}</p>);
  }

  return <article className={`markdown-preview ${className}`.trim()} aria-label={label}>{blocks}</article>;
}
