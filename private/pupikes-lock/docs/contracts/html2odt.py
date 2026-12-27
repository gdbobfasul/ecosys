# -*- coding: utf-8 -*-
# Version: 1.0252
# Прави .odt директно от моя ограничен HTML (h1,h2,p,ul/li,table,b,span.l), с правилен UTF-8 (кирилица).
import sys, os, re, glob, zipfile, html as H
from html.parser import HTMLParser

def esc(s): return H.escape(s, quote=False)

class Doc(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out=[]; self.stack=[]; self.cur=None; self.bold=0; self.blank=0
        self.row=None; self.cell=None; self.table=None; self.ncols=0; self.hdr=False
    def text(self, t):
        if self.cur is None: return
        t=esc(t)
        if self.bold: t='<text:span text:style-name="B">%s</text:span>'%t
        self.cur.append(t)
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if tag in('h1','h2'): self.cur=[]; self.curtag=tag
        elif tag=='p': self.cur=[]; self.curtag='p'; self.keep=a.get('class')=='decl'
        elif tag=='li': self.cur=[]; self.curtag='li'
        elif tag in('b','strong'): self.bold+=1
        elif tag=='span' and a.get('class')=='l':
            if self.cur is not None: self.cur.append('<text:span text:style-name="UL">%s</text:span>'%('\u00a0'*(62 if (self.curtag=='cell' and not ''.join(self.cur).strip()) else 34)))
        elif tag=='table': self.table=[]; self.ncols=0
        elif tag=='tr': self.row=[]
        elif tag in('td','th'): self.cell=[]; self.cur=[]; self.curtag='cell'; self.hdr=(tag=='th')
    def handle_data(self, d):
        if d.strip() or (self.cur is not None and d==' '): self.text(d)
    def handle_endtag(self, tag):
        if tag in('h1','h2'):
            lvl='1' if tag=='h1' else '2'; st='H1' if tag=='h1' else 'H2'
            self.out.append('<text:h text:style-name="%s" text:outline-level="%s">%s</text:h>'%(st,lvl,''.join(self.cur))); self.cur=None
        elif tag=='p':
            self.out.append('<text:p text:style-name="%s">%s</text:p>'%('PK' if self.keep else 'P',''.join(self.cur))); self.cur=None
        elif tag=='li':
            self.out.append('<text:list-item><text:p text:style-name="LI">%s</text:p></text:list-item>'%''.join(self.cur)); self.cur=None
        elif tag=='ul':
            pass
        elif tag in('b','strong'): self.bold=max(0,self.bold-1)
        elif tag in('td','th'):
            self.cell=''.join(self.cur) if self.cur else ''; self.row.append((self.hdr,self.cell)); self.cur=None
        elif tag=='tr':
            self.table.append(self.row); self.ncols=max(self.ncols,len(self.row)); self.row=None
        elif tag=='table':
            self.out.append(self.render_table(self.table,self.ncols)); self.table=None
    def handle_startendtag(self, tag, attrs):
        if tag=='span': self.handle_starttag(tag,attrs)
    def render_table(self, rows, n):
        s=['<table:table table:style-name="Tbl">','<table:table-column table:number-columns-repeated="%d"/>'%n]
        for r in rows:
            s.append('<table:table-row table:style-name="TR">')
            for i in range(n):
                hdr,txt=(r[i] if i<len(r) else (False,''))
                st='TH' if hdr else 'TD'; cst='TcTH' if hdr else 'TcTD'
                s.append('<table:table-cell table:style-name="%s" office:value-type="string"><text:p text:style-name="%s">%s</text:p></table:table-cell>'%(cst,st,txt))
            s.append('</table:table-row>')
        s.append('</table:table>')
        return ''.join(s)

STYLES=('<office:automatic-styles>'
'<text:list-style style:name="L"><text:list-level-style-bullet text:level="1" text:bullet-char="\u2022"><style:list-level-properties text:space-before="0.2cm" text:min-label-width="0.5cm"/></text:list-level-style-bullet></text:list-style>'
'<style:style style:name="H1" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-left="0cm" fo:text-indent="0cm" fo:margin-top="0.3cm" fo:margin-bottom="0.2cm" fo:border-bottom="0.06cm solid #333333" fo:padding-bottom="0.1cm" fo:keep-with-next="always"/><style:text-properties fo:text-transform="uppercase" fo:font-size="18pt" fo:font-weight="bold" style:font-size-asian="18pt" style:font-weight-asian="bold" style:font-size-complex="18pt" style:font-weight-complex="bold"/></style:style>'
'<style:style style:name="H2" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-left="0cm" fo:text-indent="0cm" fo:margin-top="0.3cm" fo:margin-bottom="0.12cm" fo:keep-with-next="always"/><style:text-properties fo:font-size="15pt" fo:font-weight="bold" style:font-size-asian="15pt" style:font-weight-asian="bold" style:font-size-complex="15pt" style:font-weight-complex="bold"/></style:style>'
'<style:style style:name="H2N" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-left="0cm" fo:text-indent="0cm" fo:margin-top="0.3cm" fo:margin-bottom="0.12cm" fo:keep-with-next="always" fo:break-before="page"/><style:text-properties fo:font-size="15pt" fo:font-weight="bold" style:font-size-asian="15pt" style:font-weight-asian="bold" style:font-size-complex="15pt" style:font-weight-complex="bold"/></style:style>'
'<style:style style:name="P" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-top="0.1cm" fo:margin-bottom="0.1cm"/></style:style>'
'<style:style style:name="TR" style:family="table-row"><style:table-row-properties fo:keep-together="always"/></style:style>'
'<style:style style:name="PK" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-top="0.1cm" fo:margin-bottom="0.1cm" fo:keep-with-next="always"/></style:style>'
'<style:style style:name="LI" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-top="0.05cm" fo:margin-bottom="0.05cm"/></style:style>'
'<style:style style:name="TD" style:family="paragraph" style:parent-style-name="Standard"/>'
'<style:style style:name="TH" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"/></style:style>'
'<style:style style:name="B" style:family="text"><style:text-properties fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"/></style:style>'
'<style:style style:name="UL" style:family="text"><style:text-properties style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>'
'<style:style style:name="TcTH" style:family="table-cell"><style:table-cell-properties fo:border="0.002cm solid #999999" fo:padding="0.1cm" fo:background-color="#eef0f3"/></style:style>'
'<style:style style:name="TcTD" style:family="table-cell"><style:table-cell-properties fo:border="0.002cm solid #999999" fo:padding="0.1cm"/></style:style>'
'<style:style style:name="Tbl" style:family="table"><style:table-properties style:width="17cm" table:align="margins" fo:margin-top="0.15cm" fo:margin-bottom="0.15cm"/></style:style>'
'</office:automatic-styles>')

def content_xml(styles, body):
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
      '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
      'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" '
      'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" '
      'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" '
      'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" '
      'office:version="1.2">'+styles+'<office:body><office:text>'+body+'</office:text></office:body></office:document-content>')

