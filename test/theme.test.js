// Run with: node --test test/
const test = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const theme = require('../dailies.widget/lib/theme.js')
const bin = path.join(__dirname, '..', 'dailies.widget', 'bin')

const palette = (bg, fg) => {
  const p = {}
  for (let i = 0; i < 0x18; i++) p['base' + i.toString(16).toUpperCase().padStart(2, '0')] = '#808080'
  return { ...p, base00: bg, base05: fg, base04: '#999999', base08: '#cc241d' }
}
const DARK = { name: 'Dark', variant: 'dark', palette: palette('#111111', '#eeeeee'), roles: { error: '#ff8678' } }
const LIGHT = { name: 'Light', variant: 'light', palette: palette('#fdf6e3', '#586e75') }

test('resolveTheme merges roles.json, scheme overrides and literal colors', () => {
  const t = theme.resolveTheme('dark', DARK, { 'fg-muted': 'base04', bg: 'base00' })
  assert.equal(t.variant, 'dark')
  assert.equal(t.roles.bg, '#111111')
  assert.equal(t.roles['fg-muted'], '#999999')
  assert.equal(t.roles.error, '#ff8678')
})

test('resolveTheme without roles.json uses the documented default slots', () => {
  const t = theme.resolveTheme('light', LIGHT, null)
  assert.equal(t.variant, 'light')
  assert.equal(t.roles.fg, '#586e75')
  assert.equal(t.roles.error, '#cc241d')
})

test('splitOutput separates the read output from the theme', () => {
  const read = '{"habits":[]}\n---DAILIES-LOG---\n{"a":1}\n'
  const out = read + '\n---DAILIES-THEME--- dark\n' + JSON.stringify(DARK) + '\n---DAILIES-ROLES---\n{}\n'
  const { rest, theme: t } = theme.splitOutput(out)
  assert.equal(rest, read)
  assert.equal(t.id, 'dark')
  assert.equal(t.roles.fg, '#eeeeee')
})

test('splitOutput without a theme section or with a broken scheme gives no theme', () => {
  assert.deepEqual(theme.splitOutput('{"habits":[]}\n'), { rest: '{"habits":[]}\n', theme: null })
  const broken = theme.splitOutput('x\n---DAILIES-THEME--- d\n{"palette": \n---DAILIES-ROLES---\n{}')
  assert.equal(broken.rest, 'x')
  assert.equal(broken.theme, null)
  const badRoles = theme.splitOutput('x\n---DAILIES-THEME--- d\n' + JSON.stringify(DARK) + '\n---DAILIES-ROLES---\n{oops')
  assert.equal(badRoles.theme.roles.bg, '#111111')
})

test('themeCss keeps the glass look and follows the variant', () => {
  assert.equal(theme.themeCss(null), '')
  const dark = theme.themeCss(theme.resolveTheme('d', DARK, null))
  assert.match(dark, /--bg: color-mix\(in srgb, #111111 55%, transparent\);/)
  assert.match(dark, /--l: 0.8;/)
  assert.match(dark, /--error: #ff8678;/)
  const light = theme.themeCss(theme.resolveTheme('l', LIGHT, null))
  assert.match(light, /--bg: color-mix\(in srgb, #fdf6e3 60%, transparent\);/)
  assert.match(light, /--l: 0.68;/)
  assert.match(light, /color-scheme: light;/)
})

// The script reads the real macOS appearance, so these fixtures make both appearances
// resolve the same way.
const themeDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dailies-theme-'))
  fs.mkdirSync(path.join(dir, 'themes', 'schemes'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'state'))
  fs.writeFileSync(path.join(dir, 'themes', 'schemes', 'aaa.json'), JSON.stringify(LIGHT))
  fs.writeFileSync(path.join(dir, 'themes', 'schemes', 'dark.json'), JSON.stringify(DARK))
  fs.writeFileSync(path.join(dir, 'themes', 'roles.json'), '{"bg": "base00"}')
  return dir
}
const runScript = (dir, ...args) =>
  execFileSync('bash', [path.join(bin, 'dailies-theme.sh'), ...args], {
    env: { ...process.env, THEMES_DIR: path.join(dir, 'themes'), THEMES_STATE_DIR: path.join(dir, 'state') },
    encoding: 'utf8',
  })

test('dailies-theme.sh resolves current.json, defaults.json, the first theme and a pinned id', () => {
  const dir = themeDir()
  assert.equal(theme.splitOutput(runScript(dir)).theme.id, 'aaa') // first listed
  fs.writeFileSync(path.join(dir, 'themes', 'defaults.json'), '{"dark": "dark", "light": "dark"}')
  assert.equal(theme.splitOutput(runScript(dir)).theme.id, 'dark')
  fs.writeFileSync(path.join(dir, 'state', 'current.json'), '{"dark": "aaa", "light": "aaa"}')
  assert.equal(theme.splitOutput(runScript(dir)).theme.id, 'aaa')
  fs.writeFileSync(path.join(dir, 'state', 'current.json'), '{"dark": "gone", "light": "gone"}')
  assert.equal(theme.splitOutput(runScript(dir)).theme.id, 'dark') // unknown id: next source
  assert.equal(theme.splitOutput(runScript(dir, 'aaa')).theme.id, 'aaa') // pinned
  const out = theme.splitOutput('{"habits":[]}\n' + runScript(dir))
  assert.equal(out.rest, '{"habits":[]}\n')
})

test('dailies-theme.sh prints nothing without a theme index', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dailies-theme-'))
  assert.equal(runScript(dir), '')
})
