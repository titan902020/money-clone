// Receipt photo helpers: downscale to a small JPEG and (optionally) read the total with free on-device OCR (Tesseract.js).
export function shrink(file, max = 1100, q = 0.62) {
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file)
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u)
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
