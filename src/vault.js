// Password unlock: vault.json holds the GitHub token encrypted with AES-256-GCM,
// key from PBKDF2-SHA256 (600k iterations). Made by scripts/make-vault.mjs.
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
export async function loadVault() {
  try { const r = await fetch('vault.json?t=' + Date.now(), { cache: 'no-store' }); return r.ok ? await r.json() : null } catch { return null }
}
export async function openVault(v, password) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(v.salt), iterations: v.it, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt'])
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(v.iv) }, key, b64(v.ct))
  return new TextDecoder().decode(pt)
}
