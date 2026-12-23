// Page model and the carriage's rules: margins, the bell, the margin lock, tabs, line spacing.
// Pure logic, no DOM: the app turns the returned events into animation, ink and sound.

export const LAYOUT = {
  COLS: 85, ROWS: 66,   // US Letter at pica pitch
  TOP: 6,               // first line on a fresh sheet (1 inch down)
  BOTTOM: 62,           // last line before the sheet is full
  MARGIN_L: 10, MARGIN_R: 75,
  BELL: 8,              // the bell rings this many characters before the right margin
  TAB: 5,
};

export const ENTRY_TAGS = ['Journal', 'Thought', 'Dossier', 'Letter', 'Draft'];

export function formatFileNo(n) {
  return String(Math.max(1, n | 0)).padStart(4, '0');
}

export function autoTitle(page, fallback = '') {
  if (page && page.title && page.title.trim()) return page.title.trim();
  const txt = page ? pageText(page) : '';
  const first = txt.split('\n').map(l => l.trim()).find(Boolean);
  if (!first) return fallback;
  return first.length > 42 ? first.slice(0, 41).trimEnd() + '…' : first;
}

export function dayKey(ms) {
  const d = new Date(ms || Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function yearKey(ms) {
  return String(new Date(ms || Date.now()).getFullYear());
}

export function formatDayLabel(key, nowMs = Date.now()) {
  const today = dayKey(nowMs);
  const yest = dayKey(nowMs - 86400000);
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const short = dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  if (key === today) return `Today · ${short}`;
  if (key === yest) return `Yesterday · ${short}`;
  const wk = dt.toLocaleDateString('en-GB', { weekday: 'short' });
  return `${wk}, ${short}`;
}

export function groupPagesByYearAndDay(items, nowMs = Date.now()) {
  const years = new Map();
  for (const raw of items) {
    const entry = raw && raw.p ? raw : { p: raw, i: 0 };
    const p = entry.p;
    const ts = p.created || p.updated || nowMs;
    const yk = yearKey(ts);
    const dk = dayKey(ts);
    if (!years.has(yk)) years.set(yk, { year: yk, count: 0, words: 0, stamps: 0, daysMap: new Map() });
    const yb = years.get(yk);
    if (!yb.daysMap.has(dk)) yb.daysMap.set(dk, { day: dk, label: formatDayLabel(dk, nowMs), count: 0, words: 0, items: [] });
    const db = yb.daysMap.get(dk);
    const wc = wordCount(pageText(p));
    db.items.push(entry);
    db.count++;
    db.words += wc;
    yb.count++;
    yb.words += wc;
    if (p.stamp) yb.stamps++;
  }
  return [...years.values()]
    .sort((a, b) => b.year.localeCompare(a.year))
    .map(y => ({
      year: y.year,
      count: y.count,
      words: y.words,
      stamps: y.stamps,
      days: [...y.daysMap.values()].sort((a, b) => b.day.localeCompare(a.day)),
    }));
}

let idCounter = 0;
export function newPage(paper = 'ivory', opts = {}) {
  const now = Date.now();
  return {
    id: now.toString(36) + (idCounter++).toString(36),
    paper,
    template: opts.template || 'blank',
    stamp: opts.stamp || null,
    title: opts.title || '',
    tag: opts.tag || '',
    pinned: !!opts.pinned,
    fileNo: opts.fileNo || null,
    strikes: [],
    ghosts: [],
    created: now,
    updated: now,
    cursor: { col: LAYOUT.MARGIN_L, row: opts.row ?? LAYOUT.TOP },
  };
}

export class Carriage {
  constructor({ col = LAYOUT.MARGIN_L, row = LAYOUT.TOP, marginL = LAYOUT.MARGIN_L, marginR = LAYOUT.MARGIN_R,
    spacing = 1, lineEnds = 'manual' } = {}) {
    Object.assign(this, { col, row, marginL, marginR, spacing, lineEnds });
    this.release = false;       // margin release: lets the next characters pass the right margin
  }

  get bellCol() { return this.marginR - LAYOUT.BELL; }
  get limit() { return this.release ? LAYOUT.COLS - 1 : this.marginR; }

  // move right by n columns; reports whether the bell was passed on the way
  _advance(n) {
    const before = this.col;
    this.col = Math.min(this.col + n, LAYOUT.COLS - 1);
    return before < this.bellCol && this.col >= this.bellCol;
  }

  // a character key. Returns { act: 'strike', col, row, bell } or { act: 'jam' } or, in auto mode,
  // { act: 'return+strike', ret, col, row, bell } when the carriage had to be returned first.
  type({ advance = true } = {}) {
    if (this.col >= this.limit) {
      if (this.lineEnds === 'auto') {
        const ret = this.ret();
        const col = this.col, row = this.row;
        const bell = advance ? this._advance(1) : false;
        return { act: 'return+strike', ret, col, row, bell };
      }
      return { act: 'jam' };
    }
    const col = this.col, row = this.row;
    const bell = advance ? this._advance(1) : false;
    return { act: 'strike', col, row, bell };
  }

  // the space bar; in auto mode a space after the bell returns the carriage instead
  space() {
    if (this.lineEnds === 'auto' && this.col >= this.bellCol) return { act: 'return', ret: this.ret() };
    if (this.col >= this.limit) return { act: 'jam' };
    const bell = this._advance(1);
    return { act: 'space', bell };
  }

  back(n = 1) {
    const min = this.release ? 0 : Math.min(this.marginL, this.col);
    const before = this.col;
    this.col = Math.max(min, this.col - n);
    return { act: before === this.col ? 'stuck' : 'back', from: before, col: this.col };
  }

  ret() {
    const from = this.col;
    this.col = this.marginL;
    this.row += this.spacing;
    this.release = false;
    return { from, to: this.col, lines: this.spacing, row: this.row };
  }

  tab() {
    const stop = this.marginL + Math.floor((this.col - this.marginL) / LAYOUT.TAB + 1) * LAYOUT.TAB;
    const to = Math.min(stop, this.limit);
    const from = this.col;
    const bell = from < this.bellCol && to >= this.bellCol;
    this.col = to;
    return { act: 'move', from, col: to, bell };
  }

  // free moves (draw mode / arrows / clicking the sheet)
  moveTo(col, row) {
    const from = { col: this.col, row: this.row };
    this.col = Math.max(0, Math.min(LAYOUT.COLS - 1, col));
    this.row = Math.max(0, Math.min(LAYOUT.ROWS - 1, row));
    return { act: 'moveTo', from, col: this.col, row: this.row };
  }

  get full() { return this.row > LAYOUT.BOTTOM; }
}

// ---------------------------------------------------------------- text export

// The page as plain text: the last character struck in each cell wins (retyping over a letter
// is how you fix it), ghosts are ignored, the common left margin and the blank top are dropped.
export function pageText(page) {
  // group impressions into lines by their vertical position (quarter-line tolerance)
  const lines = new Map();
  let minCol = Infinity;
  for (const s of page.strikes) {
    if (!s.c || /\s/.test(s.c)) continue;
    const y = Math.round(s.y * 4) / 4, c = Math.round(s.x);
    if (c < 0) continue;
    if (!lines.has(y)) lines.set(y, new Map());
    lines.get(y).set(c, s.c);
    if (c < minCol) minCol = c;
  }
  if (!lines.size) return '';
  const ys = [...lines.keys()].sort((a, b) => a - b);
  // the line spacing in use is the most common gap (when it repeats); bigger gaps are blank lines
  const counts = new Map();
  for (let i = 1; i < ys.length; i++) { const g = ys[i] - ys[i - 1]; counts.set(g, (counts.get(g) || 0) + 1); }
  let base = 1, best = 1;
  for (const [g, n] of counts) if (n > best || (n === best && n > 1 && g < base)) { base = g; best = n; }
  if (!(base > 0)) base = 1;
  const out = [];
  ys.forEach((y, i) => {
    if (i) {
      const blanks = Math.min(3, Math.max(0, Math.round((y - ys[i - 1]) / base) - 1));
      for (let b = 0; b < blanks; b++) out.push('');
    }
    const row = lines.get(y);
    let maxC = minCol;
    for (const c of row.keys()) if (c > maxC) maxC = c;
    let line = '';
    for (let c = minCol; c <= maxC; c++) line += row.get(c) || ' ';
    out.push(line.replace(/\s+$/, ''));
  });
  return out.join('\n');
}

// ---------------------------------------------------------------- Markdown export

// A page is art (keep it character for character in a code block) when it uses half steps,
// stacks impressions in many cells, or is mostly not letters and digits.
export function looksLikeArt(page) {
  const s = page.strikes.filter(x => !x.g && x.c && !/\s/.test(x.c));
  if (!s.length) return false;
  if (s.some(x => x.x % 1 || x.y % 1)) return true;
  const cells = new Map();
  for (const x of s) { const k = Math.round(x.y) * 1000 + Math.round(x.x); cells.set(k, (cells.get(k) || 0) + 1); }
  let stacked = 0;
  for (const n of cells.values()) if (n > 1) stacked++;
  const letters = s.filter(x => /[\p{L}\p{N}]/u.test(x.c)).length / s.length;
  return stacked / cells.size > 0.05 || letters < 0.6;
}

// escape what Markdown would otherwise read as formatting
function escapeMd(line) {
  let t = line.replace(/([\\`*_[\]<>|~])/g, '\\$1');
  t = t.replace(/^(#{1,6}(?=\s)|[-+](?=\s)|>)/, '\\$1');
  t = t.replace(/^(\d+)([.)])(?=\s)/, '$1\\$2');
  return t;
}

const mdDate = ms => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

// One page as a Markdown section. Prose keeps the typed lines (they reflow into paragraphs when
// rendered); indents are dropped so they don't turn into code blocks. Art goes in a fenced block.
export function pageMarkdown(page, number) {
  const text = pageText(page);
  if (!text.trim()) return '';
  const art = looksLikeArt(page);
  const label = page.title && page.title.trim() ? `${page.title.trim()} (Page ${number})` : `Page ${number}`;
  const bits = [mdDate(page.created || Date.now())];
  if (page.fileNo) bits.push(`File No. ${formatFileNo(page.fileNo)}`);
  if (page.tag) bits.push(page.tag);
  if (page.stamp) bits.push(`[${page.stamp.toUpperCase()}]`);
  if (art) bits.push('typewriter art');
  const head = `## ${label}\n\n*${bits.join(' · ')}*\n\n`;
  if (art) {
    const fence = text.includes('```') ? '~~~~' : '```';
    return head + fence + 'text\n' + text + '\n' + fence + '\n';
  }
  const body = text.split('\n').map(l => escapeMd(l.replace(/^\s+/, '').replace(/\s+$/, ''))).join('\n')
    .replace(/\n{3,}/g, '\n\n');
  return head + body + '\n';
}

// Every page (blank ones skipped) as one Markdown document.
export function pagesMarkdown(pages, { title = 'Platen pages', numbers = null, now = Date.now() } = {}) {
  const sections = pages.map((p, i) => pageMarkdown(p, numbers ? numbers[i] : i + 1)).filter(Boolean);
  const count = `${sections.length} page${sections.length === 1 ? '' : 's'}`;
  const intro = `# ${title}\n\nTyped on [Platen](https://winchxyz.github.io/platen/) · ${count} · exported ${mdDate(now)}\n`;
  return [intro, ...sections].join('\n---\n\n');
}

export function wordCount(text) {
  const m = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return m ? m.length : 0;
}

// physical key a typed character comes from (for the key and typebar animation)
const SHIFT_MAP = { '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '¢': '6', '&': '7', '*': '8', '(': '9', ')': '0',
  '_': '-', '+': '=', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/' };
export function keyFor(ch) {
  if (/^[a-z0-9\-=;',./]$/.test(ch)) return { id: ch, shift: false };
  if (/^[A-Z]$/.test(ch)) return { id: ch.toLowerCase(), shift: true };
  if (SHIFT_MAP[ch]) return { id: SHIFT_MAP[ch], shift: true };
  return { id: null, shift: false };
}

// how hard a finger lands on a key: pinkies are lighter, punctuation punches harder
const LIGHT = new Set(['q', 'a', 'z', 'p', ';', '/', '1', '0', '-', '=', "'"]);
export function fingerWeight(id) {
  if (!id) return 1;
  if (LIGHT.has(id)) return 0.88;
  if (id === '.' || id === ',') return 1.06;
  return 1;
}
