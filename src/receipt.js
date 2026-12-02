// Receipt photo helpers: downscale to a small JPEG and (optionally) read the total with free on-device OCR (Tesseract.js).
// Receipts are mostly tall narrow paper: fit the WIDTH (text stays readable), cap the height,
// convert to grayscale with a contrast stretch, save as a small JPEG (~40–120 KB).
export function shrink(file, w = 760, maxH = 2600, q = 0.55) {
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file)
    img.onload = () => {
      const k = Math.min(1, w / img.width, maxH / img.height), c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u)
      const d = g.getImageData(0, 0, c.width, c.height), p = d.data, hist = new Uint32Array(256)
      for (let i = 0; i < p.length; i += 4) { const y = (p[i] * 77 + p[i + 1] * 150 + p[i + 2] * 29) >> 8; p[i] = y; hist[y]++ }
      // stretch so the darkest 1% becomes black and the brightest 1% white
      const n = p.length / 4; let lo = 0, hi = 255, acc = 0
      while (lo < 255 && (acc += hist[lo]) < n * 0.01) lo++
      acc = 0; while (hi > 0 && (acc += hist[hi]) < n * 0.01) hi--
      const sc = 255 / Math.max(1, hi - lo)
      for (let i = 0; i < p.length; i += 4) { const y = Math.max(0, Math.min(255, (p[i] - lo) * sc)); p[i] = p[i + 1] = p[i + 2] = y }
      g.putImageData(d, 0, 0)
      res(c.toDataURL('image/jpeg', q))
    }
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('image')) }
    img.src = u
  })
}
let loading
const loadT = () => loading || (loading = new Promise((res, rej) => {
  if (window.Tesseract) return res(window.Tesseract)
  const s = document.createElement('script')
  s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'
  s.onload = () => res(window.Tesseract); s.onerror = () => { loading = null; rej(new Error('ocr-load')) }
  document.head.appendChild(s)
}))
const num = (x) => { const n = parseFloat(String(x).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0 }
// Pull the total out of recognised receipt text: prefer the number on an "ИТОГО / TOTAL / К ОПЛАТЕ" line, else the biggest decimal.
export function findTotal(text) {
  const lines = text.split(/\n/), re = /(\d[\d\s]*[.,]\d{2})(?!\d)/g
  const keys = /(итого|total|к оплате|сумма|de plata|plata|achitat)/i
  let best = 0
  for (const l of lines) if (keys.test(l)) { const m = [...l.matchAll(re)].map((x) => num(x[1])); if (m.length) best = Math.max(best, m[m.length - 1]) }
  if (best) return best
  const all = [...text.matchAll(re)].map((x) => num(x[1])).filter((n) => n < 100000)
  return all.length ? Math.max(...all) : 0
}
export async function ocr(dataUrl) {
  const T = await loadT()
  const { data } = await T.recognize(dataUrl, 'rus+eng')
  return { text: data.text, total: findTotal(data.text) }
}
