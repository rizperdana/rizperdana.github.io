# BloodyDocs

Browser PDF workbench built on the [Blood](https://blood-lang.org) language. The engine is pure Blood compiled to WebAssembly; files never leave the tab.

Live: https://rizperdana.github.io/bloodydocs/

## What it does

- Merge pages from several PDFs and images, split by page, reorder
- Rotate, crop margins, fit to A4 / Letter / custom size, stretch or letterbox
- Compress streams (re-deflate at level 9), blank pages, image to PDF
- Extract the raw text layer
- One PDF output, or one PDF per page in a ZIP

Limits follow the `pkg/pdf` bounds: 512 MB input, PDF 1.4–1.7, no encrypted files, raw text layer only.

## Layout

```
core/        Blood library (caps: []), compiled to wasm
  util.blood      number/JSON/name helpers
  geom.blood      page boxes and rotation
  builder.blood   PDF 1.7 writer with per-page geometry plans
  ops.blood       session, plan parser, bd_* exports
  types.blood     DocEntry / ImgEntry
cli/         native dev harness (same session API)
web/         static site served by GitHub Pages
dist/        built bloodydocs.wasm
```

## Build

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood check
blood test
blood build bloodydocs.root -o dist/bloodydocs.wasm --emit cdylib --target wasm32-unknown-unknown
cp dist/bloodydocs.wasm web/bloodydocs.wasm
```

Dependencies: `pdf`, `zip`, `image` from Blood v0.0.23.

## Plan format

`bd_build` takes a line-oriented plan:

```
compress=2            # 0 copy, 1 deflate unfiltered, 2 recompress FlateDecode
bg=FFFFFF
file=out.pdf          # next page lines go into this output (1 file → PDF, >1 → ZIP)
p=doc,page,rot,cx0,cy0,cx1,cy1,outW,outH,stretch,dropAnnots   # 1-based doc/page
b=width,height,RRGGBB  # blank page
i=img,w,h,stretch,pad  # image page
```

## Test

```sh
node test_wasm.mjs   # wasm ABI smoke test in Node
node test_ui.mjs     # browser flow (puppeteer-core, local Chromium)
```
