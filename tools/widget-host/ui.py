#!/usr/bin/env python3
"""Find an on-screen element in a uiautomator dump and print its centre: ui.py dump.xml <regex>.
Matches the element's text or content description (accessibility label).

The tab bar floats over the screen (content shows beneath it), so a card running under the bar is
tapped on its part above the bar, as a person would; the bar's own tabs are tapped as they are."""
import re, sys, xml.etree.ElementTree as ET

TABS = {'Home', 'Journeys', 'Feed', 'Discover', 'My Pins', 'Profile'}
pat = re.compile(sys.argv[2])
nodes = list(ET.parse(sys.argv[1]).iter('node'))
box = lambda n: tuple(map(int, re.findall(r'\d+', n.get('bounds') or '[0,0][0,0]')))
screen_h = max((box(n)[3] for n in nodes), default=0)
tab_tops = [box(n)[1] for n in nodes if (n.get('text') or '') in TABS and box(n)[1] > screen_h * 0.75]
bar_top = min(tab_tops) - 40 if len(tab_tops) >= 4 else None  # the capsule starts a little above its labels

for node in nodes:
    text, desc = node.get('text') or '', node.get('content-desc') or ''
    # "text|label", or the label alone (buttons that expose their words only as a label)
    if pat.search(text + '|' + desc) or (desc and not text and pat.search(desc)):
        x1, y1, x2, y2 = box(node)
        if bar_top and text not in TABS and y1 < bar_top < y2:
            y2 = bar_top - 10
        print((x1 + x2) // 2, (y1 + y2) // 2)
        sys.exit(0)
sys.exit(1)
