// Node smoke test of the BloodyDocs wasm ABI.
import fs from 'node:fs';

const mod = new WebAssembly.Module(fs.readFileSync(new URL('./dist/bloodydocs.wasm', import.meta.url)));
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
function free(a) { if (a.p) e.blood_free(a.p, a.n); }

let sess = 0;
function load(name, bytes) {
  const a = alloc(enc.encode(name)), b = alloc(bytes);
  try { return e.bd_load(sess, a.p, a.n, b.p, b.n) >>> 0; }
  finally { free(a); free(b); }
}
function readVec(which) {
  const len = (which === 'out' ? e.bd_out_len(sess) : which === 'meta' ? e.bd_meta_len(sess) : e.bd_err_len(sess)) >>> 0;
  if (!len) return new Uint8Array(0);
  const p = e.blood_alloc(len, 1) >>> 0;
  try {
    const fn = which === 'out' ? e.bd_out_copy : which === 'meta' ? e.bd_meta_copy : e.bd_err_copy;
    fn(sess, p, len);
    return new Uint8Array(e.memory.buffer, p, len).slice();
  } finally { e.blood_free(p, len); }
}
function build(planText) {
  const a = alloc(enc.encode(planText));
  try { return e.bd_build(sess, a.p, a.n) >>> 0; }
  finally { free(a); }
}

sess = e.bd_session_new();
console.log('session', sess !== 0n);

const cv = fs.readFileSync('/home/anon/Documents/Rizki_Perdana_CV (11).pdf');
const anna = fs.readFileSync('/home/anon/Documents/anna_data_sourcesage.pdf');
const idx1 = load('Rizki_Perdana_CV.pdf', cv);
console.log('load cv ->', idx1, 'err:', dec.decode(readVec('err')));
const idx2 = load('anna.pdf', anna);
console.log('load anna ->', idx2);

let rc = e.bd_inspect(sess, idx1);
const info = JSON.parse(dec.decode(readVec('out')));
console.log('inspect rc', rc, 'pages', info.pageCount, 'version', info.version, 'p0', info.pages[0]);

rc = e.bd_text(sess, idx1);
const txt = dec.decode(readVec('out'));
console.log('text rc', rc, 'chars', txt.length, 'first line:', txt.split('\n')[0], 'meta', dec.decode(readVec('meta')));

const plan = `file=out.pdf
p=1,1,0
p=1,2,90
p=2,1,0,0,0,300,400,300,400
b=400,300,220000
`;
rc = build(plan);
const outBytes = readVec('out');
const meta = dec.decode(readVec('meta'));
console.log('build rc', rc, 'out', outBytes.length, 'meta', meta, 'err', dec.decode(readVec('err')));
const magic = dec.decode(outBytes.slice(0, 8));
console.log('magic', JSON.stringify(magic));
fs.writeFileSync('/tmp/bloodtest/wasm_out.pdf', outBytes);

// split to zip
rc = build(`file=a.pdf\np=1,1,0\nfile=b.pdf\np=1,2,0\n`);
const zipBytes = readVec('out');
console.log('zip rc', rc, 'size', zipBytes.length, 'sig', zipBytes[0], zipBytes[1]);
fs.writeFileSync('/tmp/bloodtest/wasm_out.zip', zipBytes);

// error path
rc = build(`file=x.pdf\np=9,99,0\n`);
console.log('bad plan rc', rc, 'err:', dec.decode(readVec('err')));

// free
console.log('free', e.bd_session_free(sess));
