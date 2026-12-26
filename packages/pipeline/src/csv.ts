import { createReadStream } from 'node:fs';
import { parse } from 'csv-parse';

export type Row = Record<string, string>;

export async function* readCsv(path: string, opts: { delimiter?: string } = {}): AsyncGenerator<Row> {
  const parser = createReadStream(path).pipe(
    parse({
      columns: (h: string[]) => h.map((x) => x.trim()),
      bom: true,
      relax_column_count: true,
      relax_quotes: true,
      skip_empty_lines: true,
      delimiter: opts.delimiter ?? ',',
    }),
  );
  for await (const r of parser) yield r as Row;
}

export function pick(row: Row, names: string | string[] | undefined): string {
  if (!names) return '';
  const list = Array.isArray(names) ? names : [names];
  const lower = new Map(Object.keys(row).map((k) => [k.toLowerCase(), k]));
  for (const n of list) {
    const k = lower.get(n.toLowerCase());
    if (k !== undefined && row[k]?.trim()) return row[k].trim();
  }
  return '';
}
