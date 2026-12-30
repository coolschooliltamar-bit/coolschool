Text recognition on the device (no network): used only by `js/wa-screen.js` to read WhatsApp group names from a screenshot.
- `tesseract.esm.min.js`, `worker.min.js` – tesseract.js 5 (Apache-2.0); `tesseract-core-simd-lstm.wasm.js` – tesseract.js-core 5 (Apache-2.0)
- `heb.traineddata`, `eng.traineddata` – tessdata 4.0.0_best_int from @tesseract.js-data (Apache-2.0 models), unpacked: Android's build tools change `.gz` files
