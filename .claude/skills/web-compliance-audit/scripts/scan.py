#!/usr/bin/env python3
"""Mechanická kontrola webu k checklistu web-compliance-audit.

Použitie: python3 scan.py <priečinok s HTML> [--json]
Prejde *.html, vypíše nálezy v Markdowne. Nehodnotí právnu správnosť textov.
"""
import os, re, sys, collections
from html.parser import HTMLParser
from urllib.parse import urlparse

TRACKERS = ['google-analytics.com', 'googletagmanager.com', 'gtag/js', 'connect.facebook.net', 'fbq(',
            'hotjar', 'clarity.ms', 'plausible.io', 'umami', 'matomo', 'va.vercel-scripts.com',
            '/_vercel/insights', 'mixpanel', 'segment.com', 'tiktok.com/i18n', 'linkedin.com/insight']
EMBEDS = ['youtube.com', 'youtu.be', 'player.vimeo.com', 'google.com/maps', 'maps.googleapis.com',
          'open.spotify.com', 'twitter.com/widgets', 'instagram.com/embed', 'calendly.com']
FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'use.typekit.net', 'cdnjs.cloudflare.com',
              'cdn.jsdelivr.net', 'unpkg.com', 'ajax.googleapis.com', 'kit.fontawesome.com']
POLICY_HINTS = {
    'súkromie / privacy': r'(sukromi|ochrana-?udaj|privacy|gdpr)',
    'obchodné podmienky / terms': r'(obchodne-?podmienky|podmienky|terms|vop)',
    'cookies': r'cookie',
    'odstúpenie / reklamácie / refund': r'(odstup|reklam|refund|vratenie|return)',
}
CLAIMS = r'(najlepš|najrýchlej|č\. ?1|#1|100 ?%|garantuj|certifikovan|iso ?\d|bez rizika|zadarmo navždy|overen[ée]|spokojn\w+ klient|\d+\+? (spokojn|klient|projekt))'
REVIEWS = r'(recenzi|hodnoten|testimonial|review|referenci|\u2605|⭐)'
BUSINESS = {'IČO': r'IČO', 'DIČ / IČ DPH': r'(DIČ|IČ DPH|VAT)', 'sídlo / adresa': r'(sídlo|so sídlom|adresa)',
            'register': r'(obchodn\w+ register|OR SR|zapísan)'}


class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.imgs = []; self.inputs = []; self.labels_for = set(); self.in_label = 0
        self.label_inputs = set(); self.buttons = []; self.links = []; self.externals = []
        self.forms = 0; self.h1 = 0; self.lang = ''; self.title = False; self.has_title = False
        self.stack = []; self.text = []; self.ids = set(); self.skip = False; self.mailto = 0
        self.checkboxes = 0; self.iframes = []; self.pos = None; self.cur = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs); line = self.getpos()[0]
        for k in ('src', 'href', 'action'):
            v = a.get(k, '')
            if v.startswith('//') or v.startswith('http'):
                h = urlparse(v if not v.startswith('//') else 'https:' + v).netloc
                if tag in ('script', 'link', 'img', 'iframe', 'source', 'form') and k in ('src', 'href', 'action'):
                    if not (tag == 'link' and a.get('rel') in ('canonical', 'alternate')):
                        self.externals.append((tag, v, line))
        if tag == 'html': self.lang = a.get('lang', '')
        if tag == 'title': self.has_title = True
        if tag == 'h1': self.h1 += 1
        if tag == 'form': self.forms += 1
        if tag == 'img':
            self.imgs.append((a.get('src', ''), a.get('alt'), line))
        if tag == 'iframe': self.iframes.append((a.get('src', ''), line))
        if tag == 'label':
            self.in_label += 1
            if a.get('for'): self.labels_for.add(a['for'])
        if tag in ('input', 'textarea', 'select'):
            t = a.get('type', 'text')
            if t == 'checkbox': self.checkboxes += 1
            if t not in ('hidden', 'submit', 'button', 'image', 'reset'):
                lab = self.in_label > 0 or a.get('aria-label') or a.get('aria-labelledby') or a.get('title')
                self.inputs.append({'id': a.get('id'), 'name': a.get('name'), 'type': t, 'labelled': bool(lab),
                                    'hidden': 'aria-hidden' in a or a.get('tabindex') == '-1', 'line': line,
                                    'ph': a.get('placeholder')})
        if tag in ('button', 'a'):
            self.cur = {'tag': tag, 'aria': a.get('aria-label') or a.get('title'), 'text': '', 'href': a.get('href', ''),
                        'line': line, 'img_alt': False}
            if tag == 'a' and a.get('href', '').startswith('mailto:'): self.mailto += 1
        if tag == 'svg' and self.cur is not None: self.cur['svg'] = True
        if tag == 'img' and self.cur is not None and a.get('alt'): self.cur['img_alt'] = True
        if tag in ('script', 'style'): self.skip = True

    def handle_endtag(self, tag):
        if tag == 'label': self.in_label = max(0, self.in_label - 1)
        if tag in ('script', 'style'): self.skip = False
        if tag in ('button', 'a') and self.cur and self.cur['tag'] == tag:
            self.buttons.append(self.cur); self.cur = None

    def handle_data(self, d):
        if self.skip: return
        self.text.append(d)
        if self.cur is not None: self.cur['text'] += d


