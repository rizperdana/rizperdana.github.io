// BloodyDocs UI. An iLovePDF-style tool hub over the Blood wasm engine.
// Each tool is a preset: accepted file types, visible option groups, and a run function.

import { Engine } from './engine.js';

const $ = (id) => document.getElementById(id);

// ---------- tool registry ----------

const GLYPHS = {
  merge: '<rect x="3" y="5" width="10" height="14" rx="1.5"/><path d="M8 2h6l4 4v11"/>',
  split: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><path d="M8 8l12 8M8 16 20 8"/>',
  compress: '<path d="M12 3v6m0 0-2.5-2.5M12 9l2.5-2.5M12 21v-6m0 0-2.5 2.5M12 15l2.5 2.5M4 12h16"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-2.5-5.8M20 4v4h-4"/>',
  crop: '<path d="M6 2v16h16M2 6h16v16"/>',
  resize: '<rect x="3" y="7" width="12" height="10" rx="1"/><path d="M15 3h6v6M21 3l-7 7M9 21H3v-6M3 21l7-7"/>',
  watermark: '<path d="M12 3c4 4.8 6 7.7 6 10a6 6 0 0 1-12 0c0-2.3 2-5.2 6-10z"/>',
  pagenum: '<path d="M9 4 7 20M17 4l-2 16M4 9h16M3 15h16"/>',
  image2pdf: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 15l-5-5-8 9"/>',
  pdf2text: '<path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h6M9 8h3"/>',
  organize: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
};

const TOOLS = [
  { id: 'merge', name: 'Merge PDF', blurb: 'Combine several PDFs and images into one document, in the order you choose.', glyph: 'merge', accepts: 'any', groups: [], run: 'Merge PDF' },
  { id: 'split', name: 'Split PDF', blurb: 'Cut one PDF into separate files, every page or custom ranges.', glyph: 'split', accepts: 'pdf', groups: ['split'], run: 'Split PDF' },
  { id: 'compress', name: 'Compress PDF', blurb: 'Re-deflate PDF streams at maximum level to shrink the file.', glyph: 'compress', accepts: 'pdf', groups: [], run: 'Compress PDF' },
  { id: 'rotate', name: 'Rotate PDF', blurb: 'Turn pages left or right; rotate the whole file or single pages.', glyph: 'rotate', accepts: 'pdf', groups: [], run: 'Rotate PDF' },
  { id: 'crop', name: 'Crop PDF', blurb: 'Trim margins off every page by exact points.', glyph: 'crop', accepts: 'pdf', groups: ['margins'], run: 'Crop PDF' },
  { id: 'resize', name: 'Resize PDF', blurb: 'Fit pages to A4, Letter or a custom size, stretched or letterboxed.', glyph: 'resize', accepts: 'pdf', groups: ['size'], run: 'Resize PDF' },
  { id: 'watermark', name: 'Watermark PDF', blurb: 'Stamp a diagonal text watermark across every page.', glyph: 'watermark', accepts: 'pdf', groups: ['watermark'], run: 'Add watermark' },
  { id: 'pagenum', name: 'Page numbers', blurb: 'Number pages with {n} of {t}, in the corner or centre you pick.', glyph: 'pagenum', accepts: 'pdf', groups: ['pagenum'], run: 'Add page numbers' },
  { id: 'image2pdf', name: 'Image to PDF', blurb: 'Turn JPG, PNG, WebP, GIF, BMP or QOI images into a PDF.', glyph: 'image2pdf', accepts: 'images', groups: ['size'], run: 'Convert to PDF' },
  { id: 'pdf2text', name: 'Extract text', blurb: 'Pull the raw text layer out of a PDF as a .txt file.', glyph: 'pdf2text', accepts: 'pdf', groups: [], run: 'Extract text' },
  { id: 'organize', name: 'Edit pages', blurb: 'Reorder, rotate, duplicate and remove pages before exporting.', glyph: 'organize', accepts: 'any', groups: [], run: 'Save PDF' },
];

const PAPER = { a4: [595.28, 841.89], letter: [612, 792] };
const imgPreviewUrls = new Map(); // engine img index → object URL

