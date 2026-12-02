#!/bin/zsh
# usage: sc.sh dy name  -> focus, scroll by dy (neg = down), snapshot
cd ~/Documents/Claude/money-clone
agent-desktop focus-window --app "iPhone Mirroring" >/dev/null 2>&1; sleep 0.7
read X Y <<< $(agent-desktop list-windows --app "iPhone Mirroring" | python3 -c "import sys,json;b=json.load(sys.stdin)['data'][0]['bounds'];print(int(b['x']+b['width']/2),int(b['y']+b['height']/2))")
scripts/scroll $X $Y $1; sleep 1.2; scripts/snap.sh $2
