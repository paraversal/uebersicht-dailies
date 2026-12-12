// Colors from the global theme index (~/.config/themes: Base24 schemes plus semantic
// roles). bin/dailies-theme.sh picks the active scheme and prints it after the read
// output; this file splits it off and turns it into the card's CSS variables.
// No DOM, no Übersicht APIs (see test/theme.test.js).

const THEME_MARKER = '\n---DAILIES-THEME---'
const ROLES_MARKER = '\n---DAILIES-ROLES---'

// Role -> palette slot when roles.json is missing (the index's documented defaults).
const ROLE_DEFAULTS = {
  bg: 'base00', 'surface-raised': 'base02', fg: 'base05', 'fg-muted': 'base04', error: 'base08',
}

// A scheme's roles: roles.json, then the scheme's own overrides. A value is a palette
// slot or a literal #hex. Throws on a scheme without a palette.
function resolveTheme(id, scheme, roleMap) {
  const mapping = { ...ROLE_DEFAULTS, ...(roleMap || {}), ...(scheme.roles || {}) }
  const roles = {}
  for (const [role, ref] of Object.entries(mapping)) {
    if (typeof ref !== 'string') continue
    const color = ref.startsWith('#') ? ref : scheme.palette[ref]
    if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) roles[role] = color
  }
  if (!roles.bg || !roles.fg) throw new Error('scheme has no bg/fg')
  return { id, variant: scheme.variant === 'light' ? 'light' : 'dark', roles }
}

// Splits the command output into the read part and the theme. theme is null when there
// is no theme section or it can't be parsed (half-written file): keep the last good one.
function splitOutput(output) {
  const text = String(output || '')
  const at = text.indexOf(THEME_MARKER)
  if (at === -1) return { rest: text, theme: null }
  const rest = text.slice(0, at)
  const headEnd = text.indexOf('\n', at + 1)
  const rolesAt = text.indexOf(ROLES_MARKER, at)
  let theme = null
  try {
    const id = text.slice(at + THEME_MARKER.length, headEnd).trim()
    const scheme = JSON.parse(text.slice(headEnd + 1, rolesAt === -1 ? undefined : rolesAt))
    let roleMap = null
    if (rolesAt !== -1) {
      try {
        roleMap = JSON.parse(text.slice(rolesAt + ROLES_MARKER.length))
      } catch (e) {
        /* no or broken roles.json: the documented defaults apply */
      }
    }
    theme = resolveTheme(id, scheme, roleMap)
  } catch (e) {
    theme = null
  }
  return { rest, theme }
}

// CSS for the card from a theme, or '' for none (the built-in colors, which follow the
// macOS appearance, then apply). Keeps the card's glass look: same translucency as the
// built-in colors, tinted by the theme.
function themeCss(theme) {
  if (!theme) return ''
  const { bg, fg } = theme.roles
  const muted = theme.roles['fg-muted'] || fg
  const error = theme.roles.error || '#ff8a80'
  const light = theme.variant === 'light'
  const mix = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`
  return `.dailies-card {
  --fg: ${fg};
  --muted: ${muted};
  --empty: ${mix(fg, light ? 10 : 14)};
  --skip: ${mix(fg, light ? 28 : 34)};
  --bg: ${mix(bg, light ? 60 : 55)};
  --tip-bg: ${mix(bg, light ? 94 : 92)};
  --edge: ${mix(fg, light ? 8 : 10)};
  --today-bg: ${mix(fg, light ? 5.5 : 7.5)};
  --today-edge: ${mix(fg, light ? 5 : 7)};
  --error: ${error};
  --l: ${light ? 0.68 : 0.8};
  color-scheme: ${theme.variant};
}`
}

module.exports = { THEME_MARKER, ROLES_MARKER, resolveTheme, splitOutput, themeCss }
