import React from 'react';

const MARKDOWN_TOKENS = /(`[^`]*`|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\|\|[^|]+\|\||\*[^*]+\*|_[^_]+_|https?:\/\/[^\s]+)/g;
//
export function highlightMarkdownSourceLine(line) {
  const trimmed = line.trimStart();
  let lineClass = '';
  if (/^#{1,6}\s/.test(trimmed)) lineClass = 'syntax-heading';
  else if (/^>\s?/.test(trimmed)) lineClass = 'syntax-quote';
  else if (/^(?:[-*+]\s|\d+\.\s)/.test(trimmed)) lineClass = 'syntax-list';
  else if (/^-#\s/.test(trimmed)) lineClass = 'syntax-subtext';
  const tokens = [];
  let cursor = 0;
  for (const match of line.matchAll(MARKDOWN_TOKENS)) {
    const token = match[0];
    const start = match.index ?? cursor;
    if (start > cursor) tokens.push(line.slice(cursor, start));
    const type = token.startsWith('`') ? 'inline-code'
      : token.startsWith('**') || token.startsWith('__') ? 'strong'
        : token.startsWith('~~') ? 'strikethrough'
          : token.startsWith('||') ? 'spoiler'
            : token.startsWith('http') ? 'link' : 'emphasis';
    tokens.push(<span key={`${start}-${token}`} className={`syntax-${type}`}>{token}</span>);
    cursor = start + token.length;
  }
  if (cursor < line.length) tokens.push(line.slice(cursor));
  return <span className={lineClass}>{tokens.length ? tokens : line || ' '}</span>;
}

export function MarkdownSourceView({ value = '', label = 'Markdown source' }) {
  const lines = String(value ?? '').split('\n');
  return <div className="settings-markdown-notice-viewer" role="region" aria-label={label} tabIndex={0}>
    <div className="settings-markdown-notice-gutter" aria-hidden="true">{lines.map((_, index) => <span key={index}>{index + 1}</span>)}</div>
    <pre className="settings-markdown-notice-source">{lines.map((line, index) => <span className="discord-text-studio-line" key={index}>{highlightMarkdownSourceLine(line)}</span>)}</pre>
  </div>;
}