const state = {
  engine: null,
  tool: null,
  docs: [],        // { index, name, pages, size, info }
  imgs: [],        // { index, name, w, h, size, format }
  pages: [],       // { kind:'pdf'|'img'|'blank', docIndex, pageIndex, imgIndex, name, w, h, x0, y0, cw, ch, rot, origRot, baseRot, id }
  lastResult: null,
  busy: false,
  nextId: 1,
  _lastUrl: null,
  _textUrl: null,
};

const els = {
  chip: $('engine-chip'), chipText: $('engine-text'),
  viewHome: $('view-home'), viewTool: $('view-tool'),
  toolGrid: $('tool-grid'),
  toolMark: $('tool-mark'), toolTitle: $('tool-title'), toolBlurb: $('tool-blurb'),
  dropzone: $('dropzone'), fileInput: $('file-input'),
  dropStrong: $('drop-strong'), dropHint: $('drop-hint'),
  loadError: $('load-error'),
  sources: $('sources'), sourcesSummary: $('sources-summary'), fileList: $('file-list'),
  strip: $('page-strip'), stripToolbar: $('strip-toolbar'),
  btnRotAll: $('btn-rot-all'), btnClear: $('btn-clear'), btnAdd: $('btn-add'),
  btnRun: $('btn-run'), btnRunLabel: $('btn-run-label'),
  status: $('status'), buildError: $('build-error'),
  result: $('result'), resultName: $('result-name'), resultSize: $('result-size'),
  resultDownload: $('result-download'), resultList: $('result-list'), resultFacts: $('result-facts'),
  btnAgain: $('btn-again'),
  sizeRow: $('size-row'), sizeW: $('size-w'), sizeH: $('size-h'), stretchRow: $('stretch-row'),
  optStretch: $('opt-stretch'),
  mTop: $('m-top'), mRight: $('m-right'), mBottom: $('m-bottom'), mLeft: $('m-left'),
  wmText: $('wm-text'), wmSize: $('wm-size'), wmAngle: $('wm-angle'), wmColor: $('wm-color'), wmAlpha: $('wm-alpha'),
  numText: $('num-text'), numSize: $('num-size'), numColor: $('num-color'), numPos: $('num-pos'),
  splitRanges: $('split-ranges'), splitRangesRow: $('split-ranges-row'),
};

const GROUPS = { size: $('group-size'), margins: $('group-margins'), watermark: $('group-watermark'), pagenum: $('group-pagenum'), split: $('group-split') };

// ---------- formatting ----------

