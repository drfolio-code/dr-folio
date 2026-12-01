#!/usr/bin/env python3
"""Archivo de importación del Vademécum PEDIÁTRICO a partir de la Guía de dosificación pediátrica de Aragón
(descargada con scrape.js en out/). Uso: python3 build.py → guia-pediatrica-aragon.json"""
import json, glob, os, re, base64, hashlib, html, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
SRC_TEXT = 'Guía de dosificación pediátrica de Aragón (2021)'

# Nombre de la ficha (página → principio activo). Las páginas del mismo fármaco se juntan en una ficha.
NAMES = {
    'amoxicilina-clavulánico': 'Amoxicilina/ácido clavulánico',
    'trimetoprim-sulfametoxazol': 'Trimetoprim/sulfametoxazol (cotrimoxazol)',
    'atovacuona-proguanil': 'Atovacuona/proguanil',
    'adrenalina-im': 'Adrenalina', 'adrenalina-nebulizada': 'Adrenalina', 'adrenalina': 'Adrenalina',
    'midazolam-urg': 'Midazolam', 'dexclorfeniramina-iv-im': 'Dexclorfeniramina',
    'metilprednisolona-im': 'Metilprednisolona', 'diazepam-rectal': 'Diazepam',
    'salbutamol-inhalado': 'Salbutamol', 'salbutamol-nebulizado': 'Salbutamol',
    'budesonida': 'Budesonida', 'fluticasona': 'Fluticasona',
    'formoterol-budesonida': 'Formoterol/budesonida', 'formoterol-fluticasona': 'Formoterol/fluticasona',
    'salmeterol-fluticasona': 'Salmeterol/fluticasona', 'vilanterol-fluticasona': 'Vilanterol/fluticasona',
    'ondansetron': 'Ondansetrón', 'radecadotrilo': 'Racecadotrilo', 'tranexamico': 'Ácido tranexámico',
    'magnesio': 'Sales de magnesio', 'parafina': 'Parafina líquida', 'polietilenglicol': 'Polietilenglicol (macrogol)',
    'vitaminad3': 'Vitamina D3 (colecalciferol)', 'fluor': 'Flúor', 'glucagon': 'Glucagón', 'codeina': 'Codeína',
    'sueros-orales': 'Sueros de rehidratación oral', 'formulas': 'Fórmulas hidrolizadas', 'probioticos': 'Probióticos',
    'camaras-para-inhalacion': 'Cámaras para inhalación', 'penicilinas': 'Penicilinas (penicilina V y benzatina)',
    'corticoide-antibiotico': 'Corticoide + antibiótico (tópico)', 'corticoide-antimicotico': 'Corticoide + antimicótico (tópico)',
    'corticoides-topicos': 'Corticoides tópicos', 'antibióticos-tópicos': 'Antibióticos tópicos', 'antihistaminicos': 'Antihistamínicos tópicos',
    'antimicoticos': 'Antimicóticos tópicos', 'antivirales': 'Antivirales tópicos', 'antiacneicos': 'Antiacneicos',
    'antiverrugas': 'Antiverrugas', 'antihemorroidales': 'Antihemorroidales', 'inmunomoduladores': 'Inmunomoduladores tópicos',
    'miscelánea': 'Miscelánea dermatológica', 'pediculicidas-y-escabicidas': 'Pediculicidas y escabicidas',
    'antialergicos-nasales': 'Antialérgicos nasales', 'antibioticos-nasales': 'Antibióticos nasales', 'corticoides-nasales': 'Corticoides nasales',
    'otros-nasales': 'Otros nasales', 'antialergicos-oculares': 'Antialérgicos oculares', 'antibioticos-corticoide-oculares': 'Antibiótico + corticoide oculares',
    'antibioticos-oculares': 'Antibióticos oculares', 'antiinflamatorios-no-esteroideos': 'AINE oculares', 'ciclopléjico': 'Ciclopléjico',
    'corticoides-oculares': 'Corticoides oculares', 'epitelizantes': 'Epitelizantes oculares', 'higiene-palpebral': 'Higiene e hidratación palpebral',
    'lagrimas-artificiales': 'Lágrimas artificiales', 'varios': 'Óticos', 'descongestivos': 'Descongestivos nasales', 'desimpactantes': 'Desimpactantes (enemas)',
    'antigripales': 'Vacuna antigripal', 'antihepatitis-a': 'Vacuna hepatitis A', 'antimeningococicaacwy': 'Vacuna meningococo ACWY',
    'antimeningococicab': 'Vacuna meningococo B', 'antineumococica23': 'Vacuna neumococo polisacárida 23v', 'antirrotavirus': 'Vacuna rotavirus',
    'antisalmonella': 'Vacuna fiebre tifoidea (Salmonella typhi)', 'antivph': 'Vacuna VPH',
}
# Carpeta pediátrica (misma estructura que el adulto) según la sección de la guía
AB = 'Antiinfecciosos › Antibacterianos'
AV = 'Antiinfecciosos › Antivirales, antifúngicos y antiparasitarios'
def folder_of(path, slug):
    p = path.split('/')
    sec, sub = p[1], (p[2] if len(p) > 3 else '')
    special = {'ibuprofeno': 'Analgesia y anestesia › AINE', 'metamizol': 'Analgesia y anestesia › Analgésicos', 'paracetamol': 'Analgesia y anestesia › Analgésicos',
               'hierro': 'Sangre y anticoagulación', 'tranexamico': 'Sangre y anticoagulación', 'desmopresina': 'Urología y ginecología',
               'fluor': 'Endocrino y metabolismo', 'vitaminad3': 'Endocrino y metabolismo',
               'melatonina': 'Neurología y psiquiatría › Psiquiatría', 'metilfenidato': 'Neurología y psiquiatría › Psiquiatría', 'lisdenxanfetamina': 'Neurología y psiquiatría › Psiquiatría',
               'adrenalina-im': 'Cardiovascular › Antiarrítmicos y vasoactivos', 'adrenalina-nebulizada': 'Cardiovascular › Antiarrítmicos y vasoactivos', 'adrenalina': 'Cardiovascular › Antiarrítmicos y vasoactivos',
               'ceftriaxona': AB, 'dexclorfeniramina-iv-im': 'Alergia e inmunología', 'diazepam-rectal': 'Neurología y psiquiatría › Neurología',
               'glucagon': 'Endocrino y metabolismo', 'metilprednisolona-im': 'Endocrino y metabolismo', 'midazolam-urg': 'Neurología y psiquiatría › Neurología'}
    if slug in special: return special[slug]
    if sec.startswith('1-'): return AV if sub in ('antivirales', 'antimicóticos', 'antiparasitarios', 'antipalúdicos') else AB
    if sec.startswith('3-'): return 'Endocrino y metabolismo'
    if sec.startswith('4-'): return 'Alergia e inmunología' if sub == 'antihistamínicos' else 'Respiratorio'
    if sec.startswith('5-'): return 'Digestivo'
    if sec.startswith('6-'): return 'Neurología y psiquiatría › Neurología'
    if sec.startswith('8-'): return 'Antiinfecciosos › Vacunas e inmunoglobulinas'
    if sec.startswith('9-'): return 'Dermatología' if sub == 'dermatológicos' else 'Oftalmología y ORL'
    raise SystemExit(f'sin carpeta: {path}')

