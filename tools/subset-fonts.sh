#!/bin/sh
# v2.21.0: Fira Sans (OFL) reducida a latín + símbolos médicos para el PDF de las hojas de ataque.
# Necesita fonttools (pyftsubset) y Fira Sans instalada. Salida: public/vendor/fonts/
set -e
SRC=${1:-/usr/share/fonts/truetype/google-fonts/ofl/firasans}
OUT=../public/vendor/fonts
U="U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+0192,U+02C6,U+02DA,U+02DC,U+2013-2014,U+2018-201E,U+2020-2022,U+2026,U+2030,U+2032-2033,U+2039-203A,U+20AC,U+2116,U+2122,U+2190-2195,U+21D2,U+2212,U+2248,U+2260,U+2264-2265,U+221E,U+03BC,U+03B1-03B2,U+0394,U+25CF,U+2713,U+2717"
mkdir -p $OUT
for s in Regular SemiBold Bold Italic; do
  pyftsubset $SRC/FiraSans-$s.ttf --unicodes="$U" --output-file=$OUT/FiraSans-$s.ttf --layout-features='kern' --no-hinting
done
cp $SRC/OFL.txt $OUT/OFL.txt
