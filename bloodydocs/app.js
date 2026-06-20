// BloodyDocs UI. State is a list of source files (index 1..N in the wasm session) and a
// page list the user reorders, rotates, duplicates, removes, crops, and rebuilds.

import { Engine } from './engine.js';

const $ = (id) => document.getElementById(id);
const state = {
  engine: null,
  docs: [],        // { index, name, pages, size, info }
  imgs: [],        // { index, name, w, h, size, format }
  pages: [],       // { kind:'pdf'|'img'|'blank', docIndex, pageIndex, imgIndex, name, w, h, cw, ch, rot, origRot, baseRot, bg, id }
  lastResult: null,
  busy: false,
  nextId: 1,
};

const els = {
  chip: $('engine-chip'), chipText: $('engine-text'),
  dropzone: $('dropzone'), fileInput: $('file-input'),
  sourceList: $('source-list'), loadError: $('load-error'),
  strip: $('page-strip'), empty: $('empty-state'), summary: $('strip-summary'),
  btnBlank: $('btn-blank'), btnClear: $('btn-clear'),
  btnRotAll: $('btn-rot-all'), btnResetRot: $('btn-reset-rot'), btnRemoveRot: $('btn-remove-rot'),
  btnBuild: $('btn-build'), btnBuildLabel: $('btn-build-label'),
  status: $('status'), buildError: $('build-error'), result: $('result'),
  resultName: $('result-name'), resultSize: $('result-size'),
  resultDownload: $('result-download'), resultList: $('result-list'), resultFacts: $('result-facts'),
  textDialog: $('text-dialog'), textOut: $('text-out'), textSub: $('text-dialog-sub'),
  textClose: $('text-close'), textDownload: $('text-download'),
  sizeRow: $('size-row'), sizeW: $('size-w'), sizeH: $('size-h'), stretchRow: $('stretch-row'),
  optStretch: $('opt-stretch'), optBg: $('opt-bg'), optCompress: $('opt-compress'),
  mTop: $('m-top'), mRight: $('m-right'), mBottom: $('m-bottom'), mLeft: $('m-left'),
};

const PAPER = { a4: [595.28, 841.89], letter: [612, 792] };
const imgPreviewUrls = new Map(); // engine img index → object URL
const imgPreviewBytes = new Map(); // engine img index → Blob (kept for re-upload into wasm)

function rememberImage(index, file) {
  if (imgPreviewUrls.has(index)) URL.revokeObjectURL(imgPreviewUrls.get(index));
  imgPreviewUrls.set(index, URL.createObjectURL(file));
}

