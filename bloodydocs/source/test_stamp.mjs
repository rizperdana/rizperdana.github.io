// Stamp smoke test: watermark + page numbers through the wasm engine, verified with pdfinfo/gs/pdftotext.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const mod = new WebAssembly.Module(fs.readFileSync(new URL('./web/bloodydocs.wasm', import.meta.url)));
const inst = new WebAssembly.Instance(mod, {});
const e = inst.exports;
e.__wasm_call_ctors?.();
const enc = new TextEncoder();
const dec = new TextDecoder();

function alloc(bytes) {
  const p = e.blood_alloc(bytes.length || 1, 1) >>> 0;
  if (!p) throw new Error('alloc failed');
  new Uint8Array(e.memory.buffer, p, bytes.length).set(bytes);
  return { p, n: bytes.length };
}
const free = (a) => { if (a.p) e.blood_free(a.p, a.n); };
const sess = e.bd_session_new();
const readVec = (which) => {
  const len = (which === 'out' ? e.bd_out_len(sess) : which === 'meta' ? e.bd_meta_len(sess) : e.bd_err_len(sess)) >>> 0;
  if (!len) return new Uint8Array(0);
  const p = e.blood_alloc(len, 1) >>> 0;
  try {
    const fn = which === 'out' ? e.bd_out_copy : which === 'meta' ? e.bd_meta_copy : e.bd_err_copy;
    fn(sess, p, len);
    return new Uint8Array(e.memory.buffer, p, len).slice();
  } finally { e.blood_free(p, len); }
};
function load(name, bytes) {
  const a = alloc(enc.encode(name)), b = alloc(bytes);
  try { return e.bd_load(sess, a.p, a.n, b.p, b.n) >>> 0; }
  finally { free(a); free(b); }
}
function build(planText) {
  const a = alloc(enc.encode(planText));
  try { return e.bd_build(sess, a.p, a.n) >>> 0; }
  finally { free(a); }
}

const pdf = fs.readFileSync('/home/anon/Documents/Rizki_Perdana_CV (11).pdf');
const idx = load('cv.pdf', pdf);
if (!idx) throw new Error(dec.decode(readVec('err')));
console.log('loaded doc', idx);

let plan = 'wm=on,DRAFT,80,FF0000,0.25,45\nnum=off,{n} of 2,12,222222,1,1\nfile=stamped.pdf\np=1,1,90\np=1,2\n';
let rc = build(plan);
if (rc !== 0) throw new Error(dec.decode(readVec('err')));
let bytes = readVec('out');
fs.writeFileSync('/tmp/bloodtest/stamped.pdf', bytes);
console.log('stamped bytes', bytes.length, 'meta', dec.decode(readVec('meta')));

plan = 'wm=off,x,0,000000,0,0\nnum=on,{n},16,000000,1,4\nfile=numbered.pdf\np=1,1\np=1,2\n';
rc = build(plan);
if (rc !== 0) throw new Error(dec.decode(readVec('err')));
bytes = readVec('out');
fs.writeFileSync('/tmp/bloodtest/numbered.pdf', bytes);
console.log('numbered bytes', bytes.length);

for (const f of ['stamped.pdf', 'numbered.pdf']) {
  const out = execFileSync('pdfinfo', ['/tmp/bloodtest/' + f], { encoding: 'utf8' });
  console.log('==', f, out.split('\n').filter((l) => /^(Pages|Page size)/.test(l)).join(' | '));
}
for (const [f, png] of [['stamped.pdf', 'stamped-1.png'], ['numbered.pdf', 'numbered-1.png']]) {
  execFileSync('gs', ['-q', '-dNOPAUSE', '-dBATCH', '-sDEVICE=png16m', '-r50', '-dFirstPage=1', '-dLastPage=1', '-sOutputFile=/tmp/bloodtest/' + png, '/tmp/bloodtest/' + f]);
}
const txt = execFileSync('pdftotext', ['/tmp/bloodtest/stamped.pdf', '-'], { encoding: 'utf8' });
console.log('stamped contains DRAFT:', txt.includes('DRAFT'));
const txt2 = execFileSync('pdftotext', ['/tmp/bloodtest/numbered.pdf', '-'], { encoding: 'utf8' });
console.log('numbered lines:', JSON.stringify(txt2.trim().split('\n').slice(-4)));
