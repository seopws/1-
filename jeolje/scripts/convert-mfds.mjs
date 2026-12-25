#!/usr/bin/env node
// 식약처 식품영양성분 표준데이터(음식·가공식품 CSV)를 앱에서 검색할 수 있는 가벼운 JSON으로 바꾼다.
// 사용: node scripts/convert-mfds.mjs <음식.csv> [가공식품.csv ...] [--out public/data] [--chunk 20000] [--limit 0] [--include 정규식] [--exclude 정규식]
// 결과: foods.json(목차) + foods-0.json, foods-1.json … 각 줄은 [id, name, servingG, kcal, carbG, proteinG, fatG]
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const FIELDS = ['id', 'name', 'servingG', 'kcal', 'carbG', 'proteinG', 'fatG'];
const ALIASES = {
  id: ['식품코드', '식품 코드', '품목제조보고번호', 'foodcd'],
  name: ['식품명', '식품이름', '음식명', '제품명', 'foodnm'],
  base: ['영양성분함량기준량', '영양성분제공단위량', '기준량', 'nutconsrtrqua'],
  portion: ['1회섭취참고량', '1회제공량', '1회섭취량', 'servsize'],
  weight: ['식품중량', '총내용량', '내용량', 'foodsize'],
  kcal: ['에너지(kcal)', '에너지', '열량(kcal)', '열량', '칼로리', 'enerc'],
  carbG: ['탄수화물(g)', '탄수화물', 'chocdf'],
  proteinG: ['단백질(g)', '단백질', 'prot'],
  fatG: ['지방(g)', '지방', 'fatce'],
};
const norm = (s) => s.replace(/^\uFEFF/, '').replace(/\s+/g, '').toLowerCase();

/** UTF-8(BOM 포함)과 EUC-KR(CP949)을 자동으로 구분한다. */
export function decode(buf) {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return { text: new TextDecoder('utf-8').decode(buf.subarray(3)), encoding: 'UTF-8-SIG' };
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(buf), encoding: 'UTF-8' };
  } catch {
    return { text: new TextDecoder('euc-kr').decode(buf), encoding: 'EUC-KR' };
  }
}

/** 따옴표 안의 쉼표와 줄바꿈을 지원하는 CSV 읽기 */
export function* parseCsv(text) {
  let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') yield row;
      row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); yield row; }
}

export function mapHeader(header) {
  const h = header.map(norm);
  const at = {};
  for (const [key, names] of Object.entries(ALIASES)) {
    const i = names.map((n) => h.indexOf(norm(n))).find((x) => x >= 0);
    if (i != null) at[key] = i;
  }
  const missing = ['name', 'kcal'].filter((k) => at[k] == null);
  if (missing.length) throw new Error(`필요한 열을 찾지 못함: ${missing.map((k) => ALIASES[k][0]).join(', ')}\n읽은 헤더: ${header.slice(0, 20).join(' | ')}`);
  return at;
}

const num = (s) => { const v = parseFloat(String(s ?? '').replace(/,/g, '')); return Number.isFinite(v) ? v : undefined; };
const round = (v) => (v == null ? null : Math.round(v * 10) / 10);

/** 100g 기준값을 1인분 기준으로 바꾼다. 비어 있는 성분은 0이 아니라 null로 둔다. */
export function toRow(cells, at, fallbackId) {
  const get = (k) => (at[k] == null ? undefined : cells[at[k]]);
  const name = String(get('name') ?? '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const kcal = num(get('kcal'));
  if (!name || kcal == null) return null;
  const base = num(get('base')) || 100;
  const weight = num(get('weight'));
  const serving = num(get('portion')) || (weight && weight <= 1000 ? weight : undefined) || base;
  const k = serving / base;
  const scaled = (key) => { const v = num(get(key)); return v == null ? null : round(v * k); };
  return [String(get('id') || fallbackId).trim(), name, round(serving), Math.round(kcal * k), scaled('carbG'), scaled('proteinG'), scaled('fatG')];
}

export function convert(buffers, { limit = 0, include, exclude } = {}) {
  const rows = []; const seen = new Set(); const report = [];
  for (const { file, buf } of buffers) {
    const { text, encoding } = decode(buf);
    let at; let n = 0; let skipped = 0;
    for (const cells of parseCsv(text)) {
      if (!at) { at = mapHeader(cells); continue; }
      const r = toRow(cells, at, `${path.basename(file)}-${n + skipped}`);
      const key = r && `${r[1]}|${r[2]}|${r[3]}`;
      if (!r || seen.has(key) || (include && !include.test(r[1])) || (exclude && exclude.test(r[1]))) { skipped++; continue; }
      seen.add(key); rows.push(r); n++;
    }
    report.push({ file, encoding, kept: n, skipped });
  }
  rows.sort((a, b) => a[1].length - b[1].length || a[1].localeCompare(b[1], 'ko'));
  return { rows: limit ? rows.slice(0, limit) : rows, report };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = { out: 'public/data', chunk: 20000, limit: 0 };
  const files = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
    else files.push(args[i]);
  }
  if (!files.length) {
    console.error('사용: node scripts/convert-mfds.mjs <음식.csv> [가공식품.csv] [--out public/data] [--chunk 20000] [--limit N] [--include 정규식] [--exclude 정규식]');
    process.exit(1);
  }
  const buffers = await Promise.all(files.map(async (file) => ({ file, buf: await readFile(file) })));
  const { rows, report } = convert(buffers, { limit: Number(opt.limit), include: opt.include && new RegExp(opt.include), exclude: opt.exclude && new RegExp(opt.exclude) });
  await mkdir(opt.out, { recursive: true });
  for (const f of await readdir(opt.out)) if (/^foods(-\d+)?\.json$/.test(f)) await rm(path.join(opt.out, f));
  const chunks = [];
  const size = Number(opt.chunk);
  for (let i = 0; i * size < rows.length; i++) {
    const name = `foods-${i}.json`;
    await writeFile(path.join(opt.out, name), JSON.stringify(rows.slice(i * size, (i + 1) * size)));
    chunks.push(name);
  }
  await writeFile(path.join(opt.out, 'foods.json'), JSON.stringify({ version: 1, source: '식품의약품안전처 식품영양성분 표준데이터', fields: FIELDS, count: rows.length, chunks }));
  for (const r of report) console.log(`${r.file}: ${r.encoding}, ${r.kept}개 사용, ${r.skipped}개 제외`);
  let bytes = 0;
  for (const c of chunks) bytes += (await stat(path.join(opt.out, c))).size;
  console.log(`모두 ${rows.length}개, 파일 ${chunks.length}개, ${(bytes / 1e6).toFixed(1)}MB → ${opt.out}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