SECTION = {'1': 'Antiinfecciosos', '2': 'Antitérmicos y analgésicos', '3': 'Corticoides sistémicos', '4': 'Respiratorio', '5': 'Digestivo',
           '6': 'Sistema nervioso', '7': 'Vitaminas, minerales y otros', '8': 'Vacunas no financiadas', '9': 'Tópicos', '10': 'Medicación de urgencia'}

DOSE_RE = re.compile(r'(mg|μg|µg|mcg|g|UI|ml|gotas?)\s*/\s*(kg|día|dosis|toma|\d+\s*h)', re.I)
PROD_RE = re.compile(r'®|\b(comp|cáps|caps|sobres?|susp|jarabe|gotas|sol\.?|solución|crema|pomada|gel|colirio|amp|ampolla|vial|sup\.|inhalador|polvo|aerosol|spray|nebuliz|jeringa|enema|parche|loción|champú)\b', re.I)
UNIT_RE = re.compile(r'\d\s*(mg|g|ml|μg|µg|mcg|UI|%)\b', re.I)

def clean_url(l):
    return re.sub(r'\s+', '', l)

def esc(t):
    return html.escape(t, quote=True)

def parse(d):
    lines = [unicodedata.normalize('NFC', l).replace('\u00a0', ' ').strip() for l in d['text'].split('\n')]
    lines = [l for l in lines if l]
    # líneas partidas en la web (la siguiente empieza en minúscula) → una sola
    joined = []
    for l in lines:
        if joined and l[:1].islower() and not joined[-1].endswith(('.', ':')) and not l.startswith('http'): joined[-1] += ' ' + l
        else: joined.append(l)
    lines = joined
    slug = d['path'].rstrip('/').split('/')[-1]
    # título (algunas páginas lo parten en 2 líneas)
    body = lines[1:]
    if lines[0].endswith('+') and body: body = body[1:]
    dose, i = [], 0
    while i < len(body) and len(dose) < 4 and DOSE_RE.search(body[i]) and len(body[i]) < 120:
        dose.append(body[i]); i += 1
    rest = body[i:]
    title_words = {re.sub(r'[^a-záéíóúñü]', '', w) for w in re.split(r'[\s/+-]+', lines[0].lower()) if len(w) > 2}
    # presentaciones: lo que está bajo «Presentaciones» con cantidad (mg, ml…), y cualquier línea con ®
    pres, brands, pb = [], [], []
    in_pres = False
    for l in rest:
        if l.lower().startswith('presentaciones'): in_pres = True; continue
        is_prod = '®' in l or (in_pres and UNIT_RE.search(l) and not l.startswith(('http', 'Dosis', 'Más')))
        if not is_prod or l.startswith('http') or len(l) > 160: continue
        bm = re.search(r'([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ\-]*(?:\s[A-ZÁÉÍÓÚÑ\d][\wÁÉÍÓÚÑáéíóúñ\-]*){0,2})\s*®', l)
        b = bm.group(1).strip() if bm else ''
        p = clean_pres(l, b, title_words)
        if not p: continue
        if b and b not in brands: brands.append(b)
        pres.append((p, b))
    # Presentaciones iguales (o una que empieza como otra) se juntan con todas sus marcas
    merged = []
    for p, b in pres:
        k = nkey(p)
        hit = next((m for m in merged if m['k'] == k or m['k'].startswith(k + ' ') or k.startswith(m['k'] + ' ')), None)
        if hit:
            if len(p) > len(hit['p']): hit['p'], hit['k'] = p, k
            if b and b not in hit['b']: hit['b'].append(b)
        else:
            merged.append({'p': p, 'k': k, 'b': [b] if b else []})
    # Lo importante de la guía (sin enlaces a otras guías): dosis por indicación → pautas; 2-3 puntos clave → «Mis notas»
    sec, regs, cands = '', [], []
    for l in rest:
        if l.lower().startswith('presentaciones'): sec = 'Presentaciones'; continue
        if sec == 'Presentaciones' or l.startswith('http') or l == 'Más info' or '®' in l: continue
        if is_heading(l): sec = l; continue
        prot = re.sub(r'\b(máx|max|aprox|comp|sol|susp|cáps|caps|env|ej|amp|p\.ej)\.\s', lambda m: m.group(1) + '.§', l, flags=re.I)
        for snt in re.split(r'(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¡¿<>])', prot):
            snt = snt.replace('§', ' ').strip()
            if len(snt) < 25 or snt.startswith('('): continue
            general = not sec or sec.lower().startswith('recomendaciones') or sec.lower() in ('dosis',)
            if PERKG_RE.search(snt) and not general and len(regs) < 6:
                regs.append({'indication': sec, 'text': cut(snt, 300)})
                continue
            sc = sum(w for rx, w in KEYS if re.search(rx, snt, re.I))
            if sc > 0: cands.append((sc, len(cands), (f'{sec}: ' if not general and sec else '') + snt))
    return {'slug': slug, 'dose': dose, 'pres': merged, 'brands': brands, 'regs': regs, 'cands': [c for c in cands if c[0] >= 2]}

