// One file kept as parts: GitHub refuses files over 100 MB, and the Windows app is bigger than that.
// The parts are downloaded in order, joined and checked (size + SHA-256), and only a whole, exact file is saved.
export async function downloadParts({ name, size, sha256, parts }, onProgress = () => {}, signal) {
  const buf = new Uint8Array(size); let at = 0;
  for (const url of parts) {
    const res = await fetch(url, { signal });
    if (!res.ok || !res.body) throw new Error(`part ${res.status}`);
    const rd = res.body.getReader();
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      if (at + value.length > size) { rd.cancel().catch(() => {}); throw new Error('too long'); }
      buf.set(value, at); at += value.length; onProgress(at / size);
    }
  }
  if (at !== size) throw new Error('too short');
  const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
  if (sum !== sha256) throw new Error('checksum');
  const href = URL.createObjectURL(new Blob([buf], { type: 'application/octet-stream' }));
  const a = document.createElement('a'); a.href = href; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
}