function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
function fmtPt(x) {
  const r = Math.round(x * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r);
}
function sanitize(s) {
  return String(s).replace(/[/\\:]/g, '_').replace(/[<>"'*?|]/g, '_');
}

function setChip(text, mode) {
  els.chip.dataset.state = mode || 'loading';
  els.chipText.textContent = text;
}
function showLoadError(msg) {
  if (!msg) { els.loadError.hidden = true; els.loadError.textContent = ''; return; }
  els.loadError.hidden = false;
  els.loadError.textContent = msg;
}
function showBuildError(msg) {
  if (!msg) { els.buildError.hidden = true; els.buildError.textContent = ''; return; }
  els.buildError.hidden = false;
  els.buildError.textContent = msg;
}
function setStatus(text, cls) {
  els.status.textContent = text || '';
  els.status.className = 'status' + (cls ? ` is-${cls}` : '');
}

// ---------- home: tool grid ----------

function glyphSvg(name, cls) {
  return `<svg class="${cls || ''}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[name] || ''}</svg>`;
}

function renderHome() {
  els.toolGrid.textContent = '';
  for (const t of TOOLS) {
    const a = document.createElement('a');
    a.className = 'tool-card';
    a.href = `#/tool/${t.id}`;
    a.dataset.tool = t.id;
    const icon = document.createElement('span');
    icon.className = 'tool-icon';
    icon.innerHTML = glyphSvg(t.glyph);
    const body = document.createElement('span');
    body.className = 'tool-body';
    const nm = document.createElement('span');
    nm.className = 'tool-name';
    nm.textContent = t.name;
    const bl = document.createElement('span');
    bl.className = 'tool-blurb';
    bl.textContent = t.blurb;
    body.append(nm, bl);
    const arrow = document.createElement('span');
    arrow.className = 'tool-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';
    a.append(icon, body, arrow);
    els.toolGrid.appendChild(a);
  }
}

// ---------- routing ----------

function toolFromHash() {
  const m = /^#\/tool\/([a-z0-9]+)/.exec(location.hash);
  if (!m) return null;
  return TOOLS.find((t) => t.id === m[1]) || null;
}

function applyRoute() {
  const t = toolFromHash();
  if (!t) {
    els.viewHome.hidden = false;
    els.viewTool.hidden = true;
    els.toolTitle.textContent = '';
    state.tool = null;
    document.title = 'BloodyDocs · Every PDF task, in your tab';
    return;
  }
  const changed = state.tool !== t;
  state.tool = t;
  els.viewHome.hidden = true;
  els.viewTool.hidden = false;
  els.toolTitle.textContent = t.name;
  els.toolBlurb.textContent = t.blurb;
  els.toolMark.innerHTML = glyphSvg(t.glyph);
  els.btnRunLabel.textContent = t.run;
  document.title = `${t.name} · BloodyDocs`;
  configureTool(t);
  if (changed) resetForTool();
  renderAll();
}

function configureTool(t) {
  for (const key of Object.keys(GROUPS)) {
    GROUPS[key].hidden = !t.groups.includes(key);
  }
  const acceptPdf = '.pdf,application/pdf';
  const acceptImg = 'image/png,image/jpeg,image/gif,image/webp,image/bmp,image/qoi,image/x-portable-pixmap';
  els.fileInput.accept = t.accepts === 'pdf' ? acceptPdf : t.accepts === 'images' ? acceptImg : `${acceptPdf},${acceptImg}`;
  els.dropStrong.textContent = t.accepts === 'pdf' ? 'Drop a PDF here' : t.accepts === 'images' ? 'Drop images here' : 'Drop PDFs or images here';
  els.dropHint.textContent = t.id === 'merge' ? 'choose several files to combine' : t.id === 'image2pdf' ? 'JPG, PNG, WebP, GIF, BMP or QOI' : 'or choose a file from disk';
  els.stripToolbar.hidden = t.id === 'organize' || t.id === 'rotate' || t.id === 'merge' ? false : true;
  els.btnRotAll.hidden = !(t.id === 'rotate' || t.id === 'organize');
}

function resetForTool() {
  for (const u of imgPreviewUrls.values()) URL.revokeObjectURL(u);
  imgPreviewUrls.clear();
  if (state.engine) state.engine.reset();
  state.docs = []; state.imgs = []; state.pages = []; state.lastResult = null;
  els.result.hidden = true;
  showLoadError(''); showBuildError('');
  setStatus('');
}

// ---------- loading ----------

async function addFiles(fileList) {
  if (!state.engine) return;
  showLoadError('');
  const files = Array.from(fileList);
  if (!files.length) return;
  const t = state.tool;
  let okCount = 0;
  const errors = [];
  for (const f of files) {
    const isPdfName = /\.pdf$/i.test(f.name);
    const isImgName = /\.(png|jpe?g|gif|webp|bmp|qoi|pnm|ppm)$/i.test(f.name);
    if (t && t.accepts === 'pdf' && !isPdfName) { errors.push(`${f.name}: this tool takes PDF files only`); continue; }
    if (t && t.accepts === 'images' && !isImgName) { errors.push(`${f.name}: this tool takes images only`); continue; }
    try {
      const buf = new Uint8Array(await f.arrayBuffer());
      const res = state.engine.load(f.name, buf);
      if (!res.ok) { errors.push(`${f.name}: ${res.error}`); continue; }
      okCount++;
      const list = state.engine.list();
      const isImage = (res.index & 0x80000000) !== 0;
      const imgIndex = res.index & 0x7fffffff;
      if (!isImage) {
        if (t && t.accepts === 'images') { errors.push(`${f.name}: this tool takes images only`); continue; }
        const d = { index: res.index, name: f.name, pages: list.docs[res.index - 1].pages, size: list.docs[res.index - 1].size, info: null };
        state.docs = state.docs.filter((x) => x.index !== d.index);
        state.docs.push(d);
        const ins = state.engine.inspect(res.index);
        if (ins.ok) {
          d.info = ins.info;
          for (let i = 0; i < ins.info.pages.length; i++) {
            const p = ins.info.pages[i];
            state.pages.push({
              kind: 'pdf', docIndex: res.index, pageIndex: i, name: f.name,
              w: p.w, h: p.h, x0: p.x0 || 0, y0: p.y0 || 0, cw: p.cw, ch: p.ch,
              rot: p.rot, origRot: p.rot, baseRot: p.rot,
              id: state.nextId++,
            });
          }
        }
      } else {
        if (t && t.accepts === 'pdf') { errors.push(`${f.name}: this tool takes PDF files only`); continue; }
        const d = list.imgs[imgIndex - 1];
        if (d) {
          state.imgs = state.imgs.filter((x) => x.index !== imgIndex);
          state.imgs.push({ index: imgIndex, name: f.name, w: d.w, h: d.h, size: d.size, format: d.format });
          if (imgPreviewUrls.has(imgIndex)) URL.revokeObjectURL(imgPreviewUrls.get(imgIndex));
          imgPreviewUrls.set(imgIndex, URL.createObjectURL(f));
          state.pages.push({
            kind: 'img', imgIndex, name: f.name,
            w: d.w, h: d.h, cw: d.w, ch: d.h, rot: 0, origRot: 0, baseRot: 0,
            id: state.nextId++,
          });
        }
      }
    } catch (e) {
      errors.push(`${f.name}: ${e.message || e}`);
    }
  }
  if (errors.length) showLoadError(errors.join('\n'));
  if (okCount) {
    renderAll();
    setStatus(`Added ${okCount} file${okCount === 1 ? '' : 's'}.`, 'done');
  }
}

// ---------- rendering ----------

function renderAll() {
  renderFiles();
  renderStrip();
}

function renderFiles() {
  els.fileList.textContent = '';
  const total = state.docs.length + state.imgs.length;
  els.sources.hidden = total === 0;
  els.dropzone.hidden = total > 0;
  for (const d of state.docs) {
    const li = document.createElement('li');
    li.className = 'file-item';
    const nm = document.createElement('span'); nm.className = 'file-name'; nm.textContent = d.name;
    const meta = document.createElement('span'); meta.className = 'file-meta num'; meta.textContent = `${d.pages} p · ${fmtBytes(d.size)}`;
    const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'icon-btn icon-btn-danger'; rm.title = 'Remove file'; rm.setAttribute('aria-label', `Remove ${d.name}`);
    rm.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    rm.addEventListener('click', () => removeSource('pdf', d.index));
    li.append(nm, meta, rm);
    els.fileList.appendChild(li);
  }
  for (const im of state.imgs) {
    const li = document.createElement('li');
    li.className = 'file-item';
    const nm = document.createElement('span'); nm.className = 'file-name'; nm.textContent = im.name;
    const meta = document.createElement('span'); meta.className = 'file-meta num'; meta.textContent = `${im.w}×${im.h} · ${fmtBytes(im.size)}`;
    const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'icon-btn icon-btn-danger'; rm.title = 'Remove file'; rm.setAttribute('aria-label', `Remove ${im.name}`);
    rm.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    rm.addEventListener('click', () => removeSource('img', im.index));
    li.append(nm, meta, rm);
    els.fileList.appendChild(li);
  }

  const bytes = state.docs.reduce((a, d) => a + d.size, 0) + state.imgs.reduce((a, d) => a + d.size, 0);
  const pdfPages = state.pages.filter((p) => p.kind === 'pdf').length;
  const imgPages = state.pages.filter((p) => p.kind === 'img').length;
  const parts = [`${state.pages.length} page${state.pages.length === 1 ? '' : 's'}`];
  if (pdfPages) parts.push(`${pdfPages} from PDF`);
  if (imgPages) parts.push(`${imgPages} image${imgPages === 1 ? '' : 's'}`);
  if (bytes) parts.push(`${fmtBytes(bytes)} in`);
  els.sourcesSummary.textContent = state.pages.length ? parts.join(' · ') : 'No pages yet';
}

function removeSource(kind, index) {
  if (kind === 'pdf') {
    state.docs = state.docs.filter((d) => d.index !== index);
    state.pages = state.pages.filter((p) => !(p.kind === 'pdf' && p.docIndex === index));
  } else {
    state.imgs = state.imgs.filter((d) => d.index !== index);
    state.pages = state.pages.filter((p) => !(p.kind === 'img' && p.imgIndex === index));
    if (imgPreviewUrls.has(index)) { URL.revokeObjectURL(imgPreviewUrls.get(index)); imgPreviewUrls.delete(index); }
  }
  els.result.hidden = true;
  renderAll();
}

function renderStrip() {
  els.strip.textContent = '';
  const showPages = state.pages.length > 0 && state.tool && state.tool.id !== 'pdf2text';
  els.strip.hidden = !showPages;
  const tpl = $('tpl-page-card');
  state.pages.forEach((p, i) => {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.dataset.id = String(p.id);
    const sheet = node.querySelector('.page-sheet');
    node.querySelector('.sheet-num').textContent = `p.${i + 1}`;
    node.querySelector('.sheet-dim').textContent = `${fmtPt(p.w)} × ${fmtPt(p.h)}`;
    const rotTag = node.querySelector('.sheet-rot');
    const delta = ((p.rot - p.baseRot) % 360 + 360) % 360;
    if (delta !== 0) { rotTag.hidden = false; rotTag.textContent = `${((p.rot % 360) + 360) % 360}°`; }
    if (p.kind === 'blank') sheet.classList.add('is-blank');
    if (p.kind === 'img') {
      sheet.classList.add('is-image');
      const url = imgPreviewUrls.get(p.imgIndex);
      if (url) {
        const img = document.createElement('img');
        img.className = 'sheet-img';
        img.alt = '';
        img.src = url;
        img.draggable = false;
        sheet.insertBefore(img, sheet.firstChild);
      }
    }
    node.querySelector('.page-src').textContent = p.kind === 'blank' ? 'blank' : p.name;
    node.addEventListener('click', (ev) => {
      const act = ev.target.closest('[data-act]')?.dataset?.act;
      if (!act) return;
      onPageAction(p.id, act);
    });
    els.strip.appendChild(node);
  });

  const canEditPages = state.tool && (state.tool.id === 'organize' || state.tool.id === 'rotate');
  if (!canEditPages) {
    for (const el of els.strip.querySelectorAll('.page-actions')) el.hidden = true;
  }

  const n = state.pages.length;
  els.btnRun.disabled = n === 0 || state.busy;
  els.btnClear.hidden = n === 0;
  els.btnRotAll.disabled = n === 0;
}

function onPageAction(id, act) {
  const i = state.pages.findIndex((p) => p.id === id);
  if (i < 0) return;
  const p = state.pages[i];
  if (act === 'rotl') p.rot = (((p.rot - 90) % 360) + 360) % 360;
  else if (act === 'rotr') p.rot = (p.rot + 90) % 360;
  else if (act === 'left' && i > 0) state.pages.splice(i - 1, 0, state.pages.splice(i, 1)[0]);
  else if (act === 'right' && i < state.pages.length - 1) state.pages.splice(i + 1, 0, state.pages.splice(i, 1)[0]);
  else if (act === 'dup') state.pages.splice(i + 1, 0, { ...p, id: state.nextId++ });
  else if (act === 'rm') state.pages.splice(i, 1);
  renderStrip();
}

// ---------- option readers ----------

function selectedSize() {
  const v = document.querySelector('input[name="size"]:checked')?.value || 'keep';
  if (v === 'a4') return { w: PAPER.a4[0], h: PAPER.a4[1] };
  if (v === 'letter') return { w: PAPER.letter[0], h: PAPER.letter[1] };
  if (v === 'custom') {
    const w = Number.parseFloat(els.sizeW.value);
    const h = Number.parseFloat(els.sizeH.value);
    if (Number.isFinite(w) && Number.isFinite(h) && w >= 36 && h >= 36) return { w, h };
    return { w: 0, h: 0 };
  }
  return { w: 0, h: 0 };
}
function numOf(el, fallback) {
  const v = Number.parseFloat(el.value);
  return Number.isFinite(v) ? v : fallback;
}
function cropMargins() {
  const r = (el) => { const v = Number.parseFloat(el.value); return Number.isFinite(v) && v > 0 ? v : 0; };
  return { t: r(els.mTop), r: r(els.mRight), b: r(els.mBottom), l: r(els.mLeft) };
}
function hexToRgb(hex, fallback) {
  let s = String(hex || '').trim();
  if (s.startsWith('#')) s = s.slice(1);
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return fallback;
  return s.toUpperCase();
}

// ---------- plan building ----------

function pagePlanLine(p, opts) {
  const size = opts.size;
  let outW = 0, outH = 0;
  if (size.w > 0) { outW = size.w; outH = size.h; }
  const m = opts.margins;
  let crop = ['-', '-', '-', '-'];
  let dropped = 0;
  let stretch = 0;
  if (p.kind === 'pdf') {
    const hasCrop = m.t || m.r || m.b || m.l;
    if (hasCrop) {
      const x0 = p.x0 || 0, y0 = p.y0 || 0;
      const left = Math.max(0, m.l), right = Math.max(0, m.r), top = Math.max(0, m.t), bottom = Math.max(0, m.b);
      crop = [x0 + left, y0 + bottom, Math.max(x0 + left + 1, x0 + p.w - right), Math.max(y0 + bottom + 1, y0 + p.h - top)];
      dropped = 1;
    }
    const rotDelta = ((p.rot - p.baseRot) % 360 + 360) % 360;
    if (outW > 0) {
      stretch = opts.stretch ? 1 : 0;
      return `p=${p.docIndex},${p.pageIndex + 1},${rotDelta},${crop[0]},${crop[1]},${crop[2]},${crop[3]},${fmtPt(outW)},${fmtPt(outH)},${stretch},${dropped}`;
    }
    return `p=${p.docIndex},${p.pageIndex + 1},${rotDelta},${crop[0]},${crop[1]},${crop[2]},${crop[3]},-,-,${stretch},${dropped}`;
  }
  if (p.kind === 'img') {
    const w = outW > 0 ? outW : p.w;
    const h = outH > 0 ? outH : p.h;
    const pad = opts.margins;
    const padPt = Math.min(pad.t, pad.l, pad.r, pad.b);
    return `i=${p.imgIndex},${fmtPt(w)},${fmtPt(h)},${opts.stretch ? 1 : 0},${fmtPt(padPt)}`;
  }
  const w = outW > 0 ? outW : 595.28;
  const h = outH > 0 ? outH : 841.89;
  return `b=${fmtPt(w)},${fmtPt(h)},${opts.bgHex}`;
}

function globalPlanLines(tool) {
  const lines = [];
  if (tool.id === 'compress') lines.push('compress=2');
  if (tool.id === 'watermark') {
    const text = els.wmText.value.trim() || 'DRAFT';
    const size = Math.max(6, numOf(els.wmSize, 72));
    const angle = Math.max(-90, Math.min(90, numOf(els.wmAngle, 45)));
    const color = hexToRgb(els.wmColor.value, 'B3261E');
    const alpha = Math.max(0.05, Math.min(1, numOf(els.wmAlpha, 20) / 100));
    lines.push(`wm=on,${text.replace(/,/g, ' ')},${size},${color},${alpha},${angle}`);
    lines.push('num=off,x,0,000000,1,0');
  } else if (tool.id === 'pagenum') {
    const text = els.numText.value.trim() || '{n}';
    const size = Math.max(4, numOf(els.numSize, 11));
    const color = hexToRgb(els.numColor.value, '333333');
    const pos = Number.parseInt(els.numPos.value, 10) || 0;
    lines.push('wm=off,x,0,000000,0,0');
    lines.push(`num=on,${text.replace(/,/g, ' ')},${size},${color},1,${pos}`);
  }
  return lines;
}

function parseRanges(spec) {
  const out = [];
  for (const raw of String(spec).split(',')) {
    const part = raw.trim();
    if (!part) continue;
    const m = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    if (m) {
      let a = Number(m[1]), b = Number(m[2]);
      if (a > b) [a, b] = [b, a];
      for (let i = a; i <= b; i++) out.push(i);
    } else if (/^\d+$/.test(part)) {
      out.push(Number(part));
    }
  }
  return out;
}

// ---------- run ----------

async function runBuild() {
  if (!state.engine || state.busy || !state.pages.length || !state.tool) return;
  const tool = state.tool;
  showBuildError('');
  setStatus('Working…', 'working');
  els.btnRun.disabled = true;
  await new Promise((r) => setTimeout(r, 0));
  try {
    const t0 = performance.now();
    if (tool.id === 'pdf2text') {
      await runText(t0);
      return;
    }
    const size = tool.groups.includes('size') ? selectedSize() : { w: 0, h: 0 };
    const margins = tool.groups.includes('margins') ? cropMargins() : { t: 0, r: 0, b: 0, l: 0 };
    const opts = { size, margins, stretch: tool.groups.includes('size') && els.optStretch.checked, bgHex: 'FFFFFF' };
    const lines = globalPlanLines(tool);

    if (tool.id === 'split') {
      const mode = document.querySelector('input[name="splitmode"]:checked')?.value || 'every';
      const groups = [];
      if (mode === 'every') {
        state.pages.forEach((p, i) => groups.push({ name: `page-${String(i + 1).padStart(2, '0')}`, pages: [p] }));
      } else {
        const wanted = parseRanges(els.splitRanges.value);
        const seen = new Set();
        for (const n of wanted) {
          if (n >= 1 && n <= state.pages.length && !seen.has(n)) {
            seen.add(n);
            groups.push({ name: `page-${String(n).padStart(2, '0')}`, pages: [state.pages[n - 1]] });
          }
        }
        if (!groups.length) throw new Error('ranges select no pages; use 1-3, 4, 5-8');
      }
      const stem = (state.docs[0]?.name || 'document').replace(/\.pdf$/i, '');
      if (groups.length === 1) {
        lines.push(`file=${sanitize(stem)}-${groups[0].name}.pdf`);
        lines.push(pagePlanLine(groups[0].pages[0], opts));
      } else {
        for (const g of groups) {
          lines.push(`file=${sanitize(stem)}-${g.name}.pdf`);
          for (const p of g.pages) lines.push(pagePlanLine(p, opts));
        }
      }
      const res = state.engine.build(lines.join('\n') + '\n');
      if (!res.ok) throw new Error(res.error || 'Build failed');
      const ms = Math.max(1, Math.round(performance.now() - t0));
      const outputPages = groups.reduce((a, g) => a + g.pages.length, 0);
      state.lastResult = { res, ms, mode: groups.length === 1 ? 'one' : 'zip' };
      presentResult(res, ms, groups.length === 1 ? 'one' : 'zip', outputPages);
      setStatus(`Built in ${ms} ms.`, 'done');
      return;
    }

    lines.push('file=bloodydocs.pdf');
    for (const p of state.pages) lines.push(pagePlanLine(p, opts));
    const res = state.engine.build(lines.join('\n') + '\n');
    if (!res.ok) throw new Error(res.error || 'Build failed');
    const ms = Math.max(1, Math.round(performance.now() - t0));
    state.lastResult = { res, ms, mode: 'one' };
    presentResult(res, ms, 'one');
    setStatus(`Built in ${ms} ms.`, 'done');
  } catch (e) {
    showBuildError(String(e.message || e));
    setStatus('', '');
  } finally {
    state.busy = false;
    els.btnRun.disabled = state.pages.length === 0;
  }
}

async function runText(t0) {
  const d = state.docs[0];
  if (!d) throw new Error('Load a PDF first');
  const res = state.engine.text(d.index);
  if (!res.ok) throw new Error(res.error || 'Text extraction failed');
  const ms = Math.max(1, Math.round(performance.now() - t0));
  const blob = new Blob([res.bytes], { type: 'text/plain;charset=utf-8' });
  if (state._lastUrl) URL.revokeObjectURL(state._lastUrl);
  state._lastUrl = URL.createObjectURL(blob);
  state.lastResult = { res, ms, mode: 'text' };
  els.resultName.textContent = `${d.name.replace(/\.pdf$/i, '')}.txt`;
  els.resultSize.textContent = `${fmtBytes(res.bytes.length)} · ${res.meta.chars} chars`;
  els.resultDownload.href = state._lastUrl;
  els.resultDownload.download = els.resultName.textContent;
  els.resultDownload.textContent = 'Download .txt';
  els.resultList.textContent = '';
  let pre = $('result-text');
  if (!pre) {
    pre = document.createElement('pre');
    pre.id = 'result-text';
    pre.className = 'result-text';
    pre.tabIndex = 0;
    els.resultList.after(pre);
  }
  pre.hidden = false;
  pre.textContent = res.text || '(no extractable text layer)';
  presentFacts([['pages', String(res.meta.pages)], ['chars', String(res.meta.chars)], ['time', `${ms} ms`]]);
  els.result.hidden = false;
  setStatus(`Extracted in ${ms} ms.`, 'done');
}

function presentResult(res, ms, mode, outputPages) {
  const files = res.meta.files || [];
  const isZip = mode === 'zip';
  const blob = new Blob([res.bytes], { type: isZip ? 'application/zip' : 'application/pdf' });
  const url = URL.createObjectURL(blob);
  if (state._lastUrl) URL.revokeObjectURL(state._lastUrl);
  state._lastUrl = url;

  const pre = $('result-text');
  if (pre) pre.hidden = true;
  const first = files[0]?.name || (isZip ? 'bloodydocs.zip' : 'bloodydocs.pdf');
  els.resultName.textContent = isZip ? `bloodydocs-${files.length}-files.zip` : first;
  els.resultSize.textContent = fmtBytes(res.bytes.length);
  els.resultDownload.href = url;
  els.resultDownload.download = els.resultName.textContent;
  els.resultDownload.textContent = isZip ? `Download ZIP (${files.length} files)` : 'Download PDF';

  els.resultList.textContent = '';
  if (isZip) {
    for (const f of files) {
      const li = document.createElement('li');
      const nm = document.createElement('span'); nm.className = 'fname'; nm.textContent = f.name;
      const sz = document.createElement('span'); sz.className = 'fsize'; sz.textContent = fmtBytes(f.size);
      li.append(nm, sz);
      els.resultList.appendChild(li);
    }
  }

  const inputBytes = state.docs.reduce((a, d) => a + d.size, 0) + state.imgs.reduce((a, d) => a + d.size, 0);
  const facts = [
    ['pages', String(outputPages || state.pages.length)],
    ['output', fmtBytes(res.bytes.length)],
    ['time', `${ms} ms`],
  ];
  if (inputBytes) facts.push(['source', fmtBytes(inputBytes)]);
  if (!isZip && inputBytes) facts.push(['ratio', `${Math.round((res.bytes.length / inputBytes) * 100)}% of source`]);
  presentFacts(facts);
  els.result.hidden = false;
}

function presentFacts(facts) {
  els.resultFacts.textContent = '';
  for (const [k, v] of facts) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    els.resultFacts.append(dt, dd);
  }
}

// ---------- events ----------

els.dropzone.addEventListener('dragover', (e) => { e.preventDefault(); els.dropzone.classList.add('is-over'); });
els.dropzone.addEventListener('dragleave', () => els.dropzone.classList.remove('is-over'));
els.dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  els.dropzone.classList.remove('is-over');
  if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
});
els.fileInput.addEventListener('change', () => {
  if (els.fileInput.files?.length) addFiles(els.fileInput.files);
  els.fileInput.value = '';
});

