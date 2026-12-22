#!/usr/bin/env python3
"""Find an on-screen element in a uiautomator dump and print its centre: ui.py dump.xml <regex>.
Matches the element's text or content description (accessibility label)."""
import re, sys, xml.etree.ElementTree as ET

pat = re.compile(sys.argv[2])
for node in ET.parse(sys.argv[1]).iter('node'):
    text, desc = node.get('text') or '', node.get('content-desc') or ''
    # "text|label", or the label alone (buttons that expose their words only as a label)
    if pat.search(text + '|' + desc) or (desc and not text and pat.search(desc)):
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', node.get('bounds')))
        print((x1 + x2) // 2, (y1 + y2) // 2)
        sys.exit(0)
sys.exit(1)
