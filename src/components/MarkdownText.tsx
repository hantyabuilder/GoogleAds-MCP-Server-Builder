import React from 'react';
import { SyntaxCodeView } from './SyntaxCodeView.tsx';

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-slate-100">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="font-mono text-[12px] px-1.5 py-0.5 rounded bg-slate-800/90 text-emerald-300 border border-slate-700/60"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function mapCodeLang(lang: string): 'python' | 'typescript' | 'json' | 'yaml' | 'markdown' | 'env' | 'gaql' | 'text' {
  const normalized = lang.toLowerCase();
  if (normalized === 'py' || normalized === 'python') return 'python';
  if (normalized === 'ts' || normalized === 'typescript' || normalized === 'js') return 'typescript';
  if (normalized === 'json') return 'json';
  if (normalized === 'yml' || normalized === 'yaml') return 'yaml';
  if (normalized === 'sql' || normalized === 'gaql') return 'gaql';
  if (normalized === 'env') return 'env';
  if (normalized === 'md' || normalized === 'markdown') return 'markdown';
  return 'text';
}

interface MarkdownTextProps {
  content: string;
}

export const MarkdownText: React.FC<MarkdownTextProps> = ({ content }) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <div
          key={`code-${i}`}
          className="my-2.5 rounded-lg border border-slate-800 bg-[#0b0f17] overflow-hidden"
        >
          {lang && (
            <div className="px-3 py-1.5 text-[11px] font-mono text-slate-400 border-b border-slate-800 bg-slate-900/60">
              {lang}
            </div>
          )}
          <div className="py-2">
            <SyntaxCodeView
              code={codeLines.join('\n')}
              language={mapCodeLang(lang)}
              showLineNumbers={false}
            />
          </div>
        </div>
      );
      continue;
    }

    // Markdown table
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|/.test(lines[i + 1])) {
      const headerCells = line
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((c) => c.trim());
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        bodyRows.push(
          lines[i]
            .trim()
            .replace(/^\||\|$/g, '')
            .split('|')
            .map((c) => c.trim())
        );
        i++;
      }
      blocks.push(
        <div key={`table-${i}`} className="my-3 overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left text-[12.5px]">
            <thead className="bg-slate-900/90 text-slate-300 border-b border-slate-800">
              <tr>
                {headerCells.map((cell, ci) => (
                  <th key={ci} className="px-3 py-2 font-semibold whitespace-nowrap">
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 bg-[#0d131f]">
              {bodyRows.map((row, ri) => (
                <tr key={ri} className="hover:bg-slate-800/30">
                  {row.map((cell, ci) => {
                    const isNumeric = /^[\d.,Rp$\s%-]+$/.test(cell) && /\d/.test(cell);
                    return (
                      <td
                        key={ci}
                        className={`px-3 py-2 text-slate-300 ${isNumeric ? 'font-mono tabular-nums text-right' : ''}`}
                      >
                        {renderInline(cell)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.*)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls =
        level === 1
          ? 'text-[16px] font-semibold text-slate-100 mt-3 mb-1.5'
          : level === 2
            ? 'text-[14.5px] font-semibold text-slate-100 mt-3 mb-1'
            : 'text-[13.5px] font-semibold text-slate-200 mt-2.5 mb-1';
      blocks.push(
        <div key={`h-${i}`} className={cls}>
          {renderInline(text)}
        </div>
      );
      i++;
      continue;
    }

    // Bullet list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-1.5 space-y-1 pl-4 list-disc text-slate-300 text-[13.5px] leading-relaxed">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-1.5 space-y-1 pl-4 list-decimal text-slate-300 text-[13.5px] leading-relaxed">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      blocks.push(
        <div
          key={`bq-${i}`}
          className="my-2 px-3 py-2 rounded-md border border-amber-500/25 bg-amber-500/5 text-amber-200/90 text-[12.5px] leading-relaxed"
        >
          {renderInline(line.trim().replace(/^>\s?/, ''))}
        </div>
      );
      i++;
      continue;
    }

    if (line.trim() === '') {
      i++;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="my-1.5 text-[13.5px] leading-[1.65] text-slate-200">
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return <div className="space-y-0.5">{blocks}</div>;
};
