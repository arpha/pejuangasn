import React from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
}

function renderInlineMathAndBreaks(text: string, keyPrefix: string): React.ReactNode {
  const parts = text.split(/(\$\$[\s\S]+?\$\$|\$[\s\S]+?\$)/g);

  return parts.map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.startsWith('$$') && part.endsWith('$$')) {
      const rawMath = part.slice(2, -2);
      try {
        const html = katex.renderToString(rawMath, {
          displayMode: true,
          throwOnError: false,
        });
        return (
          <span
            key={key}
            className="block my-2 overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      } catch (e) {
        console.error('KaTeX error:', e);
        return <code key={key}>{part}</code>;
      }
    }

    if (part.startsWith('$') && part.endsWith('$')) {
      const rawMath = part.slice(1, -1);
      try {
        const html = katex.renderToString(rawMath, {
          displayMode: false,
          throwOnError: false,
        });
        return (
          <span
            key={key}
            className="inline-block"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      } catch (e) {
        console.error('KaTeX error:', e);
        return <code key={key}>{part}</code>;
      }
    }

    const textLines = part.split('\n');
    return (
      <React.Fragment key={key}>
        {textLines.map((line, lineIdx) => (
          <React.Fragment key={lineIdx}>
            {lineIdx > 0 && <br />}
            {line}
          </React.Fragment>
        ))}
      </React.Fragment>
    );
  });
}

function isMarkdownTableLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('|') && trimmed.includes('|', 1);
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

function parseTableRow(line: string): string[] {
  const parts = line.trim().split('|').map((c) => c.trim());
  if (parts[0] === '') parts.shift();
  if (parts[parts.length - 1] === '') parts.pop();
  return parts;
}

export default function MathText({ text, className = '' }: MathTextProps) {
  if (!text) return null;

  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const hasPotentialTable = lines.some((l) => isMarkdownTableLine(l));

  if (!hasPotentialTable) {
    return <span className={className}>{renderInlineMathAndBreaks(text, 'inline')}</span>;
  }

  const blocks: Array<
    | { type: 'text'; content: string }
    | { type: 'table'; headers: string[]; rows: string[][] }
  > = [];

  let textBuffer: string[] = [];
  let i = 0;

  const flushText = () => {
    if (textBuffer.length > 0) {
      blocks.push({ type: 'text', content: textBuffer.join('\n') });
      textBuffer = [];
    }
  };

  while (i < lines.length) {
    if (isMarkdownTableLine(lines[i])) {
      const tableLines: string[] = [];
      let j = i;
      while (j < lines.length && isMarkdownTableLine(lines[j])) {
        tableLines.push(lines[j]);
        j += 1;
      }

      const parsedRows = tableLines.map(parseTableRow);
      const hasSeparator = parsedRows.length >= 2 && isSeparatorRow(parsedRows[1]);

      if (tableLines.length >= 2 && (hasSeparator || parsedRows[0].length >= 2)) {
        flushText();
        const dataRows = parsedRows.filter((r) => !isSeparatorRow(r));
        if (dataRows.length > 0) {
          blocks.push({
            type: 'table',
            headers: dataRows[0],
            rows: dataRows.slice(1),
          });
        }
        i = j;
        continue;
      }
    }

    textBuffer.push(lines[i]);
    i += 1;
  }
  flushText();

  return (
    <span className={className}>
      {blocks.map((block, idx) => {
        if (block.type === 'text') {
          return (
            <React.Fragment key={`blk-${idx}`}>
              {idx > 0 && <br />}
              {renderInlineMathAndBreaks(block.content, `txt-${idx}`)}
            </React.Fragment>
          );
        }

        return (
          <span key={`tbl-${idx}`} className="block my-3 overflow-x-auto border border-border rounded-xl bg-card">
            <table className="min-w-full divide-y divide-border text-xs sm:text-sm text-left">
              <thead className="bg-muted/50">
                <tr>
                  {block.headers.map((header, hIdx) => (
                    <th
                      key={hIdx}
                      className="px-3.5 py-2.5 font-bold text-foreground border-r border-border last:border-r-0"
                    >
                      {renderInlineMathAndBreaks(header, `th-${idx}-${hIdx}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-card">
                {block.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-muted/20 transition-colors">
                    {block.headers.map((_, cIdx) => (
                      <td
                        key={cIdx}
                        className="px-3.5 py-2 text-foreground/90 border-r border-border last:border-r-0"
                      >
                        {renderInlineMathAndBreaks(row[cIdx] ?? '', `td-${idx}-${rIdx}-${cIdx}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </span>
        );
      })}
    </span>
  );
}