els.btnAdd.addEventListener('click', () => els.fileInput.click());
els.btnClear.addEventListener('click', () => { resetForTool(); renderAll(); });

els.btnRotAll.addEventListener('click', () => {
  for (const p of state.pages) p.rot = (p.rot + 90) % 360;
  renderStrip();
});

els.btnRun.addEventListener('click', runBuild);
els.btnAgain.addEventListener('click', () => {
  els.result.hidden = true;
  showBuildError('');
  setStatus('');
});

for (const el of document.querySelectorAll('input[name="size"]')) {
  el.addEventListener('change', () => {
    const custom = el.value === 'custom';
    els.sizeRow.hidden = !custom;
    els.stretchRow.hidden = el.value === 'keep';
  });
}
for (const el of document.querySelectorAll('input[name="splitmode"]')) {
  el.addEventListener('change', () => {
    els.splitRangesRow.hidden = el.value !== 'ranges';
  });
}

window.addEventListener('hashchange', applyRoute);

// ---------- boot ----------

(async function boot() {
  renderHome();
  applyRoute();
  try {
    setChip('loading engine', 'loading');
    state.engine = await Engine.load('./bloodydocs.wasm');
    if (!state.engine.ready) throw new Error('ABI mismatch');
    setChip('Blood engine ready', 'ready');
    renderAll();
  } catch (e) {
    setChip('engine failed', 'error');
    showLoadError(`The Blood engine could not start: ${e.message || e}`);
  }
})();

export { Engine };
