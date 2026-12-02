// Encrypts the GitHub token with a password into public/vault.json. Run: node scripts/make-vault.mjs
import { webcrypto as crypto } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import readline from 'node:readline'

const ask = (q) => new Promise((res) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  rl._writeToOutput = (s) => { if (s.includes(q)) process.stdout.write(q) }
  rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); res(a.trim()) })
})
const token = await ask('GitHub-токен (github_pat_…): ')
if (!/^(github_pat_|ghp_)/.test(token)) { console.log('Это не похоже на токен GitHub.'); process.exit(1) }
const r = await fetch('https://api.github.com/repos/titan902020/money-clone-data', { headers: { Authorization: 'Bearer ' + token } })
if (!r.ok) { console.log('Токен не открывает money-clone-data (код ' + r.status + ').'); process.exit(1) }
const pw = await ask('Новый пароль для входа (12+ символов): ')
if (pw.length < 12) { console.log('Слишком короткий пароль.'); process.exit(1) }
if (pw !== await ask('Пароль ещё раз: ')) { console.log('Пароли не совпадают.'); process.exit(1) }
const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), it = 600000
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey'])
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: it, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(token)))
const b = (u) => Buffer.from(u).toString('base64')
writeFileSync(new URL('../public/vault.json', import.meta.url), JSON.stringify({ v: 1, it, salt: b(salt), iv: b(iv), ct: b(ct) }) + '\n')
console.log('Готово: public/vault.json создан. Скажи Claude «готово».')
