// Shared storage: a private GitHub repo holds data.json. Token lives only in this browser.
const REPO = 'titan902020/money-clone-data', FILE = 'data.json'
const url = `https://api.github.com/repos/${REPO}/contents/${FILE}`
const TK = 'mc-gh'
export const getToken = () => { try { return localStorage.getItem(TK) } catch { return null } }
export const setToken = (t) => localStorage.setItem(TK, t)
export const clearToken = () => localStorage.removeItem(TK)
const hdr = (t) => ({ Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json' })
const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o, null, 1))))
const dec = (b) => JSON.parse(decodeURIComponent(escape(atob(b.replace(/\n/g, '')))))
const fail = (r) => Object.assign(new Error('GitHub ' + r.status), { status: r.status })

export async function pull(token) {
  const r = await fetch(url + '?t=' + Date.now(), { headers: hdr(token), cache: 'no-store' })
  if (r.status === 404) return null
  if (!r.ok) throw fail(r)
  const j = await r.json()
  return { sha: j.sha, data: dec(j.content) }
}
export async function push(token, data, sha) {
  const r = await fetch(url, { method: 'PUT', headers: hdr(token), body: JSON.stringify({ message: 'sync', content: enc(data), ...(sha ? { sha } : {}) }) })
  if (!r.ok) throw fail(r)
  return (await r.json()).content.sha
}

// Receipt photos: one small JPEG per transaction in receipts/<id>.jpg of the same private repo.
// Plus receipts/<id>.txt with the recognised text, so reports can analyse receipts without reading photos.
const rurl = (id, ext = 'jpg') => `https://api.github.com/repos/${REPO}/contents/receipts/${id}.${ext}`
async function putFile(token, u, b64) {
  let sha
  const g = await fetch(u + '?t=' + Date.now(), { headers: hdr(token), cache: 'no-store' })
  if (g.ok) sha = (await g.json()).sha
  const r = await fetch(u, { method: 'PUT', headers: hdr(token), body: JSON.stringify({ message: 'receipt', content: b64, ...(sha ? { sha } : {}) }) })
  if (!r.ok) throw fail(r)
}
export const putReceipt = (token, id, dataUrl) => putFile(token, rurl(id), dataUrl.split(',')[1])
export const putReceiptText = (token, id, text) => putFile(token, rurl(id, 'txt'), btoa(unescape(encodeURIComponent(text))))
export async function getReceipt(token, id) {
  const r = await fetch(rurl(id) + '?t=' + Date.now(), { headers: { ...hdr(token), Accept: 'application/vnd.github.raw+json' }, cache: 'no-store' })
  if (!r.ok) throw fail(r)
  return URL.createObjectURL(await r.blob())
}

// Reports (PDF files): reports/<name>.pdf in the same private repo.
const pbase = `https://api.github.com/repos/${REPO}/contents/reports`
const purl = (n) => `${pbase}/${encodeURIComponent(n)}`
export async function listReports(token) {
  const r = await fetch(pbase + '?t=' + Date.now(), { headers: hdr(token), cache: 'no-store' })
  if (r.status === 404) return []
  if (!r.ok) throw fail(r)
  return (await r.json()).filter((f) => /\.pdf$/i.test(f.name)).map((f) => ({ name: f.name, size: f.size }))
}
export async function putReport(token, file) {
  const b64 = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(file) })
  await putFile(token, purl(file.name), b64)
}
export async function getReport(token, name) {
  const r = await fetch(purl(name) + '?t=' + Date.now(), { headers: { ...hdr(token), Accept: 'application/vnd.github.raw+json' }, cache: 'no-store' })
  if (!r.ok) throw fail(r)
  return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'application/pdf' }))
}
export async function delReport(token, name) {
  const g = await fetch(purl(name) + '?t=' + Date.now(), { headers: hdr(token), cache: 'no-store' })
  if (!g.ok) throw fail(g)
  const r = await fetch(purl(name), { method: 'DELETE', headers: hdr(token), body: JSON.stringify({ message: 'delete report', sha: (await g.json()).sha }) })
  if (!r.ok) throw fail(r)
}
