#!/bin/bash
# Print the widget's config, a marker line, then every machine's log.
# The config is the first that exists of: $DAILIES_CONFIG,
# ${XDG_CONFIG_HOME:-~/.config}/dailies/config.json (e.g. stowed from dotfiles),
# config.json in the widget folder, and finally config.example.json.
widget_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
data_dir="${DAILIES_DATA_DIR:-$HOME/Library/Application Support/Dailies}"

config="$widget_dir/config.example.json"
for f in "$widget_dir/config.json" "${XDG_CONFIG_HOME:-$HOME/.config}/dailies/config.json" "$DAILIES_CONFIG"; do
  [ -n "$f" ] && [ -f "$f" ] && config="$f"
done
cat "$config"

echo
echo "---DAILIES-LOG---"
for f in "$data_dir"/log-*.jsonl; do
  [ -f "$f" ] && cat "$f"
done
exit 0
