/**
 * Converts consecutive tab-separated (TSV) lines (e.g. pasted from Excel/Word/Docs)
 * into clean Markdown pipe tables, while preserving existing Markdown tables and normal text.
 */
export function normalizeTablesToMarkdown(input: string): string {
  if (!input) return input;

  const lines = input.replace(/\r\n/g, '\n').split('\n');
  const output: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Detect consecutive tab-separated rows (>= 2 columns)
    if (line.includes('\t')) {
      const tsvRows: string[][] = [];
      let j = i;

      while (j < lines.length && lines[j].includes('\t')) {
        const cells = lines[j].split('\t').map((c) => c.trim());
        if (cells.length >= 2) {
          tsvRows.push(cells);
          j += 1;
        } else {
          break;
        }
      }

      if (tsvRows.length >= 2) {
        const colCount = Math.max(...tsvRows.map((r) => r.length));
        const padRow = (row: string[]) => {
          const padded = [...row];
          while (padded.length < colCount) padded.push('');
          return `| ${padded.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`;
        };

        output.push(padRow(tsvRows[0]));
        output.push(`| ${Array(colCount).fill('---').join(' | ')} |`);
        for (let r = 1; r < tsvRows.length; r++) {
          output.push(padRow(tsvRows[r]));
        }
        i = j;
        continue;
      }
    }

    output.push(line);
    i += 1;
  }

  return output.join('\n');
}

/**
 * Extracts HTML <table> elements from clipboard HTML and converts them to Markdown tables.
 * Returns null if no <table> is found in the HTML string.
 */
export function convertClipboardHtmlTablesToMarkdown(html: string): string | null {
  if (!html || !/<table[\s>]/i.test(html) || typeof DOMParser === 'undefined') {
    return null;
  }

  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const tables = Array.from(doc.querySelectorAll('table'));
    if (tables.length === 0) return null;

    for (const table of tables) {
      const rows = Array.from(table.querySelectorAll('tr')).map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((cell) =>
          (cell.textContent || '')
            .replace(/\s+/g, ' ')
            .trim()
            .replace(/\|/g, '\\|')
        )
      ).filter((r) => r.length > 0);

      if (rows.length === 0) continue;

      const colCount = Math.max(...rows.map((r) => r.length));
      const mdLines: string[] = [];
      const formatRow = (r: string[]) => {
        const padded = [...r];
        while (padded.length < colCount) padded.push('');
        return `| ${padded.join(' | ')} |`;
      };

      mdLines.push(formatRow(rows[0]));
      mdLines.push(`| ${Array(colCount).fill('---').join(' | ')} |`);
      for (let r = 1; r < rows.length; r++) {
        mdLines.push(formatRow(rows[r]));
      }

      const pre = doc.createTextNode(`\n${mdLines.join('\n')}\n`);
      table.replaceWith(pre);
    }

    return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  } catch {
    return null;
  }
}
