#!/usr/bin/env python3
"""Descarga de CIMA (AEMPS) los medicamentos COMERCIALIZADOS de cada ficha del Vademécum (plantilla adulta y Guía de
Aragón pediátrica). API REST pública: https://cima.aemps.es/cima/rest/medicamentos?practiv1=…&comerc=1
Caché en tools/cima/cache/ (no se repite una consulta ya hecha) y pausa entre peticiones.
Uso: python3 tools/cima/fetch.py   → cache/<principio>.json  (luego build.py)"""
import json, os, re, sys, time, unicodedata, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
CACHE = os.path.join(HERE, 'cache')
API = 'https://cima.aemps.es/cima/rest/medicamentos'
PAUSE = 0.4

def deacc(s):
    return unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()

def fichas():
    """[(nombre, perfil)] de la plantilla adulta y de la guía pediátrica (si está)"""
    out = [(d['name'], 'adult') for d in json.load(open(os.path.join(ROOT, 'public/plantillas/vademecum-ap-urgencias-montana.json'), encoding='utf-8'))['drugs']]
    g = os.path.join(ROOT, 'tools/guia_aragon/guia-pediatrica-aragon.json')
    if os.path.exists(g): out += [(d['name'], 'ped') for d in json.load(open(g, encoding='utf-8'))['drugs']]
    return out

# Nombre de la ficha → término de búsqueda en CIMA (principio activo). Las fichas que agrupan varios productos
# (tópicos, vacunas, sueros…) no tienen un principio activo: se saltan.
SKIP = re.compile(r'tópic|ocular|nasal|ótico|vacuna|sueros? de|fórmulas|probiótic|cámaras|miscelánea|antiacne|antiverrug|antihemorr|'
                  r'inmunomodul|pediculic|lágrimas|higiene|epitelizant|ciclopléj|desimpact|descongest|aine ocular|penicilinas \(', re.I)
SYN = {'cotrimoxazol': 'sulfametoxazol', 'noradrenalina': 'norepinefrina', 'adrenalina': 'epinefrina', 'hidroxicina': 'hidroxizina',
       'valproato': 'valproico', 'n-acetilciste': 'acetilcisteina', 'carbón activado': 'carbon', 'oxígeno': 'oxigeno', 'enema de fosfatos': 'fosfato',
       'ácido acetilsalicílico': 'acetilsalicilico', 'bromuro de ipratropio': 'ipratropio', 'cloruro sódico': 'sodio cloruro', 'cloruro potásico': 'potasio cloruro',
       'sulfato ferroso': 'ferroso sulfato', 'gluconato cálcico': 'calcio gluconato', 'bicarbonato sódico': 'sodio bicarbonato', 'sulfato de magnesio': 'magnesio sulfato',
       'yoduro potásico': 'potasio yoduro', 'clorazepato': 'clorazepato', 'povidona': 'povidona', 'succinilcolina': 'suxametonio', 'mononitrato de isosorbida': 'isosorbida',
       'penicilina g benzatina': 'bencilpenicilina', 'hierro carboximaltosa': 'carboximaltosa', 'ácido tranexámico': 'tranexamico', 'ácido alendrónico': 'alendronico',
       'complejo protrombínico': 'protrombinico', 'peróxido de benzoilo': 'benzoilo', 'ringer': 'ringer', 'insulina regular': 'insulina humana', 'insulina nph': 'insulina humana', 'macrogol': 'macrogol', 'racecadotrilo': 'racecadotrilo', 'flúor': 'fluoruro de sodio',
       'vitamina d3': 'colecalciferol', 'sales de magnesio': 'magnesio', 'parafina líquida': 'parafina', 'hierro': 'ferroso'}
FORMW = r'\b(colirio|retard|transd[eé]rmic[oa]|rectal|oral|pomada oft[aá]lmica|nasal|t[oó]pic[oa]|inhalad[oa]|nebulizad[oa]|\d+\s*%|\d+\s*m)\b'
def term(name):
    n = re.sub(r'\(.*?\)', '', name).strip()
    n = re.sub(FORMW, '', n, flags=re.I).strip()
    for k, v in SYN.items():
        if deacc(k) in deacc(name): return v
    first = re.split(r'\s*[/+]\s*', n)[0]
    return first.strip()

def get(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as r: return json.load(r)
        except Exception as e:
            print('  reintento', i + 1, e); time.sleep(2 * (i + 1))
    raise SystemExit(f'No se pudo leer {url}')

def fetch(t):
    os.makedirs(CACHE, exist_ok=True)
    f = os.path.join(CACHE, re.sub(r'[^a-z0-9]+', '-', deacc(t)).strip('-') + '.json')
    if os.path.exists(f): return json.load(open(f, encoding='utf-8'))
    res, page = [], 1
    while True:
        d = get(f'{API}?{urllib.parse.urlencode({"practiv1": t, "comerc": 1, "pagina": page})}')
        res += d.get('resultados') or []
        time.sleep(PAUSE)
        if len(res) >= d.get('totalFilas', 0) or not d.get('resultados'): break
        page += 1
    keep = ['nregistro', 'nombre', 'labtitular', 'comerc', 'generico', 'viasAdministracion', 'formaFarmaceutica', 'formaFarmaceuticaSimplificada', 'vtm', 'dosis']
    res = [{k: x.get(k) for k in keep} for x in res if x.get('comerc')]
    json.dump(res, open(f, 'w', encoding='utf-8'), ensure_ascii=False)
    return res

if __name__ == '__main__':
    terms = sorted({term(n) for n, _ in fichas() if not SKIP.search(n)})
    for i, t in enumerate(terms):
        r = fetch(t)
        print(f'{i + 1}/{len(terms)} {t}: {len(r)}', flush=True)
    print('FIN', len(terms))
