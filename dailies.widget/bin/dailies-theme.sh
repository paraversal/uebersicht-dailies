#!/bin/bash
# Print the active theme from the global theme index (~/.config/themes) after a marker
# line: "---DAILIES-THEME--- <id>", the scheme's JSON, "---DAILIES-ROLES---", roles.json.
# Prints nothing when there is no theme index, so the widget keeps its built-in colors.
#
# $1: a theme id to pin, or "system" (default): the theme apps set to "System" show for
# the current macOS appearance, from current.json, then defaults.json, then the first.
choice="${1:-system}"
appearance=light
[ "$(defaults read -g AppleInterfaceStyle 2>/dev/null)" = Dark ] && appearance=dark

themes="$HOME/.config/themes"
[ -n "$XDG_CONFIG_HOME" ] && themes="$XDG_CONFIG_HOME/themes"
[ -n "$THEMES_DIR" ] && themes="$THEMES_DIR"
state="$HOME/.local/state/themes"
[ -n "$XDG_STATE_HOME" ] && state="$XDG_STATE_HOME/themes"
[ -n "$THEMES_STATE_DIR" ] && state="$THEMES_STATE_DIR"
[ -d "$themes/schemes" ] || exit 0

id="$choice"
[ -f "$themes/schemes/$id.json" ] || id=
for f in "$state/current.json" "$themes/defaults.json"; do
  [ -n "$id" ] && break
  id=$(plutil -extract "$appearance" raw -o - "$f" 2>/dev/null)
  [ -f "$themes/schemes/$id.json" ] || id=
done
[ -n "$id" ] || id=$(ls "$themes/schemes" | sed -n 's/\.json$//p' | head -n 1)
[ -n "$id" ] || exit 0

echo
echo "---DAILIES-THEME--- $id"
cat "$themes/schemes/$id.json"
echo
echo "---DAILIES-ROLES---"
cat "$themes/roles.json" 2>/dev/null
exit 0
