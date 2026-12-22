#!/usr/bin/env python3
"""Find an on-screen element in a uiautomator dump and print its centre: ui.py dump.xml <regex>.
Matches the element's text or content description (accessibility label)."""
import re, sys, xml.etree.ElementTree as ET

pat = re.compile(sys.argv[2])
for node in ET.parse(sys.argv[1]).iter('node'):
    label = (node.get('text') or '') + '|' + (node.get('content-desc') or '')
    if pat.search(label):
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', node.get('bounds')))
        print((x1 + x2) // 2, (y1 + y2) // 2)
        sys.exit(0)
sys.exit(1)
