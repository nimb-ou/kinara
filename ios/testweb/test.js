// A button for every command in docs/native.md, and a log of every event.
// It can also run by itself: if keep/test-plan.json holds [{"name": "…", "js": "return await native('hello')"}, …],
// the steps run once at the start. Everything that happens is written to keep/test-log.json, to be read from the Mac.
const native = (cmd, args = {}) => webkit.messageHandlers.kinara.postMessage({ cmd, ...args })
const $ = id => document.getElementById(id)
const log = []
let unsaved = false

function note(kind, what, value) {
  log.push({ at: Date.now(), kind, what, value })
  unsaved = true
  $('log').prepend(`${new Date().toLocaleTimeString()} ${kind} ${what} ${JSON.stringify(value)}\n`)
}
const save = () => { if (unsaved) { unsaved = false; return native('keep', { key: 'test-log', json: JSON.stringify(log) }) } }

window.kinaraNative = (type, payload) => { note('event', type, payload); if (type === 'alarm' || type === 'update') save() }
window.addEventListener('error', e => note('error', e.message, null))

async function run(what, job) {
  try { note('answer', what, await job() ?? null) } catch (e) { note('refused', what, String(e.message ?? e)) }
}

// CRC-32 of bytes, to compare with the file on the Mac.
const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
const crc = bytes => { let c = ~0; for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8); return (~c >>> 0).toString(16).padStart(8, '0') }
async function piece(path, range) {
  const r = await fetch(path, range ? { headers: { Range: range } } : {})
  const bytes = new Uint8Array(await r.arrayBuffer())
  return { status: r.status, type: r.headers.get('content-type'), range: r.headers.get('content-range'), length: r.headers.get('content-length'), encoding: r.headers.get('content-encoding'), got: bytes.length, crc: crc(bytes) }
}
Object.assign(window, { native, piece, note })

const here = { lat: 28.6139, lon: 77.209 }
const buttons = {
  'hello': () => native('hello'), 'ready': () => native('ready'), 'unknown': () => native('nonsense'),
  'loc on': () => native('loc', { on: true, precise: true }), 'loc coarse': () => native('loc', { on: true }), 'loc off': () => native('loc', { on: false }),
  'heading on': () => native('heading', { on: true }), 'heading off': () => native('heading', { on: false }),
  'track.start': () => native('track.start', { id: 'test', kind: 'walk' }), 'track.pause': () => native('track.pause', { id: 'test' }),
  'track.resume': () => native('track.resume', { id: 'test' }), 'track.stop': () => native('track.stop', { id: 'test' }),
  'track.points': () => native('track.points', { id: 'test', from: 0 }), 'track.active': () => native('track.active'),
  'alarm.set': () => native('alarm.set', { id: 'station', ...here, meters: 2000, title: 'Wake up: New Delhi', body: 'About 2 km left.', eta: Date.now() + 36e5 }),
  'alarm.clear': () => native('alarm.clear', { id: 'station' }), 'alarm.list': () => native('alarm.list'),
  'remind.set': () => native('remind.set', { id: 'r1', title: 'Reminder', body: 'Set 10 seconds ago', at: Date.now() + 1e4 }), 'remind.clear': () => native('remind.clear', { id: 'r1' }),
  'live.ride': () => native('live.ride', { no: '00001', name: 'Test train', start: 0, to: 2, stops: ['Here', 'Halfway', 'Far end'].map((name, i) => ({ name, lat: here.lat + i / 10, lon: here.lon, km: i * 11, arr: Date.now() + 12e4 + i * 6e5, dep: Date.now() + 18e4 + i * 6e5 })) }),
  'live.end': () => native('live.end'),
  'share text': () => native('share', { name: 'note.txt', mime: 'text/plain', text: 'From Safar' }),
  'share png': () => native('share', { name: 'dot.png', mime: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==' }),
  'open https': () => native('open', { url: 'https://www.example.com/' }), 'open maps': () => native('open', { url: 'maps://?q=New+Delhi' }),
  'open settings': () => native('open', { url: 'app-settings:' }), 'can whatsapp': () => native('can', { url: 'whatsapp://send' }), 'can maps': () => native('can', { url: 'maps://' }),
  'haptic select': () => native('haptic', { kind: 'select' }), 'haptic tap': () => native('haptic', { kind: 'tap' }),
  'haptic success': () => native('haptic', { kind: 'success' }), 'haptic warning': () => native('haptic', { kind: 'warning' }),
  'awake on': () => native('awake', { on: true }), 'awake off': () => native('awake', { on: false }),
  'keep': () => native('keep', { key: 'note', json: JSON.stringify({ kept: new Date().toISOString() }) }), 'kept': () => native('kept', { key: 'note' }),
  'battery': () => native('battery'), 'update.check': () => native('update.check'), 'update.get': () => native('update.get'), 'update.apply': () => native('update.apply'),
  'confirm()': async () => confirm('Does confirm() work?'),
}
for (const [name, job] of Object.entries(buttons)) {
  const b = document.createElement('button')
  b.textContent = name
  b.onclick = () => run(name, job)
  $('buttons').append(b)
}

const old = JSON.parse((await native('kept', { key: 'test-log' })).json ?? '[]')
log.push(...old)
const hello = await native('hello')
$('facts').textContent = `${hello.web} from the ${hello.from}, iOS ${hello.ios}, secure context: ${isSecureContext}`
note('start', 'page', hello)
await run('ready', () => native('ready'))
setInterval(save, 1000)

const plan = JSON.parse((await native('kept', { key: 'test-plan' })).json ?? '[]')
if (plan.length) {
  await native('keep', { key: 'test-plan', json: '[]' })
  const Async = (async () => {}).constructor
  for (const step of plan) await run(step.name, () => new Async(step.js)())
  note('done', 'plan', plan.length)
  await save()
}
