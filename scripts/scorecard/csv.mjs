// Minimal RFC 4180 CSV parser: quoted fields, embedded commas/quotes/newlines, CRLF, UTF-8 BOM.
export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (quoted) throw new Error('CSV: unterminated quoted field');
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

// -> { header: string[], rows: string[][] } (header trimmed; ragged rows rejected)
export function parseTable(text) {
  const all = parseCsv(text);
  if (!all.length) throw new Error('CSV: empty file');
  const header = all[0].map((h) => h.trim());
  const rows = all.slice(1);
  rows.forEach((r, i) => {
    if (r.length !== header.length) throw new Error(`CSV: row ${i + 2} has ${r.length} fields, header has ${header.length}`);
  });
  return { header, rows };
}
