import React, { useMemo } from 'react';

type HighlightLanguage =
  | 'python'
  | 'typescript'
  | 'json'
  | 'yaml'
  | 'markdown'
  | 'env'
  | 'gaql'
  | 'text';

interface Token {
  text: string;
  className: string;
}

const PY_KEYWORDS = new Set([
  'from', 'import', 'as', 'def', 'return', 'if', 'elif', 'else', 'for', 'in',
  'not', 'and', 'or', 'try', 'except', 'raise', 'class', 'with', 'True', 'False',
  'None', 'async', 'await', 'is', 'lambda', 'pass', 'continue', 'break',
]);

const TS_KEYWORDS = new Set([
  'import', 'export', 'from', 'const', 'let', 'var', 'function', 'async', 'await',
  'return', 'if', 'else', 'for', 'of', 'in', 'try', 'catch', 'throw', 'new',
  'type', 'interface', 'true', 'false', 'null', 'undefined', 'typeof', 'void',
  'Promise', 'boolean', 'string', 'number', 'unknown', 'never', 'as',
]);

const GAQL_KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'ORDER', 'BY', 'ASC', 'DESC', 'LIMIT',
  'DURING', 'BETWEEN', 'IN', 'NOT', 'LIKE', 'IS', 'NULL', 'LAST_7_DAYS',
  'LAST_14_DAYS', 'LAST_30_DAYS', 'TODAY', 'YESTERDAY', 'THIS_MONTH',
]);

