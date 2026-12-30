"""Overpass 900 as the app ships it: the letters are untouched; only the line box is evened out, so capitals sit in the
middle of buttons and headings (the original leaves more room below than above).
  pip install fonttools; python3 centre-overpass.py Overpass_900Black.ttf ../../assets/fonts/Overpass_900Black.ttf
Source: npm @expo-google-fonts/overpass 0.4.1 (SIL Open Font License 1.1, assets/fonts/Overpass-LICENCE.txt)."""
import sys
from fontTools.ttLib import TTFont

f = TTFont(sys.argv[1])
up, down = 1900, 500  # of 2000; capitals are 1400 tall, so (up - down) / 2 is half of one
f["hhea"].ascent, f["hhea"].descent, f["hhea"].lineGap = up, -down, 0
o = f["OS/2"]
o.sTypoAscender, o.sTypoDescender, o.sTypoLineGap, o.usWinAscent, o.usWinDescent = up, -down, 0, up, down
f.save(sys.argv[2])