PERKG_RE = re.compile(r'\d\s*(mg|μg|µg|mcg|g|UI)\s*/\s*kg', re.I)
KEYS = [(r'\bno (se )?(recomienda|debe|deben|usar|utilizar|administrar|está indicad)', 3), (r'contraindicad|no indicad', 3),
        (r'(de|1ª|primera) elecci[oó]n', 3), (r'dosis m[aá]xima|m[aá]x\.|no superar|sin superar', 3), (r'precauci[oó]n|evitar|riesgo|toxicidad|interacci', 2),
        (r'[<>≤≥]\s*\d+\s*(años|meses|kg)|menores de|mayores de', 2), (r'duraci[oó]n|durante \d+ d[ií]as', 1), (r'sars|covid|coronavirus|situaci[oó]n epidemiol', -5)]
def cut(t, n):
    t = t.strip()
    return t if len(t) <= n else t[:n].rsplit(' ', 1)[0] + '…'
def nkey(p):
    return re.sub(r'[^a-z0-9/,%]+', ' ', unicodedata.normalize('NFD', p.lower()).encode('ascii', 'ignore').decode()).strip()
def is_heading(l):
    return len(l) < 60 and not l.endswith(('.', ':')) and not UNIT_RE.search(l) and '®' not in l and l[0].isupper()
