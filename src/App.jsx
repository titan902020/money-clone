import React, { useEffect, useMemo, useRef, useState } from 'react'
import Ico, { ICONS, ICON_LABELS } from './icons.jsx'
import { loadVault, openVault } from './vault.js'
import { FileText, Tag, Copy, CalendarDays, Clock, Pencil, Trash2, Sun, X, Camera, Check, Bell, LayoutGrid, Sparkles, Target, CreditCard, Repeat, Upload, Settings as SettingsIcon, Cloud, CloudOff, Lock, Moon, Unplug, RotateCcw, PiggyBank, Search, SlidersHorizontal, Plus, ChevronDown, ArrowLeftRight, ArrowDownRight, ArrowUpRight, Landmark, ReceiptText, Menu as MenuIcon, ChevronRight, ChevronLeft, BarChart3, PieChart } from 'lucide-react'
import { seed } from './seed.js'
import { pull, push, getToken, setToken, clearToken, putReceipt, putReceiptText, getReceipt, listReports, putReport, getReport, delReport } from './sync.js'
import { shrink, ocr } from './receipt.js'
import { hashPw, randHex, fmt, uid, hm, evalExpr, press, periodRange, shiftAnchor, periodLabel, toCSV, startOfDay, CURRENCIES, SYM, pad } from './util.js'

const CACHE = 'mc-cache', SESS = 'mc-sess'
const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE)) } catch { return null } }
const sessOf = (a) => (a?.hash ? 'ok-' + a.hash.slice(0, 24) : '')
const isTr = (s, t) => /^транзит/i.test(s.categories.find((x) => x.id === t.categoryId)?.name || '')
const NEED = /^(продукты|дом|usm|транспорт|связь|аптека|здоровье|бензин|машина|кредит|налог|переводы|коммунал)/i
const bucketOf = (s, c) => (s.buckets || {})[c.id] || (NEED.test(c.name) ? 'need' : 'want')
const withTransit = (d) => { const cs = [...(d.categories || [])]; for (const type of ['expense', 'income']) if (!cs.some((c) => c.name === 'Транзит' && c.type === type)) cs.push({ id: 'tr-' + type, name: 'Транзит', icon: '🔁', color: '#9e9e9e', type }); return cs }
// Imported/added-without-time operations sit at exactly 12:00:00.000 → mark them so the UI shows «--:--».
const noon = (ts) => { const d = new Date(ts); return d.getHours() === 12 && !d.getMinutes() && !d.getSeconds() && !d.getMilliseconds() }
const tm = (t) => t.noTime ? '--:--' : hm(t.ts)
const migrate = (d) => { const b = seed(); return { ...b, ...d, transactions: (d.transactions || []).map((t) => t.noTime === undefined && noon(t.ts) ? { ...t, noTime: true } : t), categories: withTransit(d), accounts: (d.accounts || b.accounts).map((a) => ({ ...a, archived: !!a.archived })), rates: { ...b.rates, ...(d.rates || {}), MDL: 1 }, theme: d.theme || b.theme } }

function applyRecurring(s) {
  const now = new Date(); const cur = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
  let added = [], changed = false
  const recurring = s.recurring.map((r) => {
    let last = r.lastRun || cur.replace(/-\d+$/, (m) => '-' + pad(+m.slice(1) - 1))
    let [y, m] = last.split('-').map(Number); let lr = r.lastRun
    for (;;) {
      m++; if (m > 12) { m = 1; y++ }
      const key = `${y}-${pad(m)}`; if (key > cur) break
      const d = new Date(y, m - 1, Math.min(r.day, 28), 9, 0)
      if (key === cur && d > now) break
      added.push({ id: uid(), type: r.type, accountId: r.accountId, categoryId: r.categoryId, amount: r.amount, ts: d.getTime(), note: 'Автоплатёж: ' + (r.note || '') })
      lr = key; changed = true
    }
    return { ...r, lastRun: lr || cur }
  })
  return changed ? { ...s, recurring, transactions: [...s.transactions, ...added] } : s
}

function Main({ s, setS, sync, onLogout, onDisconnect }) {
  const [route, setRoute] = useState('expense')
  const [modal, setModal] = useState(null)
  const [edit, setEdit] = useState(null)
  const dirRef = useRef('r')
  const prevRoute = useRef('expense')
  const up = (patch) => setS((p) => ({ ...p, ...(typeof patch === 'function' ? patch(p) : patch), updatedAt: Date.now() }))
  const updateRates = async (force) => {
    try {
      const j = await (await fetch('./rates.json?t=' + Date.now(), { cache: 'no-store' })).json()
      if (force || j.date !== s.ratesDate) up((p) => ({ rates: { ...p.rates, ...j.rates, MDL: 1 }, ratesDate: j.date }))
      return j.date
    } catch { return null }
  }
  useEffect(() => { updateRates(false) }, [])
  const openEdit = (id) => { setEdit({ id, back: route }); setRoute('edit') }
  const cycleTheme = () => { const o = ['dark', 'black', 'light']; up({ theme: o[(o.indexOf(s.theme) + 1) % o.length] }) }
  const ctx = { s, up, setRoute, setModal, edit, openEdit, cycleTheme, sync, onLogout, onDisconnect, updateRates }
  const ORD = ['expense', 'income', 'accounts', 'feed', 'menu']
  const depth = (r) => (ORD.includes(r) ? 0 : 1)
  if (prevRoute.current !== route) {
    const a = prevRoute.current, b = route
    dirRef.current = depth(a) !== depth(b) ? (depth(b) > depth(a) ? 'r' : 'l') : (ORD.indexOf(b) >= ORD.indexOf(a) ? 'r' : 'l')
    if (b === 'report') dirRef.current = 'up'
    else if (a === 'report') dirRef.current = 'dn'
    prevRoute.current = b
  }
  const main = ['expense', 'income', 'accounts', 'feed', 'menu'].includes(route)
  return (
    <div className="phone">
      <div className={'scr ' + dirRef.current} key={route}>
      {route === 'expense' && <Entry key="e" ctx={ctx} type="expense" />}
      {route === 'income' && <Entry key="i" ctx={ctx} type="income" />}
      {route === 'report' && <Report ctx={ctx} />}
      {route === 'menu' && <Menu ctx={ctx} />}
      {route === 'accounts' && <Accounts ctx={ctx} />}
      {route === 'feed' && <Feed ctx={ctx} />}
      {route === 'edit' && <Edit ctx={ctx} />}
      {route === 'cats' && <Cats ctx={ctx} />}
      {route === 'bulk' && <Bulk ctx={ctx} />}
      {route === 'reports' && <Reports ctx={ctx} />}
      {route === 'loans' && <Loans ctx={ctx} />}
      {route === 'recurring' && <Recurring ctx={ctx} />}
      {route === 'settings' && <Settings ctx={ctx} />}
      {route === 'week' && <Week ctx={ctx} />}
      {route === 'rule' && <Rule ctx={ctx} />}
      </div>
      {main && (
        <nav className="tabs">
          {[['expense', ArrowDownRight, 'Расходы'], ['income', ArrowUpRight, 'Доходы'], ['accounts', Landmark, 'Счета'], ['feed', ReceiptText, 'Лента'], ['menu', MenuIcon, 'Меню']].map(([k, I, l]) => (
            <button key={k} className={route === k ? 'on' : ''} onClick={() => setRoute(k)}><span key={route === k ? 'a' : 'b'}><I size={24} strokeWidth={route === k ? 2.2 : 1.75} /></span>{l}</button>
          ))}
        </nav>
      )}
      {modal && <FormModal {...modal} onClose={() => setModal(null)} />}
    </div>
  )
}

const PALETTE = ['#ff8a2a', '#3d9bff', '#a56bd8', '#2fae6b', '#ffb454', '#e0457b', '#2f55e0', '#8e9aa8', '#f0c987', '#3ecf8e', '#ff6b6b', '#26a6b8']

function Header({ title, back, backLabel = 'Меню', ctx, left, right }) {
  return (
    <header className="hdr">
      <div className="hl">{back ? <button className="lnk" onClick={() => ctx.setRoute(back)}>‹ {backLabel}</button> : left}</div>
      <h1>{title}</h1>
      <div className="hr">{right}</div>
    </header>
  )
}

function balances(s) {
  const b = Object.fromEntries(s.accounts.map((a) => [a.id, a.initial || 0]))
  s.transactions.forEach((t) => {
    if (t.type === 'transfer') {
      if (b[t.fromAccountId] !== undefined) b[t.fromAccountId] -= t.amount
      if (b[t.toAccountId] !== undefined) b[t.toAccountId] += t.toAmount ?? t.amount
      return
    }
    if (b[t.accountId] !== undefined) b[t.accountId] += t.type === 'income' ? t.amount : -t.amount })
  return b
}
const toBase = (s, amt, cur) => amt * (s.rates[cur] || 1)
const MDL = 'MDL'

