// BloodyDocs wasm binding. One module instance, one session, synchronous calls.
// All heavy lifting lives in Blood (core/*.blood compiled to bloodydocs.wasm).

const ABI = 0x42440001;

export class Engine {
  constructor(exports) {
    this.e = exports;
    this.mem = exports.memory;
    this.ready = (exports.bd_abi() >>> 0) === ABI;
    this.session = exports.bd_session_new();
    this.enc = new TextEncoder();
    this.dec = new TextDecoder('utf-8');
  }

  static async load(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`engine fetch ${res.status}`);
    const mod = await WebAssembly.compile(await res.arrayBuffer());
    if (WebAssembly.Module.imports(mod).length !== 0) throw new Error('engine has unexpected imports');
    const inst = await WebAssembly.instantiate(mod, {});
    inst.exports.__wasm_call_ctors?.();
    return new Engine(inst.exports);
  }

  _alloc(bytes) {
    const n = bytes.length;
    const p = this.e.blood_alloc(n || 1, 1) >>> 0;
    if (!p && n) throw new Error('out of memory');
    if (n) new Uint8Array(this.mem.buffer, p, n).set(bytes);
    return { p, n };
  }
  _free(a) { if (a.p) this.e.blood_free(a.p, a.n); }

  _read(which) {
    const len = (which === 'out' ? this.e.bd_out_len(this.session)
      : which === 'meta' ? this.e.bd_meta_len(this.session)
      : this.e.bd_err_len(this.session)) >>> 0;
    if (!len) return new Uint8Array(0);
    const p = this.e.blood_alloc(len, 1) >>> 0;
    if (!p) throw new Error('out of memory');
    try {
      const fn = which === 'out' ? this.e.bd_out_copy : which === 'meta' ? this.e.bd_meta_copy : this.e.bd_err_copy;
      const got = fn(this.session, p, len) >>> 0;
      return new Uint8Array(this.mem.buffer, p, got).slice();
    } finally { this.e.blood_free(p, len); }
  }
  _text(which) { return this.dec.decode(this._read(which)); }

  /** Load one file. Returns 1-based index of the PDF or image, or 0 with err set. */
  load(name, bytes) {
    const a = this._alloc(this.enc.encode(name));
    const b = this._alloc(bytes);
    try {
      const idx = this.e.bd_load(this.session, a.p, a.n, b.p, b.n) >>> 0;
      if (idx === 0xFFFFFFFE) throw new Error('session is gone');
      if (idx === 0) return { ok: false, index: 0, error: this._text('err') };
      return { ok: true, index: idx };
    } finally { this._free(a); this._free(b); }
  }

  list() {
    const rc = this.e.bd_list(this.session) >>> 0;
    if (rc !== 0) return { docs: [], imgs: [] };
    return JSON.parse(this._text('out'));
  }

  inspect(docIndex) {
    const rc = this.e.bd_inspect(this.session, docIndex) >>> 0;
    if (rc !== 0) return { ok: false, error: this._text('err') };
    return { ok: true, info: JSON.parse(this._text('out')) };
  }

  text(docIndex) {
    const rc = this.e.bd_text(this.session, docIndex) >>> 0;
    if (rc !== 0) return { ok: false, error: this._text('err') };
    const bytes = this._read('out');
    const meta = JSON.parse(this._text('meta'));
    return { ok: true, bytes, text: this.dec.decode(bytes), meta };
  }

  /** Build from a plan string. Returns { ok, bytes, meta } or { ok:false, error }. */
  build(plan) {
    const a = this._alloc(this.enc.encode(plan));
    let rc;
    try { rc = this.e.bd_build(this.session, a.p, a.n) >>> 0; }
    finally { this._free(a); }
    if (rc === 0xFFFFFFFE) throw new Error('session is gone');
    if (rc !== 0) return { ok: false, error: this._text('err') };
    const bytes = this._read('out');
    const meta = JSON.parse(this._text('meta'));
    return { ok: true, bytes, meta };
  }

  reset() {
    if (this.session) { try { this.e.bd_session_free(this.session); } catch { /* ignore */ } }
    this.session = this.e.bd_session_new();
  }
}