PED_WORDS = r'\b(pedi[aá]tric[oa]s?|infantil(es)?|lactantes?|niños|adultos?|junior|kids?)\b'
def clean_pres(line, brand, title_words):
    t = re.sub(r'\s*[®™]\s*', ' ', line)
    if brand and t.lower().startswith(brand.lower()): t = t[len(brand):]
    words = t.split()
    while len(words) > 1 and not re.search(r'\d', words[0]) and re.sub(r'[^a-záéíóúñü]', '', words[0].lower()) in title_words: words = words[1:]
    t = ' '.join(words)
    t = re.sub(r'\((?:env|envase|caja)[^)]*\)', '', t, flags=re.I)                       # (env. 30 y 60 ml)
    t = re.sub(r'\((?:\d+(?:[.,]\d+)?\s*(?:,|y|-)?\s*)+(?:ml|comp\.?|sobres|viales|c[aá]ps\.?|sup\.?|unidades)\)', '', t, flags=re.I)  # (200 ml)
    t = re.sub(r'\benv\.?\s*[\d ,y]+$', '', t, flags=re.I)
    t = re.sub(r'\(\s*\d+\s*(?:amp|ampollas|viales|sobres|comp|c[aá]ps|unid|jeringas|plumas|dosis)\b[^)]*\)', '', t, flags=re.I)  # (60 amp 2 ml)
    t = re.sub(r'\bEFG\b', '', t)
    t = re.sub(PED_WORDS, '', t, flags=re.I)
    t = re.sub(r'\s+([,.;)])', r'\1', re.sub(r'\s+', ' ', t)).strip(' ,.;-')
    t = re.sub(r'\(\s*\)', '', t).strip()
    return t if re.search(r'\d', t) else ''


# ====================== v3 (v1.40.0): pautas estructuradas, leídas a mano del texto y las tablas (pautas.txt) ======================
def load_pautas():
    out, notes, cur = {}, {}, None
    for raw in open(os.path.join(HERE, 'pautas.txt'), encoding='utf-8'):
        l = raw.rstrip('\n')
        if not l.strip() or l.startswith('#'): continue
        if l.startswith('@ '): cur = l[2:].strip(); out.setdefault(cur, []); notes.setdefault(cur, []); continue
        if l.startswith('! '): notes[cur].append(l[2:].strip()); continue
        f = [x.strip() for x in l.split('|')]
        f += [''] * (8 - len(f))
        out[cur].append(dict(zip(['ind', 'route', 'pref', 'dose', 'freq', 'dur', 'maxDose', 'maxDay'], f[:8])))
    return out, notes

TYPE_OF = {'VO': 'VO', 'IM': 'IM', 'IM/IV': 'IM', 'IV/IM': 'IV', 'IV': 'IV', 'Rectal': 'Rectal', 'Inhalada': 'Inhalado', 'Nebulizado': 'Nebulizado',
           'Intranasal': 'Intranasal', 'Tópica': 'Tópico', 'Oftálmica': '', 'Nasal': '', 'Ótica': '', 'Bucal': ''}
UNITS = r'(mg|mcg|μg|µg|g|UI|ml|gotas)'
def num(x): return float(x.replace('.', '').replace(',', '.')) if re.fullmatch(r'\d{1,3}(\.\d{3})+', x) else float(x.replace(',', '.'))
def fnum(n):
    d = 0 if n >= 100 else 1 if n >= 10 else 2 if n >= 1 else 3
    return ('%.*f' % (d, n)).rstrip('0').rstrip('.').replace('.', ',') if '.' in ('%.*f' % (d, n)) else '%d' % n