MANIFEST=('<?xml version="1.0" encoding="UTF-8"?>\n<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">'
 '<manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>'
 '<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>'
 '<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>'
 '<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>'
 '</manifest:manifest>')
STYLES_XML=('<?xml version="1.0" encoding="UTF-8"?>\n<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
 'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">'
 '<office:styles><style:default-style style:family="paragraph"><style:text-properties fo:font-family="&apos;Times New Roman&apos;" style:font-family-generic="roman" fo:font-size="14pt" fo:language="bg" fo:country="BG" style:font-size-asian="14pt" style:font-size-complex="14pt"/></style:default-style>'
 '<style:style style:name="Standard" style:family="paragraph" style:class="text"><style:text-properties fo:font-size="14pt" fo:language="bg" fo:country="BG"/></style:style></office:styles>'
 '<office:automatic-styles><style:page-layout style:name="A4"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" fo:margin-top="1.8cm" fo:margin-bottom="1.8cm" fo:margin-left="2cm" fo:margin-right="2cm"/><style:footer-style><style:header-footer-properties fo:min-height="1.2cm" fo:margin-top="0.5cm"/></style:footer-style></style:page-layout>'
 '<style:style style:name="Foot" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:padding-top="0.25cm" fo:border-top="0.02cm solid #333333" fo:border-bottom="none" fo:border-left="none" fo:border-right="none"><style:tab-stops><style:tab-stop style:position="17cm" style:type="right"/></style:tab-stops></style:paragraph-properties></style:style></office:automatic-styles>'
 '<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="A4"><style:footer><text:p text:style-name="Foot">@SIGN@<text:tab/>Страница <text:page-number text:select-page="current">1</text:page-number> от <text:page-count>1</text:page-count></text:p></style:footer></style:master-page></office:master-styles></office:document-styles>')
META_XML=('<?xml version="1.0" encoding="UTF-8"?>\n<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
 'xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" office:version="1.2"><office:meta></office:meta></office:document-meta>')

def group_lists(body):
    # обгръща серия от съседни list-item в <text:list>
    return re.sub(r'(?:<text:list-item>.*?</text:list-item>)+',
                  lambda m: '<text:list text:style-name="L">'+m.group(0)+'</text:list>', body, flags=re.S)

def build(htmlfile, odtfile):
    with open(htmlfile, encoding='utf-8') as f: html=f.read()
    body_m=re.search(r'<body[^>]*>(.*)</body>', html, re.S); src=body_m.group(1)
    d=Doc(); d.feed(src)
    body=group_lists(''.join(d.out))
    # плащането и подписите: цели на своя страница
    body,n=re.subn(r'"H2"( text:outline-level="2">(?:Заплащане и подпис|Описание и цени по ценоразпис)<)', r'"H2N"\1', body); assert n>=1, odtfile
    content=content_xml(STYLES, body)
    with zipfile.ZipFile(odtfile,'w') as z:
        # mimetype първо, без компресия
        zi=zipfile.ZipInfo('mimetype'); zi.compress_type=zipfile.ZIP_STORED
        z.writestr(zi,'application/vnd.oasis.opendocument.text')
        z.writestr('META-INF/manifest.xml', MANIFEST)
        z.writestr('content.xml', content)
        # подписва се всяка страница
        z.writestr('styles.xml', STYLES_XML.replace('@SIGN@', 'Подпис на курсиста: ______________________' if re.search(r'Dogovor-0[1-6]', odtfile) else 'Подпис на клиента: ______________________'))
        z.writestr('meta.xml', META_XML)

d=sys.argv[1]
for f in sorted(glob.glob(os.path.join(d,'Dogovor-*.html'))):
    build(f, f[:-5]+'.odt')
print('ODT готови:', len(glob.glob(os.path.join(d,'*.odt'))))