// Number that rolls from its previous value to the new one.
function Count({ v, cur }) {
  const [x, setX] = useState(v), prev = useRef(v)
  useEffect(() => {
    const a = prev.current, b = v; prev.current = v
    if (a === b || a == null || document.hidden) { setX(b); return }
    let raf, t0 = performance.now()
    const step = (now) => { const k = Math.min(1, (now - t0) / 600), e = 1 - Math.pow(1 - k, 3); setX(a + (b - a) * e); if (k < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf)
  }, [v])
  return <>{fmt(x, cur)}</>
}

function Entry({ ctx, type }) {
  const { s, up, setModal, openEdit } = ctx
  const act = s.accounts.filter((a) => !a.archived)
  const [acc, setAcc] = useState(act[0]?.id)
  const [expr, setExpr] = useState('')
  const [sheet, setSheet] = useState(null) // 'all' | 'search'
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(null)
  const [fresh, setFresh] = useState(null), [done, setDone] = useState(0)
  const [rst, setRst] = useState(null), [view, setView] = useState(null)
  // Attach a photo (camera or gallery) to an existing operation: compress, upload, then OCR text.
  const addRcp = async (t, e) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return
    const say = (msg) => setRst({ id: t.id, msg })
    say('Загружаю чек…')
    try {
      const img = await shrink(f); await putReceipt(getToken(), t.id, img)
      up((p) => ({ transactions: p.transactions.map((x) => x.id === t.id ? { ...x, receipt: true } : x) }))
      setView((v) => v && v.id === t.id ? { ...v, src: img } : v); say('Чек сохранён')
      ocr(img).then((r) => putReceiptText(getToken(), t.id, r.text)).catch(() => {})
    } catch { say('Не удалось сохранить чек (нужен интернет)') }
  }
  const showRcp = (t) => { setView({ id: t.id, t, src: null }); getReceipt(getToken(), t.id).then((src) => setView((v) => v && v.id === t.id ? { ...v, src } : v)).catch(() => setView((v) => v && { ...v, err: true })) }
  const [rcp, setRcp] = useState(null), [scan, setScan] = useState(''), rtxt = useRef('')
  const inp = useRef(null), pull = useRef(null)
  const bal = useMemo(() => balances(s), [s])
  const total = evalExpr(expr)
  const accSel = s.accounts.find((a) => a.id === acc && !a.archived) || act[0]
  const cats = s.categories.filter((c) => c.type === type)
  const freq = useMemo(() => {
    const n = {}; s.transactions.forEach((t) => { if (t.type === type) n[t.categoryId] = (n[t.categoryId] || 0) + 1 })
    return [...cats].sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0))
  }, [s.transactions, s.categories, type])
  const save = (catId) => {
    if (!total || !accSel) return
    const id = uid()
    up((p) => ({ transactions: [...p.transactions, { id, type, accountId: accSel.id, categoryId: catId, amount: total, ts: Date.now(), note: '', ...(rcp ? { receipt: true } : {}) }] }))
    if (rcp) putReceipt(getToken(), id, rcp).then(() => rtxt.current && putReceiptText(getToken(), id, rtxt.current)).catch(() => alert('Чек не загрузился, операция сохранена. Прикрепите чек позже в «Изменить».'))
    setExpr(''); setSheet(null); setQ(''); setRcp(null); setFresh(id); setDone((n) => n + 1)
    navigator.vibrate?.(12)
  }
  const addCat = () => setModal({
    title: 'Новая категория',
    fields: [{ key: 'name', label: 'Название' }, { key: 'icon', label: 'Иконка', options: ICONS, labels: ICON_LABELS, def: '🛒' }],
    onSubmit: (v) => { if (v.name) up((p) => ({ categories: [...p.categories, { id: uid(), name: v.name, icon: v.icon || '🛒', color: PALETTE[p.categories.length % PALETTE.length], type }] })) },
  })
  const today = startOfDay(new Date()).getTime()
  const dayItems = (k) => s.transactions.filter((t) => t.type === type && startOfDay(t.ts).getTime() === k).sort((a, b) => b.ts - a.ts)
  const accOf = (id) => s.accounts.find((a) => a.id === id)
  const catOf = (id) => s.categories.find((c) => c.id === id)
  const onInput = (e) => setExpr(e.target.value.replace(/,/g, '.').replace(/\*/g, '×').replace(/\//g, '÷').replace(/[^0-9.+\-−×÷]/g, ''))
  const monthDays = useMemo(() => {
    const from = today - 29 * 864e5, set = new Set()
    s.transactions.forEach((t) => { if (t.type === type && t.ts >= from && t.ts < today) set.add(startOfDay(t.ts).getTime()) })
    return [...set].sort((a, b) => b - a)
  }, [s.transactions, type, today])
  const monthSum = s.transactions.filter((t) => t.type === type && t.ts >= today - 29 * 864e5 && !(catOf(t.categoryId)?.name || '').startsWith('Транзит')).reduce((x, t) => x + t.amount, 0)
  const day = (k, label) => {
    const items = dayItems(k), sum = items.reduce((x, t) => x + t.amount, 0)
    return (
      <React.Fragment key={k}>
        <div className="dayhdr">{label} · <b>{fmt(sum, MDL)}</b></div>
        {items.map((t, i) => {
          const c = catOf(t.categoryId), a = accOf(t.accountId), isOpen = open === t.id
          return (
            <div key={t.id} className={'row opr' + (t.id === fresh ? ' fresh' : '')} style={{ '--i': i }} onClick={() => (isOpen ? openEdit(t.id) : setOpen(t.id))}>
              <span className="ic" style={{ '--cc': c?.color }}><Ico icon={c?.icon} size={20} /></span>
              <div className="mid"><div>{c?.name}</div>{isOpen ? <span className="chip">{a?.name}</span> : <small>{a?.name}{t.note && <u> {t.note}</u>}</small>}
                {isOpen && rst?.id === t.id && <small className="rst">{rst.msg}</small>}
              </div>
              <div className="rt"><b className={type}>{fmt(t.amount, a?.currency)}</b><small>{tm(t)}</small></div>
              {isOpen && <div className="acts" onClick={(e) => e.stopPropagation()}>
                <button className="ed" onClick={() => openEdit(t.id)}><Pencil size={18} /> Изменить</button>
                {t.receipt
                  ? <button className="rc" onClick={() => showRcp(t)}><ReceiptText size={18} /> Чек</button>
                  : <label className="rc"><ReceiptText size={18} /> Чек<input type="file" accept="image/*" hidden onChange={(e) => addRcp(t, e)} /></label>}
                <button className="del" onClick={() => confirm('Удалить операцию?') && up((p) => ({ transactions: p.transactions.filter((x) => x.id !== t.id) }))}><Trash2 size={18} /> Удалить</button>
              </div>}
            </div>
          )
        })}
        {!items.length && <p className="empty">Нет операций</p>}
      </React.Fragment>
    )
  }
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return
    setScan('Читаю чек…')
    try {
      const img = await shrink(f); setRcp(img); rtxt.current = ''
      try { const r = await ocr(img); rtxt.current = r.text; if (r.total) { setExpr(String(r.total)); setScan(`Чек: найдена сумма ${r.total}. Проверьте и выберите категорию.`) } else setScan('Чек прикреплён, сумму не нашёл: введите вручную.') }
      catch { setScan('Чек прикреплён. Распознать сумму не вышло (нужен интернет): введите вручную.') }
    } catch { setScan('Не удалось открыть фото') }
  }
  const hour = new Date().getHours(), remH = s.remindHour ?? 20
  const noToday = !s.transactions.some((t) => t.type !== 'transfer' && !/^Автоплатёж/.test(t.note || '') && t.ts >= today)
  const isMon = new Date().getDay() === 1
  const word = type === 'expense' ? 'Потрачено' : 'Получено'
  const tiles = total ? freq.slice(0, 6) : []
  const found = freq.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <>
      <Header title={type === 'expense' ? 'Расходы' : 'Доходы'} ctx={ctx} left={<button className="lnk" onClick={() => ctx.cycleTheme()} title="Тема"><Sun size={22} /></button>} right={<button className="lnk" onClick={() => ctx.setRoute('report')} title="Отчёт"><PieChart size={22} /></button>} />
      <div className="scroll entry"
        onTouchStart={(e) => { pull.current = e.currentTarget.scrollTop <= 0 ? e.touches[0].clientY : null }}
        onTouchEnd={(e) => { const y0 = pull.current; pull.current = null; if (y0 != null && e.changedTouches[0].clientY - y0 > 60) inp.current?.focus() }}>
        <div className="amtcap">Сумма{accSel ? ' · ' + accSel.currency : ''}</div>
        <div className={'amt ' + type}>
          <input ref={inp} value={expr} onChange={onInput} placeholder="0" inputMode="decimal" enterKeyHint="done" />
          {expr && <button onClick={() => setExpr('')} aria-label="Очистить"><X size={20} /></button>}
        </div>
        <div className="scanrow"><label className="scanbtn"><Camera size={18} /> Чек<input type="file" accept="image/*" onChange={pick} hidden /></label>{rcp && <span className="rdy"><Check size={16} /> фото прикреплено <button className="lnk" onClick={() => { setRcp(null); setScan('') }}><X size={16} /></button></span>}</div>
        {scan && <div className="amtsum">{scan}</div>}
        {remH > 0 && hour >= remH && noToday && !expr && <button className="remind" onClick={() => inp.current?.focus()}><Bell size={18} /> Сегодня ещё нет записей. Внесите траты и доходы</button>}
        {isMon && !expr && <button className="remind wk" onClick={() => ctx.setRoute('week')}><BarChart3 size={18} /> Недельный отчёт готов</button>}
        {/[+\-−×÷]/.test(expr) && total > 0 && <div className="amtsum">= {fmt(total, accSel?.currency)}</div>}
        <div className="tiles">
          {act.map((a) => (
            <button key={a.id} className={'tile' + (a.id === accSel?.id ? ' on' : '')} onClick={() => setAcc(a.id)}>
              <span>{a.name}</span><b><Count v={bal[a.id]} cur={a.currency} /></b>
            </button>
          ))}
        </div>
        {total > 0 && (
          <div className="cgrid4">
            {tiles.map((c, i) => <button key={c.id} style={{ '--i': i }} onClick={() => save(c.id)}><span style={{ '--cc': c.color }}><Ico icon={c.icon} size={24} /></span>{c.name}</button>)}
            <button style={{ '--i': 6 }} onClick={() => setSheet('all')}><span className="nt"><LayoutGrid size={22} /></span>Все</button>
            <button style={{ '--i': 7 }} onClick={() => { setQ(''); setSheet('search') }}><span className="nt"><Search size={22} /></span>Поиск</button>
          </div>
        )}
        <div className="dayhdr month">За 30 дней · <b>{fmt(monthSum, MDL)}</b></div>
        {day(today, `${word} сегодня`)}
        {monthDays.map((k) => day(k, k === today - 864e5 ? `${word} вчера` : new Date(k).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' })))}
        <button className="histlink" onClick={() => ctx.setRoute('feed')}>История</button>
      </div>
      {view && (
        <div className="rview" onClick={() => setView(null)}>
          <div onClick={(e) => e.stopPropagation()}>
            {view.src ? <img src={view.src} alt="Чек" /> : <p>{view.err ? 'Не удалось загрузить фото' : 'Загружаю…'}</p>}
            <div className="acts">
              <label className="rc"><Camera size={18} /> Заменить<input type="file" accept="image/*" hidden onChange={(e) => addRcp(view.t, e)} /></label>
              <button onClick={() => setView(null)}><X size={18} /> Закрыть</button>
            </div>
          </div>
        </div>
      )}
      {done > 0 && <div key={done} className="saved"><Check size={34} strokeWidth={2.6} /></div>}
      {sheet && (
        <div className="sheet" onClick={() => setSheet(null)}>
          <div onClick={(e) => e.stopPropagation()}>
            <h3>{sheet === 'all' ? 'Все категории' : 'Быстрый поиск'} · {fmt(total, accSel?.currency)}</h3>
            {sheet === 'search' && <input className="num qs" autoFocus placeholder="Название категории" value={q} onChange={(e) => setQ(e.target.value)} />}
            <div className="cgrid">
              {(sheet === 'all' ? freq : found).map((c) => <button key={c.id} onClick={() => save(c.id)}><span><Ico icon={c.icon} size={26} /></span>{c.name}</button>)}
              {sheet === 'all' && <button className="add" onClick={addCat}><span>＋</span>Новая</button>}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function Edit({ ctx }) {
  const { s, up, edit, setRoute } = ctx
  const t = s.transactions.find((x) => x.id === edit?.id)
  const back = edit?.back || 'expense'
  const BL = { expense: 'Расходы', income: 'Доходы', feed: 'Лента', accounts: 'Счета' }
  const d0 = t ? new Date(t.ts) : new Date()
  const [v, setV] = useState(() => t ? { acc: t.accountId, from: t.fromAccountId, to: t.toAccountId, cat: t.categoryId, amount: String(t.amount), toAmount: String(t.toAmount ?? ''), date: `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}`, time: t.noTime ? '' : `${pad(d0.getHours())}:${pad(d0.getMinutes())}`, note: t.note || '' } : {})
  useEffect(() => { if (!t) setRoute(back) }, [t])
  const [rimg, setRimg] = useState(null), [rmsg, setRmsg] = useState('')
  useEffect(() => { if (t?.receipt) getReceipt(getToken(), t.id).then(setRimg).catch(() => setRmsg('Не удалось загрузить фото')) }, [t?.id, t?.receipt])
  if (!t) return null
  const isX = t.type === 'transfer'
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value })
  const cats = s.categories.filter((c) => c.type === t.type)
  const accSel = (k) => <select value={v[k]} onChange={set(k)}>{s.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.archived ? ' (архив)' : ''}</option>)}</select>
  const done = () => {
    const amount = +v.amount
    if (!(amount > 0)) return alert('Введите сумму больше 0')
    const ts = new Date(`${v.date}T${v.time || '12:00'}`).getTime() || t.ts, noTime = !v.time
    up((p) => ({ transactions: p.transactions.map((x) => x.id !== t.id ? x : isX
      ? { ...x, fromAccountId: v.from, toAccountId: v.to, amount, toAmount: +v.toAmount > 0 ? +v.toAmount : amount, ts, noTime, note: v.note }
      : { ...x, accountId: v.acc, categoryId: v.cat, amount, ts, noTime, note: v.note }) }))
    setRoute(back)
  }
  const attach = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return
    setRmsg('Загружаю…')
    try {
      const img = await shrink(f); await putReceipt(getToken(), t.id, img); setRimg(img)
      up((p) => ({ transactions: p.transactions.map((x) => x.id === t.id ? { ...x, receipt: true } : x) })); setRmsg('Чек сохранён. Читаю сумму…')
      try { const r = await ocr(img); putReceiptText(getToken(), t.id, r.text).catch(() => {}); setRmsg(r.total ? `Сумма на чеке: ${r.total}` : 'Сумму на чеке не нашёл'); if (r.total && +v.amount !== r.total && confirm(`На чеке ${r.total}. Подставить в сумму?`)) setV((x) => ({ ...x, amount: String(r.total) })) } catch { setRmsg('Чек сохранён. Распознать сумму не вышло') }
    } catch { setRmsg('Не удалось сохранить чек (нужен интернет)') }
  }
  const del = () => confirm('Удалить операцию?') && (up((p) => ({ transactions: p.transactions.filter((x) => x.id !== t.id) })), setRoute(back))
  const [pick, setPick] = useState(false)
  const repeat = () => { const id = uid(); up((p) => ({ transactions: [...p.transactions, { ...t, id, ts: Date.now(), noTime: false, receipt: undefined }] })); setRoute(back) }
  const yest = () => { const d = new Date(`${v.date}T12:00`); d.setDate(d.getDate() - 1); setV({ ...v, date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }) }
  const cat = cats.find((c) => c.id === v.cat), acc = s.accounts.find((a) => a.id === (isX ? v.from : v.acc))
  const chips = (k) => <div className="chips">{s.accounts.filter((a) => !a.archived || a.id === v[k]).map((a) => <button key={a.id} className={'chip' + (v[k] === a.id ? ' on' : '')} onClick={() => setV({ ...v, [k]: a.id })}>{a.name}</button>)}</div>
  return (
    <>
      <Header title="Изменение" ctx={ctx} left={<button className="lnk" onClick={() => setRoute(back)}>‹ {BL[back] || 'Назад'}</button>} right={<button className="lnk" onClick={done}>Готово</button>} />
      <div className="scroll entry edit">
        <div className="ecard ehero">
          <span className="sq big" style={{ '--cc': isX ? '#3D9BFF' : cat?.color }}>{isX ? <ArrowLeftRight size={26} /> : <Ico icon={cat?.icon} size={26} />}</span>
          <div className="eh"><small>{isX ? 'Перевод' : cat?.name} · {acc?.name}</small>
            <div className="eamtw"><i className={t.type}>{t.type === 'expense' ? '−' : t.type === 'income' ? '+' : ''}</i><input className="eamt" type="number" step="any" inputMode="decimal" value={v.amount} onChange={set('amount')} style={{ width: `${Math.max(1, v.amount.length) + 0.3}ch` }} /><em>{acc?.currency}</em></div></div>
        </div>
        {!isX && <div className="ecard">
          <div className="lab">Категория</div>
          <button className="ecat" onClick={() => setPick(!pick)}><span className="sq" style={{ '--cc': cat?.color }}><Ico icon={cat?.icon} size={20} /></span><b>{cat?.name || 'Выберите'}</b><ChevronDown size={18} className={pick ? 'flip' : ''} /></button>
          {pick && <div className="cgrid4 egrid">
            {cats.map((c, i) => <button key={c.id} style={{ '--i': i }} className={c.id === v.cat ? 'on' : ''} onClick={() => { setV({ ...v, cat: c.id }); setPick(false) }}><span style={{ '--cc': c.color }}><Ico icon={c.icon} size={22} /></span>{c.name}</button>)}
            <button onClick={() => setRoute('cats')}><span className="nt"><SlidersHorizontal size={20} /></span>Настроить</button>
          </div>}
        </div>}
        <div className="ecard"><div className="lab">{isX ? 'Откуда' : 'Счёт'}</div>{chips(isX ? 'from' : 'acc')}
          {isX && <><div className="lab" style={{ marginTop: 10 }}>Куда</div>{chips('to')}
            <label className="erow2">Зачислено<input type="number" step="any" inputMode="decimal" value={v.toAmount} onChange={set('toAmount')} /></label></>}
        </div>
        <div className="ecard edt">
          <label className="chip"><CalendarDays size={16} />{v.date ? new Date(`${v.date}T12:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '') : 'Дата'}<input type="date" value={v.date} onChange={set('date')} /></label>
          <label className="chip"><Clock size={16} />{v.time || '—:—'}<input type="time" value={v.time} onChange={set('time')} /></label>
          <button className="chip" onClick={yest}>Вчера</button>
        </div>
        <div className="ecard"><input className="enote" placeholder="Заметка" value={v.note} onChange={set('note')} /></div>
        {(rmsg || rimg) && <div className="ecard ercpt">{rmsg && <small>{rmsg}</small>}{rimg && <a href={rimg} target="_blank" rel="noreferrer"><img src={rimg} alt="Чек" /></a>}</div>}
        <div className="acts eacts">
          {!isX && <label className="rc"><ReceiptText size={18} /> {t.receipt ? 'Заменить' : 'Чек'}<input type="file" accept="image/*" onChange={attach} hidden /></label>}
          {!isX && <button className="ed" onClick={repeat}><Copy size={18} /> Повторить</button>}
          <button className="del" onClick={del}><Trash2 size={18} /> Удалить</button>
        </div>
      </div>
    </>
  )
}

function Bulk({ ctx }) {
  const { s, up } = ctx
  const [items, setItems] = useState([]), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [saving, setSaving] = useState(false)
  const patch = (i, o) => setItems((a) => a.map((x, k) => k === i ? { ...x, ...o } : x))
  const taken = new Set(items.map((x) => x.pick).filter(Boolean))
  const free = (t) => t.type !== 'transfer' && !t.receipt
  const guess = (total, text, mod) => {
    const c = s.transactions.filter((t) => free(t) && Math.abs(t.amount - total) < 0.011)
    if (!c.length) return { cand: [], pick: null }
    const m = text.match(/(\d{2})[./-](\d{2})[./-](\d{2,4})/)
    let ref = mod; if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; const d = new Date(y, +m[2] - 1, +m[1]).getTime(); if (d > 0) ref = d }
    c.sort((a, b) => Math.abs(a.ts - ref) - Math.abs(b.ts - ref))
    return { cand: c.map((t) => t.id), pick: c.length === 1 || m ? c[0].id : null }
  }
  const choose = async (e) => {
    const files = [...(e.target.files || [])]; e.target.value = ''; if (!files.length) return
    const base = items.length, add = files.map((f) => ({ name: f.name, mod: f.lastModified, st: 'wait' }))
    setItems((a) => [...a, ...add]); setBusy(true); setMsg('')
    for (let i = 0; i < files.length; i++) {
      const k = base + i
      patch(k, { st: 'read' })
      try {
        const img = await shrink(files[i]); let r = { text: '', total: 0 }
        try { r = await ocr(img) } catch { patch(k, { img, st: 'noocr' }); continue }
        patch(k, { img, text: r.text, total: r.total, st: 'done' })
      } catch { patch(k, { st: 'bad' }) }
    }
    setBusy(false)
  }
  // match after reading, once per item, avoiding operations already taken by another photo
  useEffect(() => {
    const used = new Set(items.map((x) => x.pick).filter(Boolean)); let ch = false
    const next = items.map((x) => {
      if (x.st !== 'done' || x.matched) return x
      const g = guess(x.total, x.text || '', x.mod); const pick = g.pick && !used.has(g.pick) ? g.pick : null
      if (pick) used.add(pick); ch = true
      return { ...x, matched: true, cand: g.cand, pick }
    })
    if (ch) setItems(next)
  }, [items])
  const ready = items.filter((x) => x.pick)
  const attach = async () => {
    setSaving(true); let ok = 0
    for (let i = 0; i < items.length; i++) {
      const x = items[i]; if (!x.pick || x.saved) continue
      try {
        await putReceipt(getToken(), x.pick, x.img); putReceiptText(getToken(), x.pick, x.text || '').catch(() => {})
        up((p) => ({ transactions: p.transactions.map((t) => t.id === x.pick ? { ...t, receipt: true } : t) })); patch(i, { saved: true }); ok++
      } catch { patch(i, { err: true }) }
    }
    setSaving(false); setMsg(`Прикреплено: ${ok}`)
  }
  const label = (id) => { const t = s.transactions.find((z) => z.id === id); if (!t) return ''; const c = s.categories.find((z) => z.id === t.categoryId); const d = new Date(t.ts); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} · ${c?.name || ''} · ${t.amount}` }
  const stText = (x) => x.saved ? 'Прикреплён' : x.st === 'wait' ? 'В очереди' : x.st === 'read' ? 'Читаю…' : x.st === 'bad' ? 'Не открылось' : x.st === 'noocr' ? 'Нет сети для распознавания' : !x.total ? 'Сумму не нашёл' : !x.cand?.length ? `Сумма ${x.total}: операции нет` : ''
  const nDone = items.filter((x) => x.st !== 'wait' && x.st !== 'read').length
  return (
    <>
      <Header title="Чеки пачкой" back="menu" ctx={ctx} />
      <div className="scroll entry">
        <div className="ecard">
          <label className="bulkpick"><Upload size={22} /><b>Выбрать фото чеков</b><small>Можно сразу много. Сумму читаю на устройстве, подбираю операцию по сумме и дате.</small>
            <input type="file" accept="image/*" multiple onChange={choose} disabled={busy || saving} /></label>
        </div>
        {items.length > 0 && <div className="ecard bulkhead">
          <div><b>{nDone} из {items.length}</b><small> прочитано · найдено {ready.length}</small></div>
          <div className="bar"><i style={{ width: `${items.length ? (nDone / items.length) * 100 : 0}%` }} /></div>
          <button className="bulkgo" disabled={busy || saving || !ready.filter((x) => !x.saved).length} onClick={attach}>{saving ? 'Прикрепляю…' : `Прикрепить ${ready.filter((x) => !x.saved).length}`}</button>
          {msg && <small>{msg}</small>}
        </div>}
        <div className="ecard bulklist">
          {items.map((x, i) => <div key={i} className={'brow' + (x.saved ? ' ok' : '')} style={{ '--i': Math.min(i, 12) }}>
            {x.img ? <img src={x.img} alt="" /> : <span className="bph"><Camera size={18} /></span>}
            <div className="bmid"><b>{x.total ? `${x.total}` : x.name}</b>
              {x.cand?.length ? <select value={x.pick || ''} disabled={x.saved} onChange={(e) => patch(i, { pick: e.target.value || null })}>
                <option value="">Не прикреплять</option>
                {x.cand.map((id) => <option key={id} value={id} disabled={taken.has(id) && x.pick !== id}>{label(id)}</option>)}
              </select> : <small>{stText(x)}</small>}
            </div>
            <span className="bst">{x.saved ? <Check size={18} /> : x.st === 'read' ? '…' : ''}</span>
          </div>)}
        </div>
      </div>
    </>
  )
}

function Reports({ ctx }) {
  const [list, setList] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const load = () => listReports(getToken()).then((l) => setList(l.sort((a, b) => b.name.localeCompare(a.name)))).catch(() => { setList([]); setErr('Не удалось загрузить список (нужен интернет)') })
  useEffect(() => { load() }, [])
  const openIt = async (n) => {
    const w = window.open('', '_blank')
    try { const u = await getReport(getToken(), n); if (w) w.location.href = u; else location.href = u } catch { w?.close(); setErr('Не удалось открыть файл') }
  }
  const add = async (e) => {
    const fs = [...(e.target.files || [])]; e.target.value = ''; if (!fs.length) return
    setBusy(true); setErr('')
    try { for (const f of fs) await putReport(getToken(), f); await load() } catch { setErr('Не удалось загрузить файл (нужен интернет)') }
    setBusy(false)
  }
  const rm = async (n) => { if (!confirm(`Удалить «${n}»?`)) return; try { await delReport(getToken(), n); load() } catch { setErr('Не удалось удалить') } }
  return (
    <>
      <Header title="Отчёты" back="menu" ctx={ctx} right={<label className="lnk"><Plus size={24} /><input type="file" accept="application/pdf" multiple hidden onChange={add} disabled={busy} /></label>} />
      <div className="scroll entry">
        {err && <div className="ecard"><small>{err}</small></div>}
        {busy && <div className="ecard"><small>Загружаю…</small></div>}
        {list && !list.length && !err && <div className="ecard rempty"><FileText size={28} /><b>Пока нет отчётов</b><small>Нажми «+», чтобы загрузить PDF</small></div>}
        {list?.length > 0 && <div className="ecard bulklist">
          {list.map((f, i) => <div key={f.name} className="brow" style={{ '--i': Math.min(i, 12) }}>
            <button className="rfile" onClick={() => openIt(f.name)}><span className="sq" style={{ '--cc': '#ff6b61' }}><FileText size={20} /></span>
              <span className="bmid"><b>{f.name.replace(/\.pdf$/i, '').replace(/_/g, ' ')}</b><small>{Math.max(1, Math.round(f.size / 1024))} КБ</small></span></button>
            <button className="lnk" onClick={() => rm(f.name)} aria-label="Удалить"><Trash2 size={18} /></button>
          </div>)}
        </div>}
      </div>
    </>
  )
}

function Cats({ ctx }) {
  const { s, up } = ctx
  const [type, setType] = useState('expense'), [ed, setEd] = useState(null), [moveTo, setMoveTo] = useState('')
  const list = s.categories.filter((c) => c.type === type)
  const used = (id) => s.transactions.filter((t) => t.categoryId === id).length
  const open = (c) => { setMoveTo(''); setEd(c ? { ...c } : { id: null, name: '', icon: '🛒', color: PALETTE[s.categories.length % PALETTE.length], type }) }
  const save = () => {
    if (!ed.name.trim()) return alert('Введите название')
    const c = { ...ed, name: ed.name.trim() }
    up((p) => ({ categories: c.id ? p.categories.map((x) => x.id === c.id ? c : x) : [...p.categories, { ...c, id: uid() }] }))
    setEd(null)
  }
  const remove = () => {
    const n = used(ed.id)
    if (n && !moveTo) return alert(`В категории ${n} операций — выберите, куда их перенести`)
    if (!confirm(n ? `Перенести ${n} операций и удалить «${ed.name}»?` : `Удалить «${ed.name}»?`)) return
    up((p) => ({ categories: p.categories.filter((x) => x.id !== ed.id), transactions: n ? p.transactions.map((t) => t.categoryId === ed.id ? { ...t, categoryId: moveTo } : t) : p.transactions }))
    setEd(null)
  }
  return (
    <>
      <Header title="Категории" back="menu" ctx={ctx} right={<button className="lnk" onClick={() => open(null)}><Plus size={24} /></button>} />
      <div className="scroll entry">
        <div className="chips ctabs"><button className={'chip' + (type === 'expense' ? ' on' : '')} onClick={() => setType('expense')}>Расходы</button><button className={'chip' + (type === 'income' ? ' on' : '')} onClick={() => setType('income')}>Доходы</button></div>
        <div className="cgrid4">
          {list.map((c, i) => <button key={c.id} style={{ '--i': i }} onClick={() => open(c)}><span style={{ '--cc': c.color }}><Ico icon={c.icon} size={24} /></span>{c.name}</button>)}
          <button style={{ '--i': list.length }} onClick={() => open(null)}><span className="nt"><Plus size={24} /></span>Новая</button>
        </div>
      </div>
      {ed && (
        <div className="sheet" onClick={() => setEd(null)}>
          <div className="ceditor" onClick={(e) => e.stopPropagation()}>
            <div className="cehead"><span className="sq big" style={{ '--cc': ed.color }}><Ico icon={ed.icon} size={28} /></span>
              <input className="enote" autoFocus={!ed.id} placeholder="Название" value={ed.name} onChange={(e) => setEd({ ...ed, name: e.target.value })} /></div>
            <div className="lab">Цвет</div>
            <div className="cols">{PALETTE.map((c) => <button key={c} className={ed.color === c ? 'on' : ''} style={{ background: c }} onClick={() => setEd({ ...ed, color: c })} />)}</div>
            <div className="lab">Иконка</div>
            <div className="icos">{ICONS.map((k) => <button key={k} className={ed.icon === k ? 'on' : ''} onClick={() => setEd({ ...ed, icon: k })} title={ICON_LABELS[k]}><Ico icon={k} size={22} /></button>)}</div>
            {ed.id && used(ed.id) > 0 && <label className="erow2">Операции при удалении — в<select value={moveTo} onChange={(e) => setMoveTo(e.target.value)}><option value="">выберите…</option>{list.filter((c) => c.id !== ed.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
            <div className="acts">
              <button className="ed" onClick={save}><Check size={18} /> Сохранить</button>
              {ed.id && <button className="del" onClick={remove}><Trash2 size={18} /> Удалить</button>}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function Pie({ data }) {
  const total = data.reduce((a, d) => a + d.v, 0)
  if (!total) return <div className="piee">нет данных</div>
  let a0 = -Math.PI / 2
  const R = 100
  return (
    <svg viewBox="-110 -110 220 220" className="pie">
      {data.length === 1 ? <circle r={R} fill={data[0].color} /> : data.map((d) => {
        const a1 = a0 + (d.v / total) * Math.PI * 2, large = a1 - a0 > Math.PI ? 1 : 0
        const p = `M0 0 L${R * Math.cos(a0)} ${R * Math.sin(a0)} A${R} ${R} 0 ${large} 1 ${R * Math.cos(a1)} ${R * Math.sin(a1)}Z`
        const mid = (a0 + a1) / 2; a0 = a1
        return <g key={d.id}><path d={p} fill={d.color} stroke="var(--bg)" strokeWidth="1.5" />{d.v / total > 0.07 && <text x={R * 0.62 * Math.cos(mid)} y={R * 0.62 * Math.sin(mid)} textAnchor="middle" dominantBaseline="middle" fontSize="11" fill="#222">{d.name}</text>}</g>
      })}
    </svg>
  )
}

function Donut({ data, center, onPrev, onNext }) {
  const total = data.reduce((a, d) => a + d.v, 0), R = 70, C = 2 * Math.PI * R
  let off = 0
  return (
    <div className="donut">
      <button onClick={onPrev}><ChevronLeft size={22} /></button>
      <svg viewBox="-90 -90 180 180" width="190" height="190" style={{ flex: "none" }}>
        <circle r={R} fill="none" stroke="#2a2a2a" strokeWidth="16" />
        {total > 0 && data.map((d) => { const len = (d.v / total) * C, el = <circle key={d.id} r={R} fill="none" stroke={d.color} strokeWidth="16" strokeDasharray={`${Math.max(len - 2, 0.5)} ${C}`} strokeDashoffset={-off} transform="rotate(-90)" />; off += len; return el })}
        <text textAnchor="middle" dominantBaseline="middle" fontSize="15" fill="var(--text)">{center}</text>
      </svg>
      <button onClick={onNext}><ChevronRight size={22} /></button>
    </div>
  )
}

function Bars({ items, sel, onPick }) {
  const max = Math.max(...items.map((i) => i.v), 1)
  return (
    <div className="bars">
      {items.map((i) => (
        <button key={i.key} onClick={() => onPick(i.date)}>
          <div className="col"><div className={sel === i.key ? 'on' : ''} style={{ height: `${Math.max((i.v / max) * 100, 3)}%` }} /></div>
          <small>{i.label}</small>
        </button>
      ))}
    </div>
  )
}

function Report({ ctx }) {
  const { s, up, setModal } = ctx
  const [mode, setMode] = useState('report')
  const [kind, setKind] = useState('month')
  const [anchor, setAnchor] = useState(new Date())
  const [type, setType] = useState('expense')
  const [accF, setAccF] = useState('all')
  const [view, setView] = useState('donut')
  const [openCat, setOpenCat] = useState(null)
  const [bu, setBu] = useState('month')
  const [from, to] = periodRange(kind, anchor)
  const accs = accF === 'all' ? s.accounts.filter((a) => !a.archived) : s.accounts.filter((a) => a.id === accF)
  const accMap = Object.fromEntries(s.accounts.map((a) => [a.id, a]))
  const inP = s.transactions.filter((t) => t.ts >= from && t.ts < to && t.type === type && accs.some((a) => a.id === t.accountId) && !isTr(s, t))
  const by = {}; inP.forEach((t) => { by[t.categoryId] = (by[t.categoryId] || 0) + toBase(s, t.amount, accMap[t.accountId]?.currency) })
  const data = Object.entries(by).map(([id, v]) => { const c = s.categories.find((x) => x.id === id) || {}; return { id, v, name: c.name, icon: c.icon, color: c.color } }).sort((a, b) => b.v - a.v)
  const total = data.reduce((a, d) => a + d.v, 0)
  const sumIn = (f, t) => s.transactions.filter((x) => x.ts >= f && x.ts < t && x.type === type && accs.some((a) => a.id === x.accountId) && !isTr(s, x)).reduce((q, x) => q + toBase(s, x.amount, accMap[x.accountId]?.currency), 0)
  const MS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
  const barItems = bu === 'month'
    ? Array.from({ length: 9 }, (_, i) => { const d = new Date(anchor.getFullYear(), anchor.getMonth() - 8 + i, 1); const [f, t] = periodRange('month', d); return { key: f.getTime(), date: d, label: MS[d.getMonth()], v: sumIn(f, t) } })
    : Array.from({ length: new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate() }, (_, i) => { const d = new Date(anchor.getFullYear(), anchor.getMonth(), i + 1); const [f, t] = periodRange('day', d); return { key: f.getTime(), date: d, label: i % 3 === 0 ? String(i + 1) : '', v: sumIn(f, t) } })
  const barSel = bu === 'month' ? new Date(anchor.getFullYear(), anchor.getMonth(), 1).getTime() : startOfDay(new Date(anchor)).getTime()
  const days = Math.max(1, Math.round((Math.min(to, new Date()) - from) / 864e5) || 1)
  const accSum = accs.reduce((sum, a) => sum + toBase(s, balances(s)[a.id], a.currency), 0)
  const setLimit = (c) => setModal({
    title: `Лимит: ${c.name} (на месяц)`, fields: [{ key: 'v', label: 'Сумма, MDL (0 — убрать)', type: 'number', def: s.budgets[c.id] || '' }],
    onSubmit: (v) => up((p) => { const b = { ...p.budgets }; +v.v > 0 ? (b[c.id] = +v.v) : delete b[c.id]; return { budgets: b } }),
  })
  const [mf, mt] = periodRange('month', anchor)
  const spentM = (cid) => s.transactions.filter((t) => t.type === 'expense' && !isTr(s, t) && t.categoryId === cid && t.ts >= mf && t.ts < mt).reduce((a, t) => a + toBase(s, t.amount, accMap[t.accountId]?.currency), 0)
  const suggest = () => {
    const f = Date.now() - 90 * 864e5, sums = {}
    s.transactions.forEach((t) => { if (t.type === 'expense' && t.ts >= f && !isTr(s, t)) sums[t.categoryId] = (sums[t.categoryId] || 0) + toBase(s, t.amount, accMap[t.accountId]?.currency) })
    const b = { ...s.budgets }; let n = 0
    Object.entries(sums).forEach(([id, v]) => { const lim = Math.round((v / 3) * 0.9 / 10) * 10; if (lim >= 50 && !b[id]) { b[id] = lim; n++ } })
    if (!n) return alert('Нечего предлагать: лимиты уже заданы или мало данных')
    if (confirm(`Задать лимиты для ${n} категорий (средние за 3 месяца −10%)? Уже заданные не изменятся.`)) up({ budgets: b })
  }
  return (
    <>
      <Header title="Отчёт" back="expense" backLabel="Назад" ctx={ctx} />
      <div className="seg top"><button className={mode === 'report' ? 'on' : ''} onClick={() => setMode('report')}>Отчёт</button><button className={mode === 'budget' ? 'on' : ''} onClick={() => setMode('budget')}>Бюджет</button></div>
      <div className="scroll">
        {mode === 'report' && <div className="seg"><button className={kind === 'day' ? 'on' : ''} onClick={() => setKind('day')}>День</button><button className={kind === 'month' ? 'on' : ''} onClick={() => setKind('month')}>Месяц</button><button className={kind === 'year' ? 'on' : ''} onClick={() => setKind('year')}>Год</button></div>}
        <div className="nav">
          <button onClick={() => setAnchor((a) => shiftAnchor(mode === 'budget' ? 'month' : kind, a, -1))}>‹</button>
          <b>{periodLabel(mode === 'budget' ? 'month' : kind, anchor)}</b>
          <button onClick={() => setAnchor((a) => shiftAnchor(mode === 'budget' ? 'month' : kind, a, 1))}>›</button>
        </div>
        {mode === 'report' ? (
          <>
            <div className="accsel">
              <select value={accF} onChange={(e) => setAccF(e.target.value)}><option value="all">Все счета</option>{s.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
              <div>{fmt(accSum, 'MDL')}</div>
            </div>
            <div className="seg small"><button className={type === 'expense' ? 'on' : ''} onClick={() => setType('expense')}>Расходы</button><button className={type === 'income' ? 'on' : ''} onClick={() => setType('income')}>Доходы</button></div>
            <div className="sum"><h2 className={type}>Всего {type === 'expense' ? 'потрачено' : 'получено'}: {fmt(total, 'MDL')}</h2><small>в среднем: {fmt(total / days, 'MDL')} в день</small></div>
            <>
            <div className="vtog"><button className={view === 'donut' ? 'on' : ''} onClick={() => setView('donut')}><PieChart size={18} /></button><button className={view === 'bars' ? 'on' : ''} onClick={() => setView('bars')}><BarChart3 size={18} /></button>
              {view === 'bars' && <><button className={bu === 'month' ? 'on' : ''} onClick={() => { setBu('month'); setKind('month') }}>Месяцы</button><button className={bu === 'day' ? 'on' : ''} onClick={() => { setBu('day'); setKind('month') }}>Дни</button></>}</div>
            {view === 'donut'
              ? <Donut data={data} center={new Date(anchor).toLocaleDateString('ru-RU', { month: 'long' })} onPrev={() => setAnchor((a) => shiftAnchor('month', a, -1))} onNext={() => setAnchor((a) => shiftAnchor('month', a, 1))} />
              : <Bars items={barItems} sel={barSel} onPick={(d) => setAnchor(d)} />}
            {data.map((d) => (
              <div key={d.id} className="catrow" onClick={() => setOpenCat(d)} style={{ cursor: 'pointer' }}>
                <i className="cico" style={{ background: d.color }}><Ico icon={d.icon} size={20} /></i>
                <span className="cn">{d.name} <b>{Math.round((d.v / total) * 100)}%</b></span>
                <span className="ca">{fmt(d.v, 'MDL')}</span>
                <ChevronRight size={18} className="chev" />
              </div>
            ))}
            </>
          </>
        ) : (
          <>
            <p className="hint">Нажмите на категорию, чтобы задать месячный лимит. Жёлтый — потрачено больше 80%, красный — лимит превышен.</p>
            <button className="mrow" onClick={suggest}><span><Sparkles size={20} /></span>Предложить лимиты по последним 3 месяцам (−10%)<em>›</em></button>
            {s.categories.filter((c) => c.type === 'expense' && !/^транзит/i.test(c.name)).map((c) => {
              const lim = s.budgets[c.id], sp = spentM(c.id), pct = lim ? Math.min(100, (sp / lim) * 100) : 0
              return (
                <div key={c.id} className="bud" onClick={() => setLimit(c)}>
                  <div className="line"><span className="lk"><i className="ic"><Ico icon={c.icon} size={18} /></i> {c.name}</span><span>{lim ? <><b className={sp > lim ? 'expense' : ''}>{fmt(sp, 'MDL')}</b> / {fmt(lim, 'MDL')}</> : <small>{sp ? fmt(sp, 'MDL') + ' · ' : ''}лимит не задан</small>}</span></div>
                  {lim > 0 && <div className="track"><div style={{ width: pct + '%', background: sp > lim ? '#e53935' : sp > lim * 0.8 ? '#ffb300' : '#4caf50' }} /></div>}
                </div>
              )
            })}
          </>
        )}
      </div>
      {openCat && (() => {
        const list = inP.filter((t) => t.categoryId === openCat.id).sort((a, b) => b.ts - a.ts)
        const dl = (ts) => { const d = new Date(ts); return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear() }
        return (
          <div className="sheet" onClick={() => setOpenCat(null)}>
            <div onClick={(e) => e.stopPropagation()}>
              <h3>{openCat.name} · {fmt(openCat.v, 'MDL')}</h3>
              {list.map((t) => (
                <div key={t.id} className="ctx-row"><div><div>{t.note || openCat.name}</div><small>{dl(t.ts)} · {accMap[t.accountId]?.name}</small></div><span className={type}>{fmt(t.amount, accMap[t.accountId]?.currency || 'MDL')}</span></div>
              ))}
            </div>
          </div>
        )
      })()}
    </>
  )
}

function Menu({ ctx }) {
  const { s, setRoute } = ctx
  const dl = () => {
    const blob = new Blob(['﻿' + toCSV(s)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'money-ok-export.csv'; a.click()
  }
  const items = [ [BarChart3, 'Недельный отчёт', () => setRoute('week')], [Tag, 'Категории', () => setRoute('cats')], [Camera, 'Чеки пачкой', () => setRoute('bulk')], [FileText, 'Отчёты', () => setRoute('reports')], [Target, 'Правило 50/30/20', () => setRoute('rule')], [CreditCard, 'Кредиты', () => setRoute('loans')], [Repeat, 'Автоплатежи', () => setRoute('recurring')], [Upload, 'Экспорт в CSV', dl], [SettingsIcon, 'Настройки', () => setRoute('settings')]]
  return (
    <>
      <Header title="Меню" ctx={ctx} />
      <div className="scroll">
        <p className="hint">{ctx.sync === 'ok' ? <><Cloud size={14} /> Синхронизировано</> : ctx.sync === 'wait' ? <><Cloud size={14} /> Сохраняю…</> : ctx.sync === 'offline' ? <><CloudOff size={14} /> Нет связи, сохранится позже</> : ''}</p>
        {items.map(([I, l, f]) => <button key={l} className="mrow" onClick={f}><span><I size={22} /></span>{l}<em>›</em></button>)}
        <button className="mrow" onClick={ctx.onLogout}><span><Lock size={22} /></span>Выйти<em>›</em></button>
      </div>
    </>
  )
}

function openTransfer(ctx, fromId) {
  const { s, up, setModal } = ctx
  const list = s.accounts.filter((a) => !a.archived)
  const accOpts = { options: list.map((a) => a.id), labels: Object.fromEntries(list.map((a) => [a.id, a.name])) }
  if (list.length < 2) return alert('Нужно минимум два активных счёта')
  const fi = Math.max(0, list.findIndex((a) => a.id === fromId))
  setModal({
    title: 'Перевод между счетами',
    fields: [
      { key: 'from', label: 'Откуда', ...accOpts, def: list[fi].id },
      { key: 'to', label: 'Куда', ...accOpts, def: list[fi === 0 ? 1 : 0].id },
      { key: 'amount', label: 'Сумма списания', type: 'number' },
      { key: 'toAmount', label: 'Сумма зачисления (пусто — по курсу)', type: 'number' },
      { key: 'note', label: 'Заметка' },
    ],
    onSubmit: (v) => {
      const fa = s.accounts.find((x) => x.id === v.from), ta = s.accounts.find((x) => x.id === v.to), amount = +v.amount
      if (!fa || !ta || fa.id === ta.id) return alert('Выберите два разных счёта')
      if (!(amount > 0)) return alert('Введите сумму больше 0')
      const toAmount = +v.toAmount > 0 ? +v.toAmount : Math.round(amount * (s.rates[fa.currency] || 1) / (s.rates[ta.currency] || 1) * 100) / 100
      up((p) => ({ transactions: [...p.transactions, { id: uid(), type: 'transfer', fromAccountId: fa.id, toAccountId: ta.id, amount, toAmount, ts: Date.now(), note: v.note || '' }] }))
    },
  })
}

function Feed({ ctx }) {
  const { s, up, setModal } = ctx
  const [anchor, setAnchor] = useState(new Date())
  const [accF, setAccF] = useState('all')
  const [q, setQ] = useState('')
  const [showQ, setShowQ] = useState(false)
  const [showAdd, setShowAdd] = useState(false)
  const [tf, setTf] = useState('all')
  const [from, to] = periodRange('month', anchor)
  const accOf = (id) => s.accounts.find((a) => a.id === id)
  const catOf = (id) => s.categories.find((c) => c.id === id)
  const inAcc = (t) => accF === 'all' || t.accountId === accF || t.fromAccountId === accF || t.toAccountId === accF
  // signed effect of a transaction in MDL (all accounts) or in the account's own currency (filtered)
  const effect = (t) => {
    if (t.type === 'transfer') {
      if (accF === 'all') return 0
      return t.fromAccountId === accF ? -t.amount : t.toAmount ?? t.amount
    }
    return t.type === 'income' ? t.amount : -t.amount
  }
  const cur = accF === 'all' ? MDL : accOf(accF)?.currency || MDL
  const conv = (t, v) => accF === 'all' ? toBase(s, v, accOf(t.accountId)?.currency || MDL) : v
  const list = s.transactions.filter((t) => t.ts >= from.getTime() && t.ts < to.getTime() && inAcc(t)).sort((a, b) => b.ts - a.ts)
  const days = []
  list.forEach((t) => { const k = startOfDay(t.ts).getTime(); let x = days.find((y) => y.k === k); if (!x) days.push((x = { k, items: [] })); x.items.push(t) })
  const bal = balances({ ...s, transactions: s.transactions.filter((t) => t.ts < to.getTime()) })
  const total = accF === 'all' ? s.accounts.filter((a) => !a.archived).reduce((a, x) => a + toBase(s, bal[x.id], x.currency), 0) : bal[accF] || 0
  const today = startOfDay(new Date()).getTime()
  const dayName = (k) => new Date(k).toLocaleDateString('ru-RU', { weekday: 'long' }) + (k === today ? ' · сегодня' : k === today - 864e5 ? ' · вчера' : '')
  const addOp = (type) => {
    const cats = s.categories.filter((c) => c.type === type)
    const accs = accF === 'all' ? s.accounts.filter((a) => !a.archived) : s.accounts.filter((a) => a.id === accF)
    setModal({
      title: type === 'expense' ? '− Расход' : '+ Доход',
      fields: [
        { key: 'acc', label: 'Счёт', options: s.accounts.filter((a) => !a.archived || a.id === accF).map((a) => a.id), labels: Object.fromEntries(s.accounts.map((a) => [a.id, a.name])), def: accs[0]?.id },
        { key: 'cat', label: 'Категория', options: cats.map((c) => c.id), labels: Object.fromEntries(cats.map((c) => [c.id, c.name])), def: cats[0]?.id },
        { key: 'amount', label: 'Сумма', type: 'number' },
        { key: 'note', label: 'Заметка' },
      ],
      onSubmit: (v) => { if (+v.amount > 0 && v.acc) up((p) => ({ transactions: [...p.transactions, { id: uid(), type, accountId: v.acc, categoryId: v.cat, amount: +v.amount, ts: Date.now(), note: v.note || '' }] })) },
    })
  }
  const del = (t) => confirm(t.type === 'transfer' ? 'Удалить перевод?' : 'Удалить операцию?') && up((p) => ({ transactions: p.transactions.filter((x) => x.id !== t.id) }))
    const ql = q.trim().toLowerCase()
    const net = list.reduce((a, t) => a + conv(t, effect(t)), 0)
    const vis = list.filter((t) => (tf === 'all' || t.type === tf) && (!ql || ((t.note || '') + ' ' + (catOf(t.categoryId)?.name || '')).toLowerCase().includes(ql)))
    const dstr = (ts) => { const d = new Date(ts); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}` }
    const TF = ['all', 'expense', 'income', 'transfer'], TFL = { all: 'Все операции', expense: 'Расходы', income: 'Доходы', transfer: 'Переводы' }
    return (
      <>
        <Header title="Транзакции" ctx={ctx} right={<button className="lnk" onClick={() => ctx.setRoute('report')} title="Отчёт"><BarChart3 size={22} /></button>} />
        <div className="scroll">
          <div className="mf-top">
            <select className="mf-acc" value={accF} onChange={(e) => setAccF(e.target.value)}>
              <option value="all">Все счета</option>
              {s.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.archived ? ' (архив)' : ''}</option>)}
            </select>
            <button className={'mf-ib' + (showQ || q ? ' on' : '')} onClick={() => setShowQ((v) => !v)} title="Поиск"><Search size={22} /></button>
            <button className={'mf-ib' + (tf !== 'all' ? ' on' : '')} onClick={() => { const n = TF[(TF.indexOf(tf) + 1) % TF.length]; setTf(n) }} title={TFL[tf]}><SlidersHorizontal size={22} /></button>
            <button className={'mf-ib' + (showAdd ? ' on' : '')} onClick={() => setShowAdd((v) => !v)} title="Добавить"><Plus size={24} /></button>
          </div>
          {showQ && <input className="mf-search" autoFocus placeholder="Поиск по заметке и категории" value={q} onChange={(e) => setQ(e.target.value)} />}
          {tf !== 'all' && <div className="mf-add"><button onClick={() => setTf('all')}>Фильтр: {TFL[tf]} <X size={14} /></button></div>}
          {showAdd && <div className="mf-add"><button onClick={() => { setShowAdd(false); addOp('expense') }}>− Расход</button><button onClick={() => { setShowAdd(false); addOp('income') }}>+ Доход</button><button onClick={() => { setShowAdd(false); openTransfer(ctx, accF === 'all' ? undefined : accF) }}><ArrowLeftRight size={16} /> Перевод</button></div>}
          <div className="mf-month"><button onClick={() => setAnchor((a) => shiftAnchor('month', a, -1))}><ChevronLeft size={20} /></button><b>{new Date(anchor).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</b><span>{list.length ? (net > 0 ? '+' : '') + fmt(net, cur) : ''}<button onClick={() => setAnchor((a) => shiftAnchor('month', a, 1))}><ChevronRight size={20} /></button></span></div>
          {vis.map((t) => {
            const xf = t.type === 'transfer', c = catOf(t.categoryId), a = accOf(xf ? t.fromAccountId : t.accountId), ta = accOf(t.toAccountId)
            return (
              <div key={t.id} className="mf-row" onClick={() => ctx.openEdit(t.id)}>
                <span className="mf-ic">{xf ? <ArrowLeftRight size={22} strokeWidth={1.75} /> : <Ico icon={c?.icon} />}</span>
                <div className="mf-mid"><div>{xf ? `${a?.name} → ${ta?.name}` : c?.name || t.note}</div><small>{dstr(t.ts)}{t.note && !xf ? ' · ' + t.note : ''}{' · '}{xf ? tm(t) : a?.name}</small></div>
                <div className={'mf-am ' + (t.type === 'income' ? 'income' : '')}>{t.type === 'income' ? '+' : xf ? '' : '−'}{new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(t.amount)}<small>{a?.currency}</small></div>
              </div>
            )
          })}
          {!vis.length && <p className="empty">Нет операций</p>}
        </div>
      </>
    )
}

function Accounts({ ctx }) {
  const { s, up, setModal } = ctx
  const [sub, setSub] = useState('acc')
  const bal = balances(s)
  const ST = { options: ['active', 'archived'], labels: { active: 'Активный', archived: 'В архиве' } }
  const form = (a) => setModal({
    title: a ? 'Счёт' : 'Новый счёт',
    fields: [{ key: 'name', label: 'Название', def: a?.name || '' }, { key: 'currency', label: 'Валюта', options: CURRENCIES, def: a?.currency || 'MDL' }, { key: 'initial', label: 'Начальный остаток', type: 'number', def: a?.initial ?? 0 }, ...(a ? [{ key: 'status', label: 'Статус', ...ST, def: a.archived ? 'archived' : 'active' }] : [])],
    onSubmit: (v) => v.name && up((p) => ({ accounts: a ? p.accounts.map((x) => x.id === a.id ? { ...x, name: v.name, currency: v.currency, initial: +v.initial || 0, archived: v.status === 'archived' } : x) : [...p.accounts, { id: uid(), name: v.name, currency: v.currency, initial: +v.initial || 0, archived: false }] })),
    onDelete: a && (() => confirm('Удалить счёт и его операции?') && up((p) => ({ accounts: p.accounts.filter((x) => x.id !== a.id), transactions: p.transactions.filter((t) => t.accountId !== a.id && t.fromAccountId !== a.id && t.toAccountId !== a.id) }))),
  })
  const active = s.accounts.filter((a) => !a.archived), arch = s.accounts.filter((a) => a.archived)
  const sum = active.reduce((t, a) => t + toBase(s, bal[a.id], a.currency), 0)
  const accOf = (id) => s.accounts.find((a) => a.id === id)
  const xfers = s.transactions.filter((t) => t.type === 'transfer').sort((a, b) => b.ts - a.ts)
  const accRow = (a) => <div key={a.id} className="row" onClick={() => form(a)}><span className="ic"><Landmark size={22} strokeWidth={1.75} /></span><div className="mid"><div>{a.name}</div><small>{a.currency}</small></div><div className="rt"><b>{fmt(bal[a.id], a.currency)}</b></div></div>
  return (
    <>
      <Header title="Счета" ctx={ctx} right={<><button className="lnk" onClick={() => openTransfer(ctx)} title="Перевод"><ArrowLeftRight size={22} /></button><button className="lnk" onClick={() => form()}><Plus size={24} /></button></>} />
      <div className="seg top" style={{ padding: '0 14px 10px' }}>{[['acc', 'Счета'], ['xfer', 'Переводы'], ['arch', 'Архив']].map(([k, l]) => <button key={k} className={sub === k ? 'on' : ''} onClick={() => setSub(k)}>{l}</button>)}</div>
      <div className="scroll">
        {sub === 'acc' && <>
          <div className="sum"><h2>Всего: {fmt(sum, 'MDL')}</h2></div>
          {active.map(accRow)}
          {!active.length && <p className="empty">Нет активных счетов</p>}
        </>}
        {sub === 'xfer' && <>
          {xfers.map((t) => { const fa = accOf(t.fromAccountId), ta = accOf(t.toAccountId); return (
            <div key={t.id} className="row" onClick={() => confirm('Удалить перевод?') && up((p) => ({ transactions: p.transactions.filter((x) => x.id !== t.id) }))}>
              <span className="ic"><ArrowLeftRight size={22} strokeWidth={1.75} /></span>
              <div className="mid"><div>{fa?.name} → {ta?.name}</div><small>{new Date(t.ts).toLocaleDateString('ru-RU')} {tm(t)}{t.note && <u> {t.note}</u>}</small></div>
              <div className="rt"><b className="xfer">{fmt(t.amount, fa?.currency)}{fa?.currency !== ta?.currency && ` → ${fmt(t.toAmount ?? t.amount, ta?.currency)}`}</b></div>
            </div>) })}
          {!xfers.length && <p className="empty">Переводов пока нет</p>}
        </>}
        {sub === 'arch' && <>
          {arch.map(accRow)}
          {!arch.length && <p className="empty">Архив пуст. Чтобы убрать счёт, откройте его и поставьте статус «В архиве».</p>}
        </>}
      </div>
    </>
  )
}

function Loans({ ctx }) {
  const { s, up, setModal } = ctx
  const [arch, setArch] = useState(false)
  const add = () => setModal({
    title: 'Новый кредит', fields: [{ key: 'name', label: 'Название' }, { key: 'total', label: 'Сумма кредита', type: 'number' }, { key: 'paid', label: 'Уже выплачено', type: 'number', def: 0 }],
    onSubmit: (v) => v.name && +v.total > 0 && up((p) => ({ loans: [...p.loans, { id: uid(), name: v.name, icon: '💳', total: +v.total, paid: +v.paid || 0, archived: false }] })),
  })
  const pay = (l) => setModal({
    title: l.name, fields: [{ key: 'p', label: 'Внести платёж', type: 'number' }],
    onSubmit: (v) => up((p) => ({ loans: p.loans.map((x) => x.id === l.id ? { ...x, paid: Math.min(x.total, x.paid + (+v.p || 0)), archived: x.paid + (+v.p || 0) >= x.total } : x) })),
    onDelete: () => confirm('Удалить кредит?') && up((p) => ({ loans: p.loans.filter((x) => x.id !== l.id) })),
  })
  const list = s.loans.filter((l) => !!l.archived === arch)
  return (
    <>
      <Header title="Кредиты" back="menu" ctx={ctx} />
      <div className="seg top2"><div className="segw"><button className={!arch ? 'on' : ''} onClick={() => setArch(false)}>Активные</button><button className={arch ? 'on' : ''} onClick={() => setArch(true)}>Архивные</button></div><button className="lnk big" onClick={add}>＋</button></div>
      <div className="scroll">
        {list.map((l) => {
          const pct = Math.round((l.paid / l.total) * 100)
          return (
            <div key={l.id} className="loan" onClick={() => pay(l)}>
              <div className="line"><span className="lk"><Ico icon={l.icon} size={18} /> {l.name}</span><b className="expense">{fmt(l.total - l.paid)}</b></div>
              <div className="track pk"><div style={{ width: pct + '%' }} /><span>{pct}%</span><em>{fmt(l.paid)}</em></div>
            </div>
          )
        })}
        {!list.length && <p className="empty">Здесь пока пусто.</p>}
      </div>
    </>
  )
}

function Recurring({ ctx }) {
  const { s, up, setModal } = ctx
  const add = () => setModal({
    title: 'Автоплатёж',
    fields: [
      { key: 'type', label: 'Тип', options: ['expense', 'income'], labels: { expense: 'Расход', income: 'Доход' }, def: 'expense' },
      { key: 'accountId', label: 'Счёт', options: s.accounts.map((a) => a.id), labels: Object.fromEntries(s.accounts.map((a) => [a.id, a.name])), def: s.accounts[0]?.id },
      { key: 'categoryId', label: 'Категория', options: s.categories.map((c) => c.id), labels: Object.fromEntries(s.categories.map((c) => [c.id, c.icon + ' ' + c.name])), def: s.categories[0]?.id },
      { key: 'amount', label: 'Сумма', type: 'number' }, { key: 'day', label: 'День месяца (1–28)', type: 'number', def: 1 }, { key: 'note', label: 'Заметка' },
    ],
    onSubmit: (v) => +v.amount > 0 && up((p) => ({ recurring: [...p.recurring, { id: uid(), type: v.type, accountId: v.accountId, categoryId: v.categoryId, amount: +v.amount, day: Math.min(28, Math.max(1, +v.day || 1)), note: v.note, lastRun: null }] })),
  })
  const cat = (id) => s.categories.find((c) => c.id === id)
  return (
    <>
      <Header title="Автоплатежи" back="menu" ctx={ctx} right={<button className="lnk" onClick={add}>＋</button>} />
      <div className="scroll">
        <p className="hint">Операция создаётся автоматически каждый месяц в выбранный день (при открытии приложения).</p>
        {s.recurring.map((r) => <div key={r.id} className="row" onClick={() => confirm('Удалить автоплатёж?') && up((p) => ({ recurring: p.recurring.filter((x) => x.id !== r.id) }))}><span className="ic"><Ico icon={cat(r.categoryId)?.icon} /></span><div className="mid"><div>{cat(r.categoryId)?.name}</div><small>каждый месяц, {r.day}-го {r.note && '· ' + r.note}</small></div><div className="rt"><b className={r.type}>{fmt(r.amount)}</b></div></div>)}
        {!s.recurring.length && <p className="empty">Автоплатежей нет.</p>}
      </div>
    </>
  )
}

function Settings({ ctx }) {
  const { s, up, updateRates } = ctx
  const [msg, setMsg] = useState('')
  const upd = async () => { setMsg('…'); const d = await updateRates(true); setMsg(d ? 'Курсы BNM на ' + d : 'Не удалось получить курсы') }
  return (
    <>
      <Header title="Настройки" back="menu" ctx={ctx} />
      <div className="scroll">
        <label className="mrow"><span><Moon size={22} /></span>Тема
          <select className="num wide2" value={s.theme || 'dark'} onChange={(e) => up({ theme: e.target.value })}>
            <option value="dark">Тёмная</option><option value="black">Чёрная (OLED)</option><option value="light">Светлая</option><option value="auto">Как в системе</option>
          </select></label>
        <label className="mrow"><span><Bell size={22} /></span>Напомнить внести траты
          <select className="num wide2" value={s.remindHour ?? 20} onChange={(e) => up({ remindHour: +e.target.value })}>
            <option value={0}>Выкл</option>{[18, 19, 20, 21, 22].map((h) => <option key={h} value={h}>после {h}:00</option>)}
          </select></label>
        <p className="hint">Напоминание показывается внутри приложения. Чтобы оно приходило как уведомление на телефон: Команды → Автоматизация → Время суток (например 21:00) → «Показать уведомление» с текстом «Внеси траты в Финансы».</p>
        <h4 className="sec">Курсы к MDL (BNM{s.ratesDate ? ', ' + s.ratesDate : ''})</h4>
        {['USD', 'EUR', 'RUB'].map((c) => <label key={c} className="mrow"><span>{SYM[c]}</span>1 {c} =<input className="num" type="number" step="any" value={s.rates[c]} onChange={(e) => up({ rates: { ...s.rates, [c]: +e.target.value || 1 } })} /> MDL</label>)}
        <button className="mrow" onClick={upd}><span><Landmark size={22} /></span>Обновить курсы с BNM<em>{msg}</em></button>
        <h4 className="sec">Устройство</h4>
        <button className="mrow" onClick={ctx.onLogout}><span><Lock size={22} /></span>Выйти из аккаунта</button>
        <button className="mrow" onClick={() => confirm('Отключить это устройство от хранилища? Токен GitHub будет удалён здесь.') && ctx.onDisconnect()}><span><Unplug size={22} /></span>Отключить устройство</button>
        <button className="mrow danger" onClick={() => confirm('Стереть все счета и операции? Логин и пароль сохранятся.') && up({ ...seed(), auth: s.auth, theme: s.theme, rates: s.rates, ratesDate: s.ratesDate })}><span><RotateCcw size={22} /></span>Начать с нуля</button>
      </div>
    </>
  )
}

function FormModal({ title, fields, onSubmit, onClose, onDelete }) {
  const [v, setV] = useState(() => Object.fromEntries(fields.map((f) => [f.key, f.def ?? ''])))
  return (
    <div className="sheet" onClick={onClose}>
      <form onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onSubmit(v); onClose() }}>
        <h3>{title}</h3>
        {fields.map((f) => (
          <label key={f.key} className="fld">{f.label}
            {f.options ? <select value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })}>{f.options.map((o) => <option key={o} value={o}>{f.labels?.[o] || o}</option>)}</select>
              : <input type={f.type || 'text'} step="any" value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />}
          </label>
        ))}
        <div className="btns">{onDelete && <button type="button" className="danger" onClick={() => { onDelete(); onClose() }}>Удалить</button>}<button type="button" onClick={onClose}>Отмена</button><button className="primary">Сохранить</button></div>
      </form>
    </div>
  )
}

const monday = (d) => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x }
const dmy = (d) => pad(d.getDate()) + '.' + pad(d.getMonth() + 1)

function Week({ ctx }) {
  const { s } = ctx
  const [off, setOff] = useState(0)
  const accMap = Object.fromEntries(s.accounts.map((a) => [a.id, a]))
  const m0 = monday(new Date()); m0.setDate(m0.getDate() + off * 7)
  const m1 = new Date(m0); m1.setDate(m1.getDate() + 7)
  const pm = new Date(m0); pm.setDate(pm.getDate() - 7)
  const real = s.transactions.filter((t) => t.type !== 'transfer' && !isTr(s, t))
  const sum = (a, b, type) => real.filter((t) => t.type === type && t.ts >= a && t.ts < b).reduce((q, t) => q + toBase(s, t.amount, accMap[t.accountId]?.currency), 0)
  const e = sum(m0, m1, 'expense'), i = sum(m0, m1, 'income'), pe = sum(pm, m0, 'expense')
  const now = Date.now(), passed = Math.max(1, Math.min(7, Math.ceil((Math.min(now, +m1) - +m0) / 864e5)))
  const by = {}; real.filter((t) => t.type === 'expense' && t.ts >= m0 && t.ts < m1).forEach((t) => { by[t.categoryId] = (by[t.categoryId] || 0) + toBase(s, t.amount, accMap[t.accountId]?.currency) })
  const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, v]) => ({ c: s.categories.find((x) => x.id === id) || {}, v }))
  const empty = Array.from({ length: passed }, (_, k) => { const d = new Date(m0); d.setDate(d.getDate() + k); return d }).filter((d) => !real.some((t) => t.ts >= +d && t.ts < +d + 864e5)).length
  const [mf, mt] = periodRange('month', m0)
  const over = s.categories.filter((c) => s.budgets[c.id]).map((c) => ({ c, lim: s.budgets[c.id], sp: real.filter((t) => t.type === 'expense' && t.categoryId === c.id && t.ts >= mf && t.ts < mt).reduce((q, t) => q + toBase(s, t.amount, accMap[t.accountId]?.currency), 0) })).filter((x) => x.sp > x.lim * 0.8).sort((a, b) => b.sp / b.lim - a.sp / a.lim)
  const dif = pe ? Math.round(((e - pe) / pe) * 100) : null
  return (
    <>
      <Header title="Неделя" back="menu" ctx={ctx} />
      <div className="scroll">
        <div className="nav"><button onClick={() => setOff(off - 1)}>‹</button><b>{dmy(m0)} – {dmy(new Date(m1 - 864e5))}</b><button onClick={() => setOff(Math.min(0, off + 1))}>›</button></div>
        <div className="sum"><h2 className="expense">Потрачено: {fmt(e, 'MDL')}</h2><small>в среднем {fmt(e / passed, 'MDL')} в день{dif !== null && <> · {dif > 0 ? '▲' : '▼'} {Math.abs(dif)}% к прошлой неделе ({fmt(pe, 'MDL')})</>}</small></div>
        <div className="sum"><h2 className="income">Получено: {fmt(i, 'MDL')}</h2><small>баланс недели: {fmt(i - e, 'MDL')}</small></div>
        <h4 className="sec">Больше всего потрачено</h4>
        {top.map(({ c, v }) => <div key={c.id} className="ctx-row"><div><div><Ico icon={c.icon} size={18} /> {c.name}</div></div><span>{fmt(v, 'MDL')} · {Math.round((v / e) * 100)}%</span></div>)}
        {!top.length && <p className="empty">Расходов за неделю нет</p>}
        <h4 className="sec">Лимиты месяца</h4>
        {over.map(({ c, lim, sp }) => <div key={c.id} className="ctx-row"><div><div>{c.name}</div></div><span className={sp > lim ? 'expense' : ''}>{fmt(sp, 'MDL')} / {fmt(lim, 'MDL')}</span></div>)}
        {!over.length && <p className="empty">Все лимиты в норме (или не заданы)</p>}
        <h4 className="sec">Дисциплина</h4>
        <p className="hint" style={{ textAlign: 'left' }}>Дней без записей: {empty} из {passed}. {empty > Math.floor(passed / 3) ? 'Похоже, часть трат не внесена.' : 'Хорошо.'}</p>
      </div>
    </>
  )
}

function Rule({ ctx }) {
  const { s, up, setModal } = ctx
  const [anchor, setAnchor] = useState(new Date())
  const accMap = Object.fromEntries(s.accounts.map((a) => [a.id, a]))
  const [f, t] = periodRange('month', anchor)
  const real = s.transactions.filter((x) => x.type !== 'transfer' && !isTr(s, x) && x.ts >= f && x.ts < t)
  const mdl = (x) => toBase(s, x.amount, accMap[x.accountId]?.currency)
  const inc = real.filter((x) => x.type === 'income'), income = inc.reduce((q, x) => q + mdl(x), 0)
  const bucket = (x) => bucketOf(s, s.categories.find((c) => c.id === x.categoryId) || {})
  const exp = real.filter((x) => x.type === 'expense')
  const need = exp.filter((x) => bucket(x) === 'need').reduce((q, x) => q + mdl(x), 0), want = exp.filter((x) => bucket(x) === 'want').reduce((q, x) => q + mdl(x), 0)
  const savAcc = accMap[s.savingsAcc]
  const saved = s.transactions.filter((x) => x.type === 'transfer' && x.toAccountId === s.savingsAcc && x.ts >= f && x.ts < t).reduce((q, x) => q + toBase(s, x.toAmount ?? x.amount, savAcc?.currency), 0)
  const pct = s.savePct ?? 20
  const rows = [['Нужды', 50, need, 'Продукты, жильё, связь, транспорт, лекарства, кредиты'], ['Желания', 30, want, 'Кафе, отдых, подписки, покупки, развлечения'], ['Накопления', 20, saved, 'Деньги, переведённые на счёт накоплений']]
  const active = s.accounts.filter((a) => !a.archived)
  const makeSavings = () => { const id = 'sav-' + uid(); up((p) => ({ accounts: [...p.accounts, { id, name: 'Накопления', currency: 'MDL', initial: 0 }], savingsAcc: id })) }
  const save = (amountMdl, label) => {
    if (!savAcc) return alert('Сначала выберите или создайте счёт накоплений')
    const src = active.filter((a) => a.id !== savAcc.id)
    if (!src.length) return alert('Нет счёта, с которого откладывать')
    const opts = { options: src.map((a) => a.id), labels: Object.fromEntries(src.map((a) => [a.id, a.name])) }
    setModal({
      title: `Отложить ${label}`,
      fields: [{ key: 'from', label: 'Откуда', ...opts, def: src[0].id }, { key: 'amount', label: 'Сумма, MDL', type: 'number', def: Math.max(0, Math.round(amountMdl)) }],
      onSubmit: (v) => {
        const fa = accMap[v.from], amt = +v.amount; if (!fa || !(amt > 0)) return
        const out = Math.round((amt / (s.rates[fa.currency] || 1)) * 100) / 100, into = Math.round((amt / (s.rates[savAcc.currency] || 1)) * 100) / 100
        up((p) => ({ transactions: [...p.transactions, { id: uid(), type: 'transfer', fromAccountId: fa.id, toAccountId: savAcc.id, amount: out, toAmount: into, ts: Date.now(), note: 'Накопления ' + pct + '%' }] }))
      },
    })
  }
  const setPct = () => setModal({ title: 'Процент накоплений', fields: [{ key: 'v', label: '% от дохода (по правилу 20)', type: 'number', def: pct }], onSubmit: (v) => +v.v > 0 && +v.v <= 90 && up({ savePct: +v.v }) })
  const exCats = s.categories.filter((c) => c.type === 'expense' && !/^транзит/i.test(c.name))
  return (
    <>
      <Header title="50 / 30 / 20" back="menu" ctx={ctx} />
      <div className="scroll">
        <div className="nav"><button onClick={() => setAnchor((a) => shiftAnchor('month', a, -1))}>‹</button><b>{periodLabel('month', anchor)}</b><button onClick={() => setAnchor((a) => shiftAnchor('month', a, 1))}>›</button></div>
        <div className="sum"><h2 className="income">Доход месяца: {fmt(income, 'MDL')}</h2><small>без транзита · правило: 50% нужды, 30% желания, 20% накопления</small></div>
        {rows.map(([n, k, v, hint]) => {
          const target = (income * k) / 100, p = target ? (v / target) * 100 : 0, bad = k < 20 ? v > target : v < target
          return (
            <div key={n} className="bud"><div className="line"><span className="lk">{n} · {k}%</span><span><b className={k < 20 && bad ? 'expense' : ''}>{fmt(v, 'MDL')}</b> / {fmt(target, 'MDL')}</span></div>
              <div className="track"><div style={{ width: Math.min(100, p) + '%', background: k < 20 ? (bad ? '#e53935' : '#4caf50') : (p >= 100 ? '#4caf50' : '#ffb300') }} /></div><small className="hint" style={{ padding: 0, textAlign: 'left' }}>{hint}. Факт: {income ? Math.round((v / income) * 100) : 0}% дохода</small></div>
          )
        })}
        <h4 className="sec">Накопления</h4>
        <label className="mrow"><span><Landmark size={22} /></span>Счёт накоплений
          <select className="num wide2" value={s.savingsAcc || ''} onChange={(e) => up({ savingsAcc: e.target.value })}><option value="">не выбран</option>{active.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        {!savAcc && <button className="mrow" onClick={makeSavings}><span>＋</span>Создать счёт «Накопления»<em>›</em></button>}
        <button className="mrow" onClick={setPct}><span>%</span>Процент накоплений<em>{pct}%</em></button>
        <button className="mrow" onClick={() => save(Math.max(0, (income * pct) / 100 - saved), `${pct}% от дохода месяца`)}><span><PiggyBank size={22} /></span>Отложить недостающее до {pct}% от дохода<em>{fmt(Math.max(0, (income * pct) / 100 - saved), 'MDL')}</em></button>
        {inc.length > 0 && <h4 className="sec">Отложить от конкретного дохода</h4>}
        {inc.sort((a, b) => b.ts - a.ts).map((x) => (
          <button key={x.id} className="mrow" onClick={() => save((mdl(x) * pct) / 100, `${pct}% от ${fmt(mdl(x), 'MDL')}`)}><span><PiggyBank size={22} /></span><div style={{ flex: 1, textAlign: 'left' }}>{s.categories.find((c) => c.id === x.categoryId)?.name}<small style={{ display: 'block', color: 'var(--sub)' }}>{dmy(new Date(x.ts))} · {x.note || ''}</small></div><em>{fmt((mdl(x) * pct) / 100, 'MDL')}</em></button>
        ))}
        <h4 className="sec">К какой группе относится категория</h4>
        {exCats.map((c) => (
          <label key={c.id} className="mrow"><span><Ico icon={c.icon} size={20} /></span>{c.name}
            <select className="num wide2" value={bucketOf(s, c)} onChange={(e) => up({ buckets: { ...(s.buckets || {}), [c.id]: e.target.value } })}><option value="need">Нужды</option><option value="want">Желания</option></select></label>
        ))}
      </div>
    </>
  )
}

function Gate({ title, children }) {
  return <div className="phone"><div className="gate"><img className="gico" src="icon-192.png?v=2" alt="" /><h2>{title}</h2>{children}</div></div>
}

export default function App() {
  const [phase, setPhase] = useState('boot')
  const [s, setS] = useState(null)
  const [err, setErr] = useState('')
  const [sync, setSync] = useState('')
  const [f, setF] = useState({ token: '', login: '', pw: '', pw2: '' })
  const sha = useRef(null), skip = useRef(false), timer = useRef(null), sRef = useRef(null), phaseRef = useRef('boot')
  sRef.current = s; phaseRef.current = phase
  const theme = s?.theme || 'dark'
  if (s) document.documentElement.dataset.style = 'maib'
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const ap = () => {
      const t = theme === 'auto' ? (mq.matches ? 'dark' : 'light') : theme
      document.documentElement.dataset.theme = t
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'light' ? '#1f7ab5' : t === 'black' ? '#000000' : '#1b1c1e')
    }
    ap(); mq.addEventListener('change', ap); return () => mq.removeEventListener('change', ap)
  }, [theme])
  const flush = async () => {
    const token = getToken(); if (!token || !sRef.current) return
    setSync('wait')
    try {
      if (!sha.current) sha.current = (await pull(token))?.sha || null
      try { sha.current = await push(token, sRef.current, sha.current) } catch (e) {
        if (e.status === 409 || e.status === 422) { const r = await pull(token); sha.current = await push(token, sRef.current, r?.sha || null) } else throw e
      }
      setSync('ok')
    } catch { setSync('offline') }
  }
  useEffect(() => {
    if (!s) return
    try { localStorage.setItem(CACHE, JSON.stringify(s)) } catch {}
    if (skip.current) { skip.current = false; return }
    clearTimeout(timer.current); timer.current = setTimeout(flush, 700)
  }, [s])
  const finish = (data, push_) => {
    let d = migrate(data); const r = applyRecurring(d)
    if (r !== d) { d = { ...r, updatedAt: Date.now() }; push_ = true }
    skip.current = !push_; setS(d)
    if (d.auth && unlocked.current) localStorage.setItem(SESS, sessOf(d.auth))
    setPhase(!d.auth ? 'setup' : localStorage.getItem(SESS) === sessOf(d.auth) ? 'app' : 'login')
  }
  const [vault, setVault] = useState(null), [manual, setManual] = useState(false), unlocked = useRef(true)
  const connect = async (token) => {
    setErr('')
    try {
      const r = await pull(token); let data, dirty = false
      if (!r) { data = { ...seed(), updatedAt: Date.now() }; sha.current = await push(token, data, null) } else { data = r.data; sha.current = r.sha }
      const c = readCache(); if (c && (c.updatedAt || 0) > (data.updatedAt || 0)) { data = c; dirty = true }
      finish(data, dirty)
    } catch (e) {
      const c = readCache()
      if (e.status === 401 || e.status === 403 || e.status === 404 || !c) { if (e.status === 401 || e.status === 403) clearToken(); setErr(e.status === 404 ? 'Репозиторий money-clone-data не найден или нет доступа' : e.status === 401 ? 'Токен не подходит' : 'Нет связи с GitHub'); setPhase('connect') }
      else { sha.current = null; setSync('offline'); finish(c, true) }
    }
  }
  useEffect(() => { const t = getToken(); if (t) connect(t); else setPhase('connect'); loadVault().then(setVault) }, [])
  useEffect(() => {
    const onVis = async () => {
      const token = getToken()
      if (document.visibilityState !== 'visible' || phaseRef.current !== 'app' || !token || timer.current && sync === 'wait') return
      try {
        const r = await pull(token)
        if (r && r.sha !== sha.current) {
          sha.current = r.sha
          if ((r.data.updatedAt || 0) > (sRef.current?.updatedAt || 0)) { skip.current = true; setS(migrate(r.data)) }
        }
      } catch {}
    }
    document.addEventListener('visibilitychange', onVis); return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  const logout = () => { clearToken(); localStorage.removeItem(SESS); setF({ ...f, pw: '', pw2: '' }); setPhase('connect') }
  const disconnect = () => { clearToken(); localStorage.removeItem(SESS); localStorage.removeItem(CACHE); setS(null); setPhase('connect') }
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  if (phase === 'boot') return <Gate title="Загрузка…" />
  if (phase === 'connect') return vault && !manual ? (
    <Gate title="Вход">
      <form onSubmit={async (e) => {
        e.preventDefault(); setErr('')
        let tok; try { tok = await openVault(vault, f.pw) } catch { return setErr('Неверный пароль') }
        unlocked.current = true; setToken(tok); setF({ ...f, pw: '' }); setPhase('boot'); connect(tok)
      }}>
        <input className="gin" type="password" placeholder="Пароль" autoComplete="current-password" autoFocus value={f.pw} onChange={set('pw')} />
        {err && <p className="gerr">{err}</p>}
        <button className="primary wide">Войти</button>
      </form>
      <button className="lnk" onClick={() => { setErr(''); setManual(true) }}>Ввести токен GitHub вручную</button>
    </Gate>
  ) : (
    <Gate title="Подключение хранилища">
      <p className="hint">Вставьте токен доступа GitHub к приватному репозиторию money-clone-data. Он хранится только в этом браузере.</p>
      <form onSubmit={(e) => { e.preventDefault(); const t = f.token.trim(); if (t) { unlocked.current = true; setToken(t); setPhase('boot'); connect(t) } }}>
        <input className="gin" type="password" placeholder="github_pat_…" autoComplete="off" value={f.token} onChange={set('token')} />
        {err && <p className="gerr">{err}</p>}
        <button className="primary wide">Подключить</button>
      </form>
    </Gate>
  )
  if (phase === 'setup') return (
    <Gate title="Создайте аккаунт">
      <p className="hint">Логин и пароль будут общими для всех ваших устройств.</p>
      <form onSubmit={async (e) => {
        e.preventDefault()
        if (f.login.trim().length < 3) return setErr('Логин — минимум 3 символа')
        if (f.pw.length < 6) return setErr('Пароль — минимум 6 символов')
        if (f.pw !== f.pw2) return setErr('Пароли не совпадают')
        const salt = randHex(), hash = await hashPw(f.login, f.pw, salt), auth = { login: f.login.trim(), salt, hash }
        localStorage.setItem(SESS, sessOf(auth)); setErr(''); setS((p) => ({ ...p, auth, updatedAt: Date.now() })); setF({ ...f, pw: '', pw2: '' }); setPhase('app')
      }}>
        <input className="gin" placeholder="Логин" autoComplete="username" value={f.login} onChange={set('login')} />
        <input className="gin" type="password" placeholder="Пароль" autoComplete="new-password" value={f.pw} onChange={set('pw')} />
        <input className="gin" type="password" placeholder="Пароль ещё раз" autoComplete="new-password" value={f.pw2} onChange={set('pw2')} />
        {err && <p className="gerr">{err}</p>}
        <button className="primary wide">Создать и войти</button>
      </form>
    </Gate>
  )
  if (phase === 'login') return (
    <Gate title="Вход">
      <form onSubmit={async (e) => {
        e.preventDefault()
        const a = s.auth, h = await hashPw(f.login, f.pw, a.salt)
        if (f.login.trim().toLowerCase() !== a.login.toLowerCase() || h !== a.hash) return setErr('Неверный логин или пароль')
        localStorage.setItem(SESS, sessOf(a)); setErr(''); setF({ ...f, pw: '' }); setPhase('app')
      }}>
        <input className="gin" placeholder="Логин" autoComplete="username" value={f.login} onChange={set('login')} />
        <input className="gin" type="password" placeholder="Пароль" autoComplete="current-password" value={f.pw} onChange={set('pw')} />
        {err && <p className="gerr">{err}</p>}
        <button className="primary wide">Войти</button>
      </form>
    </Gate>
  )
  return <Main s={s} setS={setS} sync={sync} onLogout={logout} onDisconnect={disconnect} />
}
