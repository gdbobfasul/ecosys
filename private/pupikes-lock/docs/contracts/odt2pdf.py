# -*- coding: utf-8 -*-
# Version: 1.0252
# Otvarya vsichki .odt v istinski OpenOffice (otdelen profil) i gi izvezhda v PDF, za da se vidi formatiraneto.
# Puska se s python.exe na OpenOffice: odt2pdf.py <papka s odt> <papka za pdf> <profil>
import sys, os, glob, time, subprocess, uno
from com.sun.star.beans import PropertyValue
src, out, prof = [os.path.abspath(x) for x in sys.argv[1:4]]
if not os.path.isdir(out): os.makedirs(out)
prog = os.path.dirname(os.path.abspath(uno.__file__))
url = 'pipe,name=pupikes_odt2pdf;urp;'
p = subprocess.Popen([os.path.join(prog, 'soffice.exe'), '-headless', '-nologo', '-norestore', '-nofirststartwizard',
    '-env:UserInstallation=' + uno.systemPathToFileUrl(prof), '-accept=' + url])
def pv(n, v):
    x = PropertyValue(); x.Name = n; x.Value = v; return x
ctx = None
for i in range(60):
    try:
        l = uno.getComponentContext()
        r = l.ServiceManager.createInstanceWithContext('com.sun.star.bridge.UnoUrlResolver', l)
        ctx = r.resolve('uno:' + url + 'StarOffice.ComponentContext'); break
    except Exception: time.sleep(1)
if ctx is None: sys.exit('OpenOffice ne startira')
desk = ctx.ServiceManager.createInstanceWithContext('com.sun.star.frame.Desktop', ctx)
try:
    for f in sorted(glob.glob(os.path.join(src, 'Dogovor-*.odt'))):
        d = desk.loadComponentFromURL(uno.systemPathToFileUrl(f), '_blank', 0, (pv('Hidden', True),))
        if d is None: print('NE SE OTVARYA ' + f); continue
        t = os.path.join(out, os.path.basename(f)[:-4] + '.pdf')
        d.storeToURL(uno.systemPathToFileUrl(t), (pv('FilterName', 'writer_pdf_Export'),))
        d.close(True); print('ok ' + os.path.basename(f))
finally:
    try: desk.terminate()
    except Exception: pass