def ucl(u): return 'mcg' if u in ('μg', 'µg') else u
def parse_dose(t):
    """«80-90 mg/kg/día» · «0,6 mg/kg/dosis» · «200 mcg/kg» · «100 mg» · «tramos: <10=0,3 ml; …» → calc parcial o None"""
    m = re.fullmatch(r'(\d[\d.,]*)(?:\s*-\s*(\d[\d.,]*))?\s*' + UNITS + r'\s*/\s*kg(?:\s*/\s*(día|dosis|h|min))?', t)
    if m:
        lo, hi = num(m.group(1)), num(m.group(2)) if m.group(2) else num(m.group(1))
        return {'amount': {'lo': lo, 'hi': hi}, 'unit': ucl(m.group(3)), 'per': 'kg/' + (m.group(4) or 'dosis')}
    m = re.fullmatch(r'(\d[\d.,]*)(?:\s*-\s*(\d[\d.,]*))?\s*' + UNITS, t)
    if m:
        lo, hi = num(m.group(1)), num(m.group(2)) if m.group(2) else num(m.group(1))
        return {'amount': {'lo': lo, 'hi': hi}, 'unit': ucl(m.group(3)), 'per': 'dosis fija'}
    if t.startswith('tramos:'):
        br = []
        for part in t[7:].split(';'):
            k, v = [x.strip() for x in part.split('=')]
            mv = re.fullmatch(r'(\d[\d.,]*)\s*(.+)', v)
            b = {'dose': num(mv.group(1)), 'unit': ucl(mv.group(2).strip())}
            if k.startswith('<'): b.update(fromKg=0, toKg=num(k[1:]), lt=True)
            elif k.startswith('>'): b.update(fromKg=num(k[1:]), toKg=None, gt=True)
            else: a, z = k.split('-'); b.update(fromKg=num(a), toKg=num(z))
            br.append(b)
        return {'amount': {'lo': 0, 'hi': 0}, 'unit': br[0]['unit'], 'per': 'tramos', 'brackets': br}
    return None
def parse_freq(t):
    if not t: return {'freqs': []}
    if t == 'única': return {'freqs': [], 'once': True}
    if re.fullmatch(r'\d+(?:-\d+)?', t):
        a = [int(x) for x in t.split('-')]
        return {'freqs': a, 'freq': a[0]} if len(a) == 1 else {'freqs': a}
    if re.fullmatch(r'\d+(?:/\d+)+', t): return {'freqs': [int(x) for x in t.split('/')]}
    return {'freqs': [], 'freqText': t}
# Igual que calcText() de public/js/drugped.js (la auditoría comprueba que coinciden)
def calc_text(c):
    if c['per'] == 'tramos':
        a = '; '.join(('> %s' % fnum(b['fromKg']) if b.get('toKg') is None else '%s-%s' % (fnum(b['fromKg']), fnum(b['toKg'])) if b['fromKg'] > 0 else '< %s' % fnum(b['toKg'])) + ' kg: %s %s' % (fnum(b['dose']), b['unit']) for b in c['brackets'])
    else:
        lo, hi = c['amount']['lo'], c['amount']['hi']
        a = fnum(lo) + ('-' + fnum(hi) if hi > lo else '') + ' ' + c['unit'] + ('' if c['per'] == 'dosis fija' else '/' + c['per'])
    f = '' if c['per'] in ('kg/h', 'kg/min') else 'dosis única' if c.get('once') else ('cada %s h' % ('-'.join(fnum(h) for h in c['freqs']) if len(c['freqs']) <= 2 else ', '.join(fnum(h) for h in c['freqs'][:-1]) + ' o ' + fnum(c['freqs'][-1]))) if c['freqs'] else c.get('freqText', '')
    mx = (['máx %s/toma' % c['maxDose']] if c.get('maxDose') else []) + (['máx %s/día' % c['maxDay']] if c.get('maxDay') else [])
    return ', '.join([x for x in [' '.join(x for x in [a, f] if x), c.get('duration', '')] + mx if x])

def find_pres(pref, pres):
    if not pref: return ''
    k = nkey(pref)
    hits = [p for p in pres if nkey(p['text']).startswith(k)] or [p for p in pres if k in nkey(p['text'])]
    if not hits: print('  ⚠ presentación preferida no encontrada:', pref); return ''
    return hits[0]['text']

def mk_reg(p, pres, why):
    route = p['route']
    pref = find_pres(p['pref'], pres)
    c = parse_dose(p['dose'])
    r = {'indication': p['ind'], 'type': TYPE_OF.get(route, ''), 'route': route}
    if c:
        c.update(parse_freq(p['freq']))
        if p['dur']: c['duration'] = p['dur']
        if p['maxDose']: c['maxDose'] = p['maxDose']
        if p['maxDay']: c['maxDay'] = p['maxDay']
        c['route'] = route
        if pref: c['presPref'] = pref
        r['calc'] = c
        r['text'] = calc_text(c)
    else:
        # sin cálculo por peso: la dosis tal cual (por edad, en pulsaciones…)
        r.update({'pres': pref, 'dose': p['dose'], 'freq': ('cada %s h' % p['freq'].replace('/', '-')) if re.fullmatch(r'[\d/-]+', p['freq']) else 'dosis única' if p['freq'] == 'única' else p['freq'],
                  'duration': p['dur'], 'calcAuto': False, 'noCalc': why(p['dose'])})
        r['text'] = ', '.join(x for x in [p['dose'] + (' ' + r['freq'] if r['freq'] else ''), p['dur']] if x)
    return r

