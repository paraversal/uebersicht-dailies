// Run with: node --test test/
const test = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const core = require('../dailies.widget/lib/core.js')
const bin = path.join(__dirname, '..', 'dailies.widget', 'bin')

test('normalizeConfig fills defaults and slugifies string habits', () => {
  const { config, errors } = core.normalizeConfig({ habits: ['Go to sleep on time'] })
  assert.deepEqual(errors, [])
  assert.equal(config.n_col, 14)
  assert.equal(config.location, 'bottom_left')
  assert.equal(config.habits.length, 1)
  assert.equal(config.habits[0].id, 'go-to-sleep-on-time')
  assert.equal(config.habits[0].name, 'Go to sleep on time')
  assert.equal(config.habits[0].color, null)
})

test('normalizeConfig reports problems instead of throwing', () => {
  const { config, errors } = core.normalizeConfig({
    n_col: 0,
    location: 'middle',
    habits: ['a', 'a', { name: 'b', id: 'Bad Id' }, { name: '日本語' }, 5],
  })
  assert.equal(config.n_col, 14)
  assert.equal(config.habits.length, 1)
  assert.equal(errors.length, 6)
  assert.ok(core.normalizeConfig(null).errors.length > 0)
})

test('auto hues are stable per id and kept apart', () => {
  const names = ['sleep', 'read', 'gym', 'water', 'meditate', 'journal', 'walk', 'stretch']
  const make = (list) => core.normalizeConfig({ habits: list }).config.habits
  const habits = make(names)
  assert.ok(habits.every((h) => Number.isInteger(h.hue) && h.hue >= 0 && h.hue < 360))
  // same id + same neighbours -> same hue, run after run
  assert.deepEqual(make(names).map((h) => h.hue), habits.map((h) => h.hue))
  // a lone habit's hue depends only on its id
  assert.equal(make(['sleep'])[0].hue, make(['sleep'])[0].hue)
  const gap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
  const minGap = 360 / (names.length * 1.5)
  for (let i = 0; i < habits.length; i++)
    for (let j = i + 1; j < habits.length; j++)
      assert.ok(gap(habits[i].hue, habits[j].hue) >= minGap - 1, `${names[i]} vs ${names[j]}`)
})

test('explicit color wins and gets no hue; blanks do not count toward spacing', () => {
  const [a, b] = core.normalizeConfig({ habits: [{ id: 'a', name: 'a', color: '#fff' }, 'b'] }).config.habits
  assert.equal(a.hue, null)
  assert.equal(a.color, '#fff')
  assert.equal(b.hue, core.assignHues([{ id: 'b', color: null }]).b)
})

test('dayKey honours day_starts_at', () => {
  const late = new Date(2026, 9, 25, 2, 30)
  assert.equal(core.dayKey(late, '00:00'), '2026-10-25')
  assert.equal(core.dayKey(late, '04:00'), '2026-10-24')
})

test('weekdayIndex follows week_starts', () => {
  // 2026-10-25 is a Sunday
  assert.equal(core.weekdayIndex('2026-10-25', 'monday'), 6)
  assert.equal(core.weekdayIndex('2026-10-26', 'monday'), 0)
  assert.equal(core.weekdayIndex('2026-10-25', 'sunday'), 0)
  assert.equal(core.normalizeConfig({ habits: ['a'], week_starts: 'friday' }).errors.length, 1)
  assert.equal(core.normalizeConfig({ habits: ['a'] }).config.week_starts, 'monday')
})

test('lastNDays is oldest-first and crosses month and DST boundaries', () => {
  assert.deepEqual(core.lastNDays('2026-03-02', 4), ['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02'])
  const days = core.lastNDays('2026-11-02', 5) // US DST ends 2026-11-01
  assert.deepEqual(days, ['2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02'])
})

test('replayLog: last event wins, bad lines are skipped, clock order beats file order', () => {
  const log = [
    '{"t":1,"h":"a","d":"2026-10-25","v":1}',
    'garbage{',
    '{"t":3,"h":"a","d":"2026-10-25","v":0}',
    '{"t":2,"h":"a","d":"2026-10-25","v":2}', // older than the v:0 above
    '{"t":5,"h":"b","d":"2026-10-24","v":9}', // invalid value
    '{"t":6,"h":"b","d":"2026-10-24","v":1}',
    '{"t":6,"h":"b","d":"2026-10-24","v":2}', // same t: line order decides
  ].join('\n')
  assert.deepEqual(core.replayLog(log), { a: { '2026-10-25': 0 }, b: { '2026-10-24': 2 } })
})

