#!/usr/bin/env python3
"""Find an on-screen element in a uiautomator dump and print its centre: ui.py dump.xml <regex>.
Matches the element's text or content description (accessibility label), or, for "#home-map", its testID.

The tab bar floats over the screen (content shows beneath it), so a card running under the bar is
tapped on its part above the bar, as a person would; the bar's own tabs are tapped as they are.
An element holding smaller buttons of its own is tapped on a part that is only its own."""
import re, sys, xml.etree.ElementTree as ET

TABS = {'Home', 'Journeys', 'Feed', 'Discover', 'My Pins', 'Profile'}
# exact case first; then any case, for Android dialog buttons shown in capitals (ARRANGE, REPORT THIS POST)
by_id = sys.argv[2][1:] if sys.argv[2].startswith('#') else None
pats = [re.compile(sys.argv[2]), re.compile(sys.argv[2], re.IGNORECASE)] if not by_id else [re.compile(by_id)]
nodes = list(ET.parse(sys.argv[1]).iter('node'))
box = lambda n: tuple(map(int, re.findall(r'\d+', n.get('bounds') or '[0,0][0,0]')))
screen_h = max((box(n)[3] for n in nodes), default=0)
tab_cells = [box(n)[1] for n in nodes if re.search(r'(:id/|^)tab-(home|journeys|feed|discover|pins|profile)$', n.get('resource-id') or '')]
tab_tops = [box(n)[1] for n in nodes if (n.get('text') or '') in TABS and box(n)[1] > screen_h * 0.75]
bar_top = min(tab_cells) if len(tab_cells) >= 4 else min(tab_tops) - 40 if len(tab_tops) >= 4 else None  # the capsule starts a little above its labels

for pat in pats:
  for node in nodes:
      text, desc = node.get('text') or '', node.get('content-desc') or ''
      # "text|label", the text alone (a tab's label: "^My Pins$" must match "My Pins", not "My Pins|"),
      # or the label alone (buttons that expose their words only as a label)
      hit = pat.fullmatch((node.get('resource-id') or '').split(':id/')[-1]) if by_id else pat.search(text + '|' + desc) or (text and pat.search(text)) or (desc and not text and pat.search(desc))
      if hit:
          x1, y1, x2, y2 = box(node)
          if bar_top and text not in TABS and y1 < bar_top < y2:
              y2 = bar_top - 10
          # a card holding its own buttons (a board's cover photo opens the gallery, the rest opens the
          # board) is tapped where only the card answers: the point nearest its centre that isn't on one
          inner = [box(c) for c in node.iter('node') if c is not node and c.get('clickable') == 'true']
          cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
          free = lambda x, y: not any(a <= x <= c and b <= y <= d for a, b, c, d in inner)
          if inner and not free(cx, cy):
              pts = [(x1 + (x2 - x1) * i // 12, y1 + (y2 - y1) * j // 12) for i in range(1, 12) for j in range(1, 12)]
              pts = sorted((p for p in pts if free(*p)), key=lambda p: (p[0] - cx) ** 2 + (p[1] - cy) ** 2)
              if pts:
                  cx, cy = pts[0]
          print(cx, cy)
          sys.exit(0)
sys.exit(1)