def why_nocalc(dose):
    d = dose.lower()
    if re.search(r'años|meses|lactantes|preescolar|adolescent|niños mayores', d): return 'Dosis por edad (sin peso)'
    if re.search(r'puls|inh\b|inhalaci', d): return 'Dosis fija en pulsaciones o inhalaciones'
    if re.search(r'\d\s*kg', d): return 'Dosis por peso solo en tabla (pesos sueltos o rangos de dosis)'
    if re.search(r'sobre|comp|gota|cucharad', d): return 'Dosis fija en unidades (sobres, comprimidos, gotas)'
    return 'Sin dosis por peso'

# Tópicos y vacunas (secciones 8 y 9): una pauta por producto con la posología que da la guía
POSO_RE = re.compile(r'(\d[\d,-]*\s*(?:gotas?|apl\.?|aplicaci\w*|puls\w*|pulverizaci\w*|cáps\.?|envases?)\b[^.]*?(?:/\s*\d+[\d-]*\s*h(?:oras)?|cada \d[\d-]*\s*h(?:oras)?|al día|\d veces al día|/día|/\s*\d+\s*h)[^.]*|(?:1|2|3)\s*(?:apl\.?|aplicaci\w*)\s*/\s*\d+\s*h|\d[\d-]* veces al día[^.]*)', re.I)
def topical_regs(d, route):
    out = []
    lines = [unicodedata.normalize('NFC', l).replace(' ', ' ').strip() for l in d['text'].split('\n')]
    lines = [l for l in lines if l and not l.startswith('http') and l != 'Más info']
    prev = ''
    for l in lines:
        m = POSO_RE.search(l)
        if m and len(out) < 12:
            before = l[:m.start()].strip(' .,:;-')
            prod = before if re.search(r'®|\d\s*(mg|%|ml|mcg)', before) else prev
            prod = re.sub(r'\s*[®™]\s*', ' ', prod).strip(' .,;')
            prod = re.sub(r'\((?:env|envase)[^)]*\)', '', prod, flags=re.I).strip()
            dose = m.group(0).strip(' .;')
            if prod:
                out.append({'indication': cut(prod, 120), 'type': TYPE_OF.get(route, ''), 'route': route, 'dose': cut(dose, 120), 'text': cut(dose, 160),
                            'calcAuto': False, 'noCalc': 'Tópico o vacuna: dosis fija'})
        if '®' in l or re.search(r'\d\s*(mg|%|ml|mcg)', l): prev = l if not m else prev
    seen, res = set(), []
    for r in out:
        k = nkey(r['indication'] + r['dose'])
        if k not in seen: seen.add(k); res.append(r)
    return res
def topical_route(path):
    s = path.split('/')
    if s[1].startswith('8-'): return 'IM'
    sub = s[2] if len(s) > 3 else ''
    return {'oftalmológicos': 'Oftálmica', 'nasales': 'Nasal', 'óticos': 'Ótica'}.get(sub, 'Tópica')


