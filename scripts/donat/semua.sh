#!/bin/sh
# Render semua foto. argv: folder_peta python
P=$1; PY=$2; cd "$(dirname "$0")"
$PY render.py $P hero $P/hero.png 2000 1250 40
$PY render.py $P hero-tegak $P/hero-tegak.png 1000 1500 40
for r in $($PY -c "import json; print(*json.load(open('$P/donat.json'))['flavors'])"); do
  $PY render.py $P potong-$r $P/potong-$r.png 900 800 40
  $PY render.py $P atas-$r $P/atas-$r.png 360 360 32
done
echo BERES