function tokenizeLine(line: string, lang: HighlightLanguage): Token[] {
  if (!line) return [{ text: ' ', className: '' }];

  if (lang === 'markdown') {
    if (/^#{1,6}\s/.test(line)) {
      return [{ text: line, className: 'text-[#7ab3ff] font-semibold' }];
    }
    if (/^```/.test(line.trim())) {
      return [{ text: line, className: 'text-emerald-400' }];
    }
    if (/^\s*[-*]\s/.test(line) || /^\s*\d+\.\s/.test(line)) {
      return [{ text: line, className: 'text-slate-200' }];
    }
    if (/^>/.test(line.trim())) {
      return [{ text: line, className: 'text-amber-300/90' }];
    }
    return [{ text: line, className: 'text-slate-300' }];
  }

  if (lang === 'env' || lang === 'yaml') {
    const trimmed = line.trim();
    if (trimmed.startsWith('#')) {
      return [{ text: line, className: 'text-slate-500 italic' }];
    }
    const sep = lang === 'env' ? '=' : ':';
    const idx = line.indexOf(sep);
    if (idx > 0) {
      const key = line.slice(0, idx);
      const rest = line.slice(idx + 1);
      return [
        { text: key, className: 'text-[#7ab3ff]' },
        { text: sep, className: 'text-slate-500' },
        { text: rest, className: rest.trim() === 'True' || rest.trim() === 'true' ? 'text-emerald-400' : 'text-emerald-300/90' },
      ];
    }
    return [{ text: line, className: 'text-slate-300' }];
  }

  if (lang === 'python' || lang === 'typescript' || lang === 'json' || lang === 'gaql') {
    const tokens: Token[] = [];
    const trimmed = line.trimStart();

    if (lang === 'python' && trimmed.startsWith('#')) {
      return [{ text: line, className: 'text-slate-500 italic' }];
    }
    if (lang === 'typescript' && trimmed.startsWith('//')) {
      return [{ text: line, className: 'text-slate-500 italic' }];
    }
    if (lang === 'typescript' && (trimmed.startsWith('/*') || trimmed.startsWith('*'))) {
      return [{ text: line, className: 'text-slate-500 italic' }];
    }

    const pattern =
      lang === 'json'
        ? /("(?:\\.|[^"\\])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?|[{}[\],:])/g
        : lang === 'gaql'
          ? /('(?:\\.|[^'\\])*'|\b[A-Za-z_][A-Za-z0-9_.]*\b|\d+(?:\.\d+)?|>=|<=|!=|=|>|<|,|\(|\))/g
          : /(#.*$|\/\/.*$|"""|'''|f?"(?:\\.|[^"\\])*"|f?'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|@[A-Za-z_][A-Za-z0-9_.]*|\b[A-Za-z_][A-Za-z0-9_]*\b|\b\d+(?:[._]\d+)*\b)/g;

    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(line)) !== null) {
      if (match.index > lastIndex) {
        tokens.push({ text: line.slice(lastIndex, match.index), className: 'text-slate-300' });
      }
      const word = match[0];

      if (lang === 'json') {
        if (word.startsWith('"') && word.endsWith(':')) {
          const colonIdx = word.lastIndexOf(':');
          tokens.push({ text: word.slice(0, colonIdx), className: 'text-[#7ab3ff]' });
          tokens.push({ text: word.slice(colonIdx), className: 'text-slate-500' });
        } else if (word.startsWith('"')) {
          tokens.push({ text: word, className: 'text-emerald-300' });
        } else if (word === 'true' || word === 'false' || word === 'null') {
          tokens.push({ text: word, className: 'text-amber-300' });
        } else if (/^-?\d/.test(word)) {
          tokens.push({ text: word, className: 'text-sky-300' });
        } else {
          tokens.push({ text: word, className: 'text-slate-500' });
        }
      } else if (lang === 'gaql') {
        if (word.startsWith("'")) {
          tokens.push({ text: word, className: 'text-emerald-300' });
        } else if (GAQL_KEYWORDS.has(word.toUpperCase())) {
          tokens.push({ text: word, className: 'text-[#7ab3ff] font-medium' });
        } else if (/^\d/.test(word)) {
          tokens.push({ text: word, className: 'text-amber-300' });
        } else if (word.includes('.')) {
          tokens.push({ text: word, className: 'text-emerald-200/90' });
        } else {
          tokens.push({ text: word, className: 'text-slate-300' });
        }
      } else {
        const keywords = lang === 'python' ? PY_KEYWORDS : TS_KEYWORDS;
        if (
          (lang === 'python' && word.startsWith('#')) ||
          (lang === 'typescript' && word.startsWith('//'))
        ) {
          tokens.push({ text: word, className: 'text-slate-500 italic' });
        } else if (word.startsWith('@')) {
          tokens.push({ text: word, className: 'text-amber-300' });
        } else if (
          word.startsWith('"') ||
          word.startsWith("'") ||
          word.startsWith('`') ||
          word.startsWith('f"') ||
          word.startsWith("f'")
        ) {
          tokens.push({ text: word, className: 'text-emerald-300' });
        } else if (keywords.has(word)) {
          tokens.push({ text: word, className: 'text-[#7ab3ff] font-medium' });
        } else if (/^\d/.test(word)) {
          tokens.push({ text: word, className: 'text-amber-300' });
        } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word)) {
          tokens.push({ text: word, className: 'text-sky-200' });
        } else {
          tokens.push({ text: word, className: 'text-slate-200' });
        }
      }
      lastIndex = match.index + word.length;
    }

    if (lastIndex < line.length) {
      tokens.push({ text: line.slice(lastIndex), className: 'text-slate-300' });
    }
    return tokens;
  }

  return [{ text: line, className: 'text-slate-300' }];
}

interface SyntaxCodeViewProps {
  code: string;
  language: HighlightLanguage;
  showLineNumbers?: boolean;
  className?: string;
}

export const SyntaxCodeView: React.FC<SyntaxCodeViewProps> = ({
  code,
  language,
  showLineNumbers = true,
  className = '',
}) => {
  const lines = useMemo(() => code.replace(/\r\n/g, '\n').split('\n'), [code]);

  return (
    <pre
      className={`font-mono text-[12.5px] leading-[1.6] overflow-x-auto select-text ${className}`}
    >
      <code className="block min-w-max">
        {lines.map((line, i) => {
          const tokens = tokenizeLine(line, language);
          return (
            <div key={i} className="flex hover:bg-slate-800/35 px-3">
              {showLineNumbers && (
                <span
                  className="w-9 pr-3 text-right text-slate-600 select-none shrink-0 tabular-nums"
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
              )}
              <span className="whitespace-pre">
                {tokens.map((t, ti) => (
                  <span key={ti} className={t.className}>
                    {t.text}
                  </span>
                ))}
              </span>
            </div>
          );
        })}
      </code>
    </pre>
  );
};