# Presentaciones que la página junta en una línea o escribe de forma que no se puede leer: tal cual las da la guía
PRES_FIX = {
    'Amoxicilina/ácido clavulánico': [('100 mg/12,5 mg/ml susp. (8:1)', []), ('125 mg/31,25 mg/5 ml susp. (4:1)', []), ('250 mg/62,5 mg/5 ml susp. (4:1)', []),
                                      ('250 mg/62,5 mg sobres (4:1)', []), ('500 mg/125 mg comp., sobres (4:1)', []), ('875 mg/125 mg comp.', [])],
    'Prednisolona': [('7 mg/ml gotas', ['Estilsona']), ('3 mg/ml solución', ['Paidocort'])],
    'Prednisona': [('2,5 mg comp.', ['Dacortín']), ('5 mg comp.', ['Dacortín']), ('10 mg comp.', []), ('30 mg comp.', ['Dacortín']), ('50 mg comp.', [])],
    'Lansoprazol': [('15 mg comp. bucodispersables', ['Monolitum Flas', 'Opiren Flas']), ('30 mg comp. bucodispersables', ['Monolitum Flas', 'Opiren Flas'])],
    'Midazolam': [('2,5 mg solución bucal (jeringa precargada)', ['Buccolam']), ('5 mg solución bucal (jeringa precargada)', ['Buccolam']),
                  ('7,5 mg solución bucal (jeringa precargada)', ['Buccolam']), ('10 mg solución bucal (jeringa precargada)', ['Buccolam']), ('15 mg/3 ml ampolla (vía nasal)', [])],
    'Metilprednisolona': [('8 mg ampolla', ['Urbasón']), ('20 mg ampolla', ['Urbasón']), ('40 mg ampolla', ['Urbasón'])],
    'Levocetirizina': [('0,5 mg/ml sol. oral', ['Xazal']), ('5 mg/ml gotas', ['Xazal']), ('5 mg comp.', [])],
    'Levodropropizina': [],  # la página copia por error las de dextrometorfano (Romilar): la tabla da ml por toma
    'Mebendazol': [('20 mg/ml susp.', ['Lomper']), ('100 mg comp.', ['Lomper'])],
    'Vitamina D3 (colecalciferol)': [('2000 UI/ml gotas', ['Vitamina D3']), ('10.000 UI/ml gotas (1 gota = 200 UI)', ['Deltius']), ('0,1 mg/ml gotas de calcifediol (1 gota = 240 UI)', ['Hidroferol'])],
    'Desloratadina': [('0,5 mg/ml sol.', ['Aerius']), ('5 mg comp.', ['Aerius'])],
    'Ceftriaxona': [('250 mg vial IM', ['Ceftriaxona Normon']), ('1 g vial IM', ['Ceftriaxona Normon'])],
    'Diazepam': [('5 mg rectal', ['Stesolid']), ('10 mg rectal', ['Stesolid']), ('2 mg/ml gotas', ['Diazepan Prodes']), ('2,5 mg comp.', ['Diazepan Prodes'])],
    'Fluconazol': [('10 mg/ml susp.', ['Diflucan']), ('40 mg/ml susp.', ['Diflucan']), ('50 mg cáps.', ['Diflucan']), ('100 mg cáps.', ['Diflucan']), ('150 mg cáps.', ['Diflucan']), ('200 mg cáps.', ['Diflucan'])],
    'Dexametasona': [('1 mg/ml jarabe (fórmula magistral)', []), ('1 mg comp.', ['Fortecortín']), ('4 mg comp.', ['Fortecortín']), ('8 mg comp.', ['Fortecortín'])],
    'Ebastina': [('1 mg/ml sol.', ['Ebastel']), ('10 mg comp.', ['Ebastel']), ('10 mg comp. bucodispersables', ['Ebastel Flas'])],
    'Loratadina': [('1 mg/ml jarabe', []), ('10 mg comp.', ['Civeran'])],
    'Ondansetrón': [('1 mg/ml solución', []), ('4 mg películas bucodispersables', ['Setofilm']), ('4 mg liofilizado oral', ['Zofran Zydis']), ('8 mg películas bucodispersables', ['Setofilm']), ('8 mg liofilizado oral', ['Zofran Zydis'])],
    'Nitrofurantoína': [('10 mg/ml susp.', ['Furantoína']), ('50 mg comp.', ['Furantoína'])],
    'Desmopresina': [('120 mcg comp. bucodispersables', ['Minurin Flas'])],
    'Penicilinas (penicilina V y benzatina)': [],
}