function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
function fmtPt(x) {
  const r = Math.round(x * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r);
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

// ---------- loading ----------

async function addFiles(fileList) {
  if (!state.engine) return;
  showLoadError('');
  const files = Array.from(fileList);
  if (!files.length) return;
  let okCount = 0;
  const errors = [];
  for (const f of files) {
    try {
      const buf = new Uint8Array(await f.arrayBuffer());
      const res = state.engine.load(f.name, buf);
      if (!res.ok) { errors.push(`${f.name}: ${res.error}`); continue; }
      okCount++;
      const list = state.engine.list();
      // Is the new index in docs or imgs?
      const isDoc = res.index <= list.docs.length && (list.docs[res.index - 1]?.name === sanitize(f.name));
      if (isDoc) {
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
              rot: p.rot, origRot: p.rot, baseRot: p.rot, bg: '#ffffff',
              id: state.nextId++,
            });
          }
        }
      } else {
        const d = list.imgs[res.index - 1];
        if (d) {
          state.imgs = state.imgs.filter((x) => x.index !== res.index);
          state.imgs.push({ index: res.index, name: f.name, w: d.w, h: d.h, size: d.size, format: d.format });
          rememberImage(res.index, f);
          state.pages.push({
            kind: 'img', imgIndex: res.index, name: f.name,
            w: d.w, h: d.h, cw: d.w, ch: d.h, rot: 0, origRot: 0, baseRot: 0, bg: '#ffffff',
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

function sanitize(s) {
  return String(s).replace(/[/\\:]/g, '_').replace(/[<>"'*?|]/g, '_');
}

// ---------- rendering ----------

function renderSources() {
  els.sourceList.textContent = '';
  const tpl = $('tpl-source-doc');
  for (const d of state.docs) {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.querySelector('.source-name').textContent = d.name;
    node.querySelector('.source-meta').textContent = `${d.pages} p · ${fmtBytes(d.size)}`;
    node.dataset.index = String(d.index);
    node.addEventListener('click', (ev) => {
      const act = ev.target?.dataset?.act;
      if (!act) return;
      if (act === 'append') appendDocPages(d.index);
      if (act === 'inspect') showInfoDialog(d);
      if (act === 'text') openText(d);
    });
    els.sourceList.appendChild(node);
  }
  for (const im of state.imgs) {
    const li = document.createElement('li');
    li.className = 'source-item';
    const main = document.createElement('div');
    main.className = 'source-main';
    const nm = document.createElement('span');
    nm.className = 'source-name';
    nm.textContent = im.name;
    const meta = document.createElement('span');
    meta.className = 'source-meta num';
    meta.textContent = `${im.w}×${im.h} · ${fmtBytes(im.size)}`;
    main.append(nm, meta);
    li.appendChild(main);
    els.sourceList.appendChild(li);
  }
  els.btnClear.disabled = state.docs.length + state.imgs.length === 0;
}

function renderStrip() {
  els.strip.textContent = '';
  els.empty.hidden = state.pages.length > 0;
  const tpl = $('tpl-page-card');
  state.pages.forEach((p, i) => {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.dataset.id = String(p.id);
    const sheet = node.querySelector('.page-sheet');
    node.querySelector('.sheet-num').textContent = `p.${i + 1}`;
    node.querySelector('.sheet-dim').textContent = `${fmtPt(p.w)} × ${fmtPt(p.h)}`;
    const rotTag = node.querySelector('.sheet-rot');
    const delta = p.rot - p.baseRot;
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

  const bytes = state.docs.reduce((a, d) => a + d.size, 0);
  const pdfPages = state.pages.filter((p) => p.kind === 'pdf').length;
  const imgPages = state.pages.filter((p) => p.kind === 'img').length;
  const blankPages = state.pages.filter((p) => p.kind === 'blank').length;
  if (!state.pages.length) {
    els.summary.textContent = 'No pages yet';
  } else {
    const parts = [`${state.pages.length} page${state.pages.length === 1 ? '' : 's'}`];
    if (pdfPages) parts.push(`${pdfPages} from PDF`);
    if (imgPages) parts.push(`${imgPages} image${imgPages === 1 ? '' : 's'}`);
    if (blankPages) parts.push(`${blankPages} blank`);
    if (bytes) parts.push(`${fmtBytes(bytes)} in`);
    els.summary.textContent = parts.join(' · ');
  }
  const n = state.pages.length;
  els.btnBuild.disabled = n === 0 || state.busy;
  els.btnBuildLabel.textContent = n > 1 ? `Build ${n} pages` : 'Build PDF';
  els.btnRotAll.disabled = n === 0;
  els.btnResetRot.disabled = n === 0;
  els.btnRemoveRot.disabled = n === 0;
}

function renderAll() {
  renderSources();
  renderStrip();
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

function appendDocPages(index) {
  const d = state.docs.find((x) => x.index === index);
  if (!d || !d.info) return;
  for (let i = 0; i < d.info.pages.length; i++) {
    const p = d.info.pages[i];
    state.pages.push({
      kind: 'pdf', docIndex: index, pageIndex: i, name: d.name,
      w: p.w, h: p.h, x0: p.x0 || 0, y0: p.y0 || 0, cw: p.cw, ch: p.ch,
      rot: p.rot, origRot: p.rot, baseRot: p.rot, bg: '#ffffff',
      id: state.nextId++,
    });
  }
  renderAll();
  setStatus(`Appended ${d.info.pages.length} page${d.info.pages.length === 1 ? '' : 's'} from ${d.name}.`, 'done');
}

// ---------- size/crop controls ----------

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
function selectedMode() { return document.querySelector('input[name="mode"]:checked')?.value || 'one'; }
function cropMargins() {
  const r = (el) => { const v = Number.parseFloat(el.value); return Number.isFinite(v) && v > 0 ? v : 0; };
  return { t: r(els.mTop), r: r(els.mRight), b: r(els.mBottom), l: r(els.mLeft) };
}

for (const el of document.querySelectorAll('input[name="size"]')) {
  el.addEventListener('change', () => {
    const custom = el.value === 'custom';
    els.sizeRow.hidden = !custom;
    els.stretchRow.hidden = el.value === 'keep';
  });
}

// ---------- build ----------

function hexToRgb(hex) {
  let s = String(hex || '').trim();
  if (s.startsWith('#')) s = s.slice(1);
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return s.toUpperCase();
}

function pagePlanLine(p, opts, lineIndex) {
  // p = doc(1-based),page(1-based),rotDelta,cx0,cy0,cx1,cy1,outW,outH,stretch,dropAnnots
  const size = opts.size;
  const rotDelta = ((p.rot - p.baseRot) % 360 + 360) % 360;
  let outW = 0, outH = 0;
  if (size.w > 0) {
    outW = size.w;
    outH = size.h;
  }
  const m = opts.margins;
  let crop = ['-', '-', '-', '-'];
  let dropped = 0;
  let stretch = 0;
  if (p.kind === 'pdf') {
    // Crop margins are clipped from the source page edges (base coords).
    const hasCrop = m.t || m.r || m.b || m.l;
    if (hasCrop) {
      // Margins are clipped from the page's stored MediaBox (which may start at x0/y0).
      const x0 = p.x0 || 0, y0 = p.y0 || 0;
      const left = Math.max(0, m.l), right = Math.max(0, m.r), top = Math.max(0, m.t), bottom = Math.max(0, m.b);
      crop = [x0 + left, y0 + bottom, Math.max(x0 + left + 1, x0 + p.w - right), Math.max(y0 + bottom + 1, y0 + p.h - top)];
      dropped = 1;
    }
    if (outW > 0) {
      stretch = opts.stretch ? 1 : 0;
      // out_w/out_h are the displayed size (the engine swaps into base space for 90/270 itself).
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
  // blank
  const w = outW > 0 ? outW : 595.28;
  const h = outH > 0 ? outH : 841.89;
  return `b=${fmtPt(w)},${fmtPt(h)},${opts.bgHex}`;
}

async function runBuild() {
  if (!state.engine || state.busy || !state.pages.length) return;
  showBuildError('');
  setStatus('Building…', 'working');
  els.btnBuild.disabled = true;
  await new Promise((r) => setTimeout(r, 0)); // let the button repaint
  try {
    const t0 = performance.now();
    const size = selectedSize();
    const margins = cropMargins();
    const bgHex = hexToRgb(els.optBg.value) || 'FFFFFF';
    const opts = { size, margins, stretch: els.optStretch.checked, bgHex };
    const mode = selectedMode();
    const lines = [];
    if (els.optCompress.checked) lines.push('compress=2');
    lines.push(`bg=${bgHex}`);
    if (mode === 'one') {
      lines.push('file=bloodydocs.pdf');
      for (const p of state.pages) lines.push(pagePlanLine(p, opts));
    } else {
      state.pages.forEach((p, i) => {
        const base = (p.name || 'page').replace(/\.[^.]+$/, '');
        lines.push(`file=${sanitize(base)}-${String(i + 1).padStart(2, '0')}.pdf`);
        lines.push(pagePlanLine(p, opts));
      });
    }
    const plan = lines.join('\n') + '\n';
    const res = state.engine.build(plan);
    if (!res.ok) {
      showBuildError(res.error || 'Build failed');
      setStatus('', '');
      return;
    }
    const ms = Math.max(1, Math.round(performance.now() - t0));
    state.lastResult = { res, ms, mode };
    presentResult(res, ms, mode);
    setStatus(`Built in ${ms} ms.`, 'done');
  } catch (e) {
    showBuildError(String(e.message || e));
    setStatus('', '');
  } finally {
    state.busy = false;
    els.btnBuild.disabled = state.pages.length === 0;
  }
}

function presentResult(res, ms, mode) {
  const files = res.meta.files || [];
  const total = files.reduce((a, f) => a + (f.size || 0), 0);
  const isZip = mode !== 'one';
  const blob = new Blob([res.bytes], { type: isZip ? 'application/zip' : 'application/pdf' });
  const url = URL.createObjectURL(blob);
  if (state._lastUrl) URL.revokeObjectURL(state._lastUrl);
  state._lastUrl = url;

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

  const inputBytes = state.docs.reduce((a, d) => a + d.size, 0);
  const facts = [
    ['pages', String(state.pages.length)],
    ['output', fmtBytes(res.bytes.length)],
    ['time', `${ms} ms`],
  ];
  if (inputBytes) facts.push(['source', fmtBytes(inputBytes)]);
  if (mode === 'one') {
    const pct = inputBytes ? Math.round((res.bytes.length / inputBytes) * 100) : 0;
    if (inputBytes) facts.push(['ratio', `${pct}% of source`]);
  }
  els.resultFacts.textContent = '';
  for (const [k, v] of facts) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    els.resultFacts.append(dt, dd);
  }
  els.result.hidden = false;
}

// ---------- dialogs ----------

function openText(d) {
  const res = state.engine.text(d.index);
  if (!res.ok) { showLoadError(`${d.name}: ${res.error}`); return; }
  els.textOut.textContent = res.text || '(no extractable text layer)';
  els.textSub.textContent = `${d.name} · ${res.meta.chars} chars · ${res.meta.pages} pages`;
  const blob = new Blob([res.bytes], { type: 'text/plain;charset=utf-8' });
  if (state._textUrl) URL.revokeObjectURL(state._textUrl);
  state._textUrl = URL.createObjectURL(blob);
  els.textDownload.href = state._textUrl;
  els.textDownload.download = `${d.name.replace(/\.pdf$/i, '')}.txt`;
  els.textDownload.hidden = false;
  els.textDialog.hidden = false;
  els.textClose.focus();
}

function closeText() {
  els.textDialog.hidden = true;
}

function showInfoDialog(d) {
  if (!d.info) return;
  const info = d.info;
  const rows = info.pages.map((p, i) => `  p.${i + 1}: ${fmtPt(p.w)} × ${fmtPt(p.h)} pt${p.rot ? `, rotate ${p.rot}°` : ''}${p.hasCrop ? ', cropped' : ''}`).join('\n');
  const msg = `${d.name}\nPDF ${info.version} · ${info.pageCount} page${info.pageCount === 1 ? '' : 's'} · ${fmtBytes(info.size)}\n\n${rows}`;
  els.textOut.textContent = msg;
  els.textSub.textContent = 'Page sizes as stored in the file';
  els.textDownload.hidden = true;
  els.textDialog.hidden = false;
  els.textClose.focus();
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

els.btnBlank.addEventListener('click', () => {
  state.pages.push({
    kind: 'blank', name: 'blank', w: 595.28, h: 841.89, cw: 595.28, ch: 841.89,
    rot: 0, origRot: 0, baseRot: 0, bg: '#ffffff', id: state.nextId++,
  });
  renderStrip();
  setStatus('Added a blank A4 page.', 'done');
});

els.btnClear.addEventListener('click', () => {
  for (const u of imgPreviewUrls.values()) URL.revokeObjectURL(u);
  imgPreviewUrls.clear();
  state.docs = []; state.imgs = []; state.pages = [];
  state.engine.reset();
  els.result.hidden = true;
  showBuildError(''); showLoadError('');
  renderAll();
  setStatus('', '');
});

els.btnRotAll.addEventListener('click', () => {
  for (const p of state.pages) p.rot = (p.rot + 90) % 360;
  renderStrip();
});
els.btnResetRot.addEventListener('click', () => {
  for (const p of state.pages) p.rot = p.baseRot;
  renderStrip();
});
els.btnRemoveRot.addEventListener('click', () => {
  state.pages = state.pages.filter((p) => ((p.rot - p.baseRot) % 360 + 360) % 360 === 0);
  renderStrip();
});

els.btnBuild.addEventListener('click', runBuild);
els.textClose.addEventListener('click', closeText);
els.textDialog.addEventListener('click', (e) => { if (e.target === els.textDialog) closeText(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.textDialog.hidden) closeText();
});

// ---------- boot ----------

(async function boot() {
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
