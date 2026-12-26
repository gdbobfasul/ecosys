# -*- coding: utf-8 -*-
# Version: 1.0252
# Чете ценовите документи ../12-dokumenta/NN-*.odt → JSON с таблиците и редовете текст. Оттук договорите вземат цените.
import sys, os, glob, json, zipfile
import xml.etree.ElementTree as E
T = '{urn:oasis:names:tc:opendocument:xmlns:table:1.0}'; X = '{urn:oasis:names:tc:opendocument:xmlns:text:1.0}'
def text(e):
    s = e.text or ''
    for c in e: s += (' ' if c.tag in (X + 's', X + 'tab', X + 'line-break') else '' if c.tag == X + 'tracked-changes' else text(c)) + (c.tail or '')
    return s
one = lambda e: ' '.join(text(e).split())
out = {}
for f in glob.glob(os.path.join(sys.argv[1], '[0-9][0-9]-*.odt')):
    n = int(os.path.basename(f)[:2])
    if n in out: sys.exit('Два ценови документа с номер %02d' % n)
    r = E.fromstring(zipfile.ZipFile(f).read('content.xml'))
    out[n] = {'file': os.path.basename(f),
        'tables': [[[one(c) for c in q if c.tag == T + 'table-cell'] for q in t.iter(T + 'table-row')] for t in r.iter(T + 'table')],
        'lines': [s for s in (one(p) for p in r.iter() if p.tag in (X + 'p', X + 'h')) if s]}
open(sys.argv[2], 'w', encoding='utf-8').write(json.dumps(out, ensure_ascii=False))
