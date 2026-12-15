#!/bin/sh
# Run this before every push that changes the page. It gives the page, the stylesheet and every
# script the same new ?v= number, so a phone with an old cached file can't mix it with new ones.
cd "$(dirname "$0")" || exit 1
old=$(grep -o 'main.js?v=[0-9]*' index.html | head -1 | tr -dc '0-9')
new=$((old + 1))
sed -i '' -E "s/\?v=[0-9]+/?v=$new/g" index.html js/*.js   # macOS sed; on Linux use: sed -i -E
echo "Version $old -> $new"
