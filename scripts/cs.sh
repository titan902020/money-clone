#!/bin/zsh
# usage: cs.sh name -> shots/c_<name>.png (cropped+3x phone area, readable)
cd ~/Documents/Claude/money-clone
~/Documents/Claude/money-clone/scripts/snap.sh $1 >/dev/null
sips -c 640 300 --cropOffset 85 62 shots/$1.png --out shots/c_$1.png >/dev/null; sips -z 1280 600 shots/c_$1.png >/dev/null; echo shots/c_$1.png