OLD = {}
def main():
    global OLD
    v1 = os.path.join(HERE, 'guia-v1.json')
    if os.path.exists(v1): OLD = {x['name']: x for x in json.load(open(v1, encoding='utf-8'))['drugs']}
    drugs = {}
    seen_img = {}
    files = sorted(glob.glob(os.path.join(OUT, '*.json')))
    for f in files:
        d = json.load(open(f, encoding='utf-8'))
        if d['path'].split('/')[1].startswith(('inicio',)): continue
        x = parse(d)
        slug = x['slug']
        title = d['text'].split('\n')[0].strip()
        name = NAMES.get(slug) or title
        secn = d['path'].split('/')[1].split('-')[0]
        sec = SECTION.get(secn, '')
        it = drugs.get(name)
        if not it:
            it = drugs[name] = {'name': name, 'profile': 'ped', 'folder': folder_of(d['path'], slug), 'brands': [], 'presentations': [], 'regimens': [],
                                'tags': ['Guía Aragón'], 'source': {'text': SRC_TEXT, 'url': d['url']}, 'notesHtml': '', 'tables': [], '_pages': [], '_cands': [], '_docs': []}
        it['_pages'].append(sec)
        if secn == '10' and 'Urgencias' not in it['tags']: it['tags'].append('Urgencias')
        many = name in ('Adrenalina', 'Midazolam', 'Dexclorfeniramina', 'Metilprednisolona', 'Diazepam', 'Salbutamol')
        it['_docs'].append(d)
        for b in x['brands']:
            if b not in it['brands']: it['brands'].append(b)
        for m in x['pres']:
            old = next((q for q in it['presentations'] if nkey(q['text']) == m['k']), None)
            if old: old['brands'] += [b for b in m['b'] if b not in old['brands']]
            else: it['presentations'].append({'text': m['p'], 'brands': list(m['b'])})
        it['_cands'] += x['cands']
        imgs = d['images']
        for k, im in enumerate(imgs):
            raw = open(os.path.join(OUT, 'img', im['file']), 'rb').read()
            h = hashlib.sha1(raw).hexdigest()
            if h in seen_img.get(name, set()): continue
            seen_img.setdefault(name, set()).add(h)
            mime = 'image/png' if im['file'].endswith('png') else 'image/jpeg' if im['file'].endswith('jpg') else 'image/webp'
            t = 'Tabla por peso' + (f' · {sec}' if many else '') + (f' ({k + 1} de {len(imgs)})' if len(imgs) > 1 else '')
            it['tables'].append({'title': t, 'key': f'gpa-{h[:16]}', 'source': {'text': SRC_TEXT, 'url': d['url']},
                                 'image': f'data:{mime};base64,{base64.b64encode(raw).decode()}'})
    out = []
    PAUTAS, PNOTES = load_pautas()
    for n in PAUTAS:
        if n not in drugs: raise SystemExit(f'pautas.txt: no hay ficha «{n}»')
    for it in drugs.values():
        pages = it.pop('_pages')
        docs = it.pop('_docs')
        if it['name'] in PRES_FIX:
            it['presentations'] = [{'text': t, 'brands': list(b)} for t, b in PRES_FIX[it['name']]]
            it['brands'] = list(dict.fromkeys([b for _, bs in PRES_FIX[it['name']] for b in bs] + it['brands']))
        if it['name'] == 'Hierro':  # «170 mg/ml gotas (30 mg/ml de Fe elemento)»: la concentración que cuenta (Fe elemento) primero
            for q in it['presentations']:
                q['text'] = re.sub(r'^(\d[\d,]*\s*mg/ml)\s+gotas\s*\((\d[\d,]*\s*mg/ml) de Fe elemento\)', r'\2 de Fe elemento gotas (\1 de sal)', q['text'])
        # Pautas (v3): una por indicación, con los campos estructurados (pautas.txt); tópicos y vacunas, por producto
        if it['name'] in PAUTAS:
            it['regimens'] = [mk_reg(p, it['presentations'], why_nocalc) for p in PAUTAS[it['name']]]
        elif all(dd['path'].split('/')[1].startswith(('8-', '9-')) for dd in docs):
            it['regimens'] = [r for dd in docs for r in topical_regs(dd, topical_route(dd['path']))]
        else:
            raise SystemExit(f'sin pautas en pautas.txt: {it["name"]}')
        # «Mis notas»: solo 2-3 puntos clave de la guía (o nada); primero los de las tablas (pautas.txt «! …»)
        seen, best = set(), [(-1, t) for t in PNOTES.get(it['name'], [])][:3]
        for sc, i, t in sorted(it.pop('_cands'), key=lambda x: -x[0]):
            if len(best) >= 3: break
            k = nkey(t.split(': ', 1)[-1])
            if k in seen: continue
            seen.add(k); best.append((i, t))
        it['notesHtml'] = f'<p><b>Puntos clave (Guía de Aragón)</b></p><ul>{"".join(f"<li>{esc(cut(t, 200))}</li>" for _, t in best)}</ul>' if best else ''
        it['presentations'] = [q if q['brands'] else q['text'] for q in it['presentations']]
        # v3: actualizar lo importado antes (las fichas sin tocar se sustituyen; las tuyas, con diferencias para aceptar)
        it['guideUpdate'] = 3
        out.append(it)
    out.sort(key=lambda x: x['name'].lower())
    doc = {'format': 'drfolio-vademecum', 'version': 1, 'profile': 'ped',
           'about': f'{SRC_TEXT}: sites.google.com/view/guia-pediatrica-aragon. Para uso personal. Comprueba siempre las dosis.',
           'drugs': out}
    path = os.path.join(HERE, 'guia-pediatrica-aragon.json')
    json.dump(doc, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
    n_t = sum(len(x['tables']) for x in out)
    print(len(out), 'fichas ·', n_t, 'tablas ·', os.path.getsize(path) // 1024, 'KB')

if __name__ == '__main__':
    main()