test('parseReadOutput splits config from log and survives bad JSON', () => {
  const ok = core.parseReadOutput(
    '{"habits":["x"]}\n' + core.LOG_MARKER + '\n{"t":1,"h":"x","d":"2026-10-25","v":1}\n',
  )
  assert.deepEqual(ok.errors, [])
  assert.equal(ok.values.x['2026-10-25'], 1)
  const bad = core.parseReadOutput('{nope\n' + core.LOG_MARKER + '\n')
  assert.match(bad.errors[0], /not valid JSON/)
})

test('nextValue cycles empty -> done -> skipped -> empty', () => {
  assert.deepEqual([0, 1, 2].map(core.nextValue), [1, 2, 0])
})

test('pending taps override the log until the log catches up or they expire', () => {
  const values = { a: { '2026-10-25': 0 } }
  const key = core.cellKey('a', '2026-10-25')
  const pending = { [key]: { value: 1, t: 1000 } }
  assert.equal(core.effectiveValue(values, pending, 'a', '2026-10-25'), 1)
  assert.deepEqual(core.prunePending(pending, values, 2000), pending)
  assert.deepEqual(core.prunePending(pending, { a: { '2026-10-25': 1 } }, 2000), {})
  assert.deepEqual(core.prunePending(pending, values, 1000 + 20000), {})
})

test('streak counts consecutive DONE days; skipped bridges, open today does not break', () => {
  const v = { a: { '2026-10-25': 1, '2026-10-24': 2, '2026-10-23': 1, '2026-10-22': 1 } }
  assert.equal(core.streak(v, 'a', '2026-10-25'), 3)
  const open = { a: { '2026-10-24': 1, '2026-10-23': 1 } }
  assert.equal(core.streak(open, 'a', '2026-10-25'), 2)
  assert.equal(core.streak({}, 'a', '2026-10-25'), 0)
})

test('dailies-log.sh appends valid events and rejects bad input; read.sh round-trips', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dailies-test-'))
  const env = { ...process.env, DAILIES_DATA_DIR: dir, XDG_CONFIG_HOME: dir, DAILIES_CONFIG: '' }
  const log = (...args) => execFileSync('bash', [path.join(bin, 'dailies-log.sh'), ...args], { env, stdio: 'pipe' })

  log('go-to-sleep', '2026-10-25', '1', '1000')
  log('go-to-sleep', '2026-10-25', '2', '2000')
  assert.throws(() => log('bad id; rm -rf /', '2026-10-25', '1'))
  assert.throws(() => log('x', '2026-10-25', '7'))
  assert.throws(() => log('x', 'yesterday', '1'))

  const files = fs.readdirSync(dir)
  assert.equal(files.length, 1)
  assert.match(files[0], /^log-.+\.jsonl$/)
  assert.equal(fs.readFileSync(path.join(dir, files[0]), 'utf8').trim().split('\n').length, 2)

  const out = execFileSync('bash', [path.join(bin, 'dailies-read.sh')], { env }).toString()
  const parsed = core.parseReadOutput(out)
  assert.deepEqual(parsed.errors, [])
  assert.equal(parsed.values['go-to-sleep']['2026-10-25'], 2)
  fs.rmSync(dir, { recursive: true })
})

test('n_future, show_event_count and calendar_refresh_minutes validate with defaults', () => {
  const ok = core.normalizeConfig({ habits: ['a'] }).config
  assert.equal(ok.n_future, 0)
  assert.equal(ok.show_event_count, true)
  assert.equal(ok.calendar_refresh_minutes, 30)
  assert.deepEqual(ok.calendars, [])

  const set = core.normalizeConfig({ habits: ['a'], n_future: 7, show_event_count: false, calendar_refresh_minutes: 60 })
  assert.deepEqual(set.errors, [])
  assert.equal(set.config.n_future, 7)
  assert.equal(set.config.show_event_count, false)

  const bad = core.normalizeConfig({ habits: ['a'], n_future: -1, show_event_count: 'yes', calendar_refresh_minutes: 1 })
  assert.equal(bad.errors.length, 3)
  assert.equal(bad.config.n_future, 0)
})