def line_of(text, pat, flags=0):
    m = re.search(pat, text, flags)
    return text.count('\n', 0, m.start()) + 1 if m else 0


def main():
    if len(sys.argv) < 2:
        print(__doc__); sys.exit(1)
    root = sys.argv[1]
    files = []
    for d, ds, fs in os.walk(root):
        ds[:] = [x for x in ds if x not in ('node_modules', '.git', '.vercel', '.claude')]
        files += [os.path.join(d, f) for f in fs if f.endswith('.html')]
    files.sort()
    out = []; add = out.append
    add('# Výsledok skenera\n')
    add('Prehľadané súbory: %d v `%s`\n' % (len(files), root))

    names = [os.path.basename(f).lower() for f in files]
    add('## Dokumenty (položky 1, 2, 3, 5)\n')
    for k, rx in POLICY_HINTS.items():
        hit = [n for n in names if re.search(rx, n)]
        add('- %s: %s' % (k, ', '.join(hit) if hit else '**nenájdený súbor**'))
    # cookie lišta / analytika v celom repe
    alltext = ''
    for f in files:
        alltext += open(f, encoding='utf-8', errors='ignore').read()
    jsfiles = []
    for d, ds, fs in os.walk(root):
        ds[:] = [x for x in ds if x not in ('node_modules', '.git', '.vercel', '.claude')]
        jsfiles += [os.path.join(d, f) for f in fs if f.endswith('.js')]
    jstext = ''.join(open(f, encoding='utf-8', errors='ignore').read() for f in jsfiles)
    both = alltext + jstext
    add('- cookie lišta / súhlas (kľúčové slová): %s' % ('nájdené' if re.search(r'(cookie.?(banner|consent|lišt)|súhlas s cookies|cookiebot|klaro|onetrust)', both, re.I) else 'nenájdené'))
    add('- document.cookie / localStorage / sessionStorage v JS: %s' % (', '.join(sorted(set(re.findall(r'(document\.cookie|localStorage|sessionStorage)', both)))) or 'nič'))
    add('')

    add('## Sledovanie a tretie strany (položky 8, 9)\n')
    tr = sorted({t for t in TRACKERS if t in both})
    add('- analytika / trackery: %s' % (', '.join(tr) if tr else 'nenájdené'))
    em = sorted({t for t in EMBEDS if t in both})
    add('- vložený obsah: %s' % (', '.join(em) if em else 'nenájdený'))
    hosts = collections.Counter()
    for f in files:
        t = open(f, encoding='utf-8', errors='ignore').read()
        for m in re.finditer(r'<(?:script|link|img|iframe|source)\b[^>]*?(?:src|href)="((?:https?:)?//[^"]+)"', t):
            h = urlparse(m.group(1) if not m.group(1).startswith('//') else 'https:' + m.group(1)).netloc
            if h and not re.search(r'(strananekm|dravio|gridservis)', h): hosts[h] += 1
    for k, v in hosts.most_common():
        add('- cudzia doména pri načítaní stránky: `%s` (%dx)%s' % (k, v, ' — **posiela IP návštevníka tretej strane**' if any(x in k for x in FONT_HOSTS) else ''))
    if not hosts: add('- žiadne cudzie domény pri načítaní stránok')
    add('')

    add('## Po stránkach (položky 6, 7, 10 až 14)\n')
    for f in files:
        t = open(f, encoding='utf-8', errors='ignore').read()
        p = P(); p.feed(t)
        rel = os.path.relpath(f, root)
        nal = []
        if not p.lang: nal.append('chýba `lang` na `<html>`')
        if not p.has_title: nal.append('chýba `<title>`')
        if p.h1 != 1 and 'noindex' not in t[:3000]: nal.append('počet `<h1>`: %d' % p.h1)
        for s, alt, ln in p.imgs:
            if alt is None: nal.append('r.%d obrázok bez `alt`: `%s`' % (ln, s[:60]))
        for i in p.inputs:
            if not i['labelled'] and i['id'] not in p.labels_for and not i['hidden']:
                nal.append('r.%d pole bez popisku (`%s`, %s)%s' % (i['line'], i['name'] or i['id'], i['type'], ' — len placeholder' if i['ph'] else ''))
        for b in p.buttons:
            txt = re.sub(r'\s+', ' ', b['text']).strip()
            if not txt and not b['aria'] and not b['img_alt']:
                nal.append('r.%d %s bez textu aj bez `aria-label` (`%s`)' % (b['line'], b['tag'], b['href'][:40]))
            elif txt and re.fullmatch(r'(klikni(te)? sem|tu|viac|kliknite|more|click here|here)', txt.lower()):
                nal.append('r.%d nejasný popisok „%s“' % (b['line'], txt))
        if p.forms or p.inputs:
            has_priv = re.search(r'(ochrana-sukromia|privacy)', t)
            if p.inputs and not has_priv: nal.append('formulár, ale na stránke nie je odkaz na ochranu súkromia')
            if p.inputs and not p.checkboxes: nal.append('formulár bez zaškrtávacieho políčka (posúdiť, či treba súhlas)')
            if any(x['type'] == 'email' or (x['name'] or '') == 'email' for x in p.inputs) and not re.search(r'(honeypot|u-skryte|tabindex="-1")', t):
                nal.append('e-mailové pole bez viditeľnej ochrany pred robotmi (honeypot)')
        for src, ln in p.iframes: nal.append('r.%d iframe: `%s`' % (ln, src[:70]))
        if re.search(CLAIMS, p.__dict__.get('_', '') or ' '.join(p.text), re.I):
            for m in sorted({m.group(0).lower() for m in re.finditer(CLAIMS, ' '.join(p.text), re.I)})[:6]:
                nal.append('tvrdenie na overenie (16): „%s“' % m)
        if re.search(REVIEWS, ' '.join(p.text), re.I): nal.append('slová o recenziách / referenciách (15), over, že sú skutočné')
        add('### %s' % rel)
        add('\n'.join('- ' + n for n in nal) if nal else '- bez mechanických nálezov')
        add('')

    add('## Údaje o prevádzkovateľovi (položka 17)\n')
    for k, rx in BUSINESS.items():
        add('- %s: %s' % (k, 'nájdené' if re.search(rx, alltext) else '**nenájdené**'))
    add('')
    add('## Čo skener nevie (urob ručne)\n')
    add('- kontrast farieb (12), skutočnosť a licencie obrázkov (18), správnosť textov zásad a podmienok (1, 2, 3, 5), platné zákony (19, 20).')
    print('\n'.join(out))


main()