test('calendars: strings or objects, ids, hues, and errors that never echo the url', () => {
  const secret = 'https://p01-caldav.icloud.com/published/2/SECRET-TOKEN'
  const { config, errors } = core.normalizeConfig({
    habits: ['a'],
    calendars: [
      'webcal://p01-caldav.icloud.com/published/2/abc',
      { name: 'Work', url: secret },
      { name: 'Home', url: 'https://x.test/h.ics', color: '#fff' },
    ],
  })
  assert.deepEqual(errors, [])
  const [bare, work, home] = config.calendars
  assert.match(bare.id, /^cal-[0-9a-f]{8}$/)
  assert.equal(bare.name, null) // taken from the feed once downloaded
  assert.equal(work.id, 'work')
  assert.ok(Number.isInteger(work.hue) && work.hue !== bare.hue)
  assert.equal(home.hue, null)
  assert.equal(home.color, '#fff')
  // stable ids across runs
  assert.equal(core.normalizeConfig({ habits: ['a'], calendars: ['webcal://p01-caldav.icloud.com/published/2/abc'] }).config.calendars[0].id, bare.id)

  const broken = core.normalizeConfig({
    habits: ['a'],
    calendars: [{ name: 'x', url: 'ftp://nope' }, { name: 'y', url: secret + ' with space' }, { name: 'Work', url: secret }, { name: 'work', url: secret }, 7],
  })
  assert.equal(broken.errors.length, 4)
  assert.ok(!broken.errors.join('\n').includes('SECRET-TOKEN'), 'error messages must not leak the secret link')
  assert.equal(core.normalizeConfig({ habits: ['a'], calendars: 'nope' }).errors.length, 1)
})

test('dayRange appends future days after today', () => {
  assert.deepEqual(core.dayRange('2026-10-30', 3, 3), ['2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02'])
  assert.deepEqual(core.dayRange('2026-10-30', 2, 0), ['2026-10-29', '2026-10-30'])
  assert.equal(core.addDays('2026-12-31', 1), '2027-01-01')
})

test('highlight_today defaults on and validates as a boolean', () => {
  assert.equal(core.normalizeConfig({ habits: ['a'] }).config.highlight_today, true)
  const off = core.normalizeConfig({ habits: ['a'], highlight_today: false })
  assert.deepEqual(off.errors, [])
  assert.equal(off.config.highlight_today, false)
  const bad = core.normalizeConfig({ habits: ['a'], highlight_today: 'yes' })
  assert.equal(bad.errors.length, 1)
  assert.equal(bad.config.highlight_today, true)
})

test('cornerOffsets scales the side margin by the screen aspect ratio', () => {
  assert.deepEqual(core.cornerOffsets('bottom_left', 20, 1512, 945), { bottom: 20, left: 32 })
  assert.deepEqual(core.cornerOffsets('top_right', 10, 1920, 1080), { top: 10, right: 18 })
  assert.deepEqual(core.cornerOffsets('bottom_right', 0, 1512, 945), { bottom: 0, right: 0 })
  assert.deepEqual(core.cornerOffsets('top_left', 20, 0, 0), { top: 20, left: 20 }) // size unknown
})

test('dailies-read.sh finds the config in DAILIES_CONFIG, then ~/.config/dailies, then the widget folder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dailies-test-'))
  const xdg = path.join(dir, 'xdg')
  fs.mkdirSync(path.join(xdg, 'dailies'), { recursive: true })
  const read = (extra) => core.parseReadOutput(
    execFileSync('bash', [path.join(bin, 'dailies-read.sh')], {
      env: { ...process.env, DAILIES_DATA_DIR: dir, XDG_CONFIG_HOME: xdg, DAILIES_CONFIG: '', ...extra },
    }).toString(),
  ).config
  const fallback = read({}).n_col // widget folder config.json or config.example.json
  fs.writeFileSync(path.join(xdg, 'dailies', 'config.json'), '{"habits": [], "n_col": 9}')
  assert.equal(read({}).n_col, 9)
  const own = path.join(dir, 'mine.json')
  fs.writeFileSync(own, '{"habits": [], "n_col": 5}')
  assert.equal(read({ DAILIES_CONFIG: own }).n_col, 5)
  assert.equal(read({ DAILIES_CONFIG: path.join(dir, 'missing.json') }).n_col, 9)
  fs.rmSync(path.join(xdg, 'dailies', 'config.json'))
  assert.equal(read({}).n_col, fallback)
  fs.rmSync(dir, { recursive: true })
})

test('quiet_days requires an explicit opt-in and falls back to the full grid', () => {
  const habits = ['Read']
  assert.equal(core.normalizeConfig({ habits }).config.quiet_days, 0)
  for (const quiet_days of [0, 'pill', 1, 4, 60]) {
    const { config, errors } = core.normalizeConfig({ habits, quiet_days })
    assert.deepEqual(errors, [])
    assert.equal(config.quiet_days, quiet_days)
  }
  for (const quiet_days of [true, -1, 1.5, 61, '4']) {
    const { config, errors } = core.normalizeConfig({ habits, quiet_days })
    assert.equal(config.quiet_days, 0)
    assert.ok(errors.some((error) => error.includes('quiet_days')))
  }
})
