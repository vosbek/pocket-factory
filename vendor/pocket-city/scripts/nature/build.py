#!/usr/bin/env python3
"""Assemble a Pocket Nature page: the Pocket City page and kit, with the terrain engine (assets/nature/nature.js) in
place of the city engine.

  python3 build.py --scene work/scene.json --city work/city.json --out pocket-nature-<place>.html
  python3 build.py --site out/ --places ../../assets/examples/nature     (every place in the folder, one header tab each)
"""
import argparse, json, os, re, sys
from html import escape
from urllib.parse import quote
HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.join(HERE, '..', '..', 'assets')                     # the skill's assets: template, page.js, kit
NATURE = os.path.join(SKILL, 'nature')                              # nature.js and its add-ons


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--scene'); ap.add_argument('--city'); ap.add_argument('--out')
    ap.add_argument('--nav', default='', help='tabs in the header: "Name=page.html,Name=page.html" (the page whose name matches this place is the current tab)')
    ap.add_argument('--site', default='', help='build every place in --places into this folder as <place>.html, with one tab per place')
    ap.add_argument('--places', default=os.path.join(SKILL, 'examples', 'nature'), help='a folder of places, each with scene.json and city.json')
    a = ap.parse_args()
    if a.site:
        os.makedirs(a.site, exist_ok=True)
        places = [p for p in sorted(os.listdir(a.places)) if all(os.path.exists(os.path.join(a.places, p, f)) for f in ('scene.json', 'city.json'))]
        nav = ','.join(json.load(open(os.path.join(a.places, p, 'city.json'), encoding='utf-8'))['name'] + '=' + p + '.html' for p in places)
        for p in places: build(os.path.join(a.places, p, 'scene.json'), os.path.join(a.places, p, 'city.json'), os.path.join(a.site, p + '.html'), nav)
        return
    if not (a.scene and a.city and a.out): ap.error('--scene, --city and --out are needed (or --site)')
    build(a.scene, a.city, a.out, a.nav)


def build(scene_path, city_path, out, nav=''):
    class a: pass
    a.scene, a.city, a.out = scene_path, city_path, out
    scene = json.load(open(a.scene, encoding='utf-8')); city = json.load(open(a.city, encoding='utf-8'))
    bad = [s.get('id') for s in city.get('seasons', []) + city.get('occasions', []) if not all((s.get('note') or {}).get(k) for k in ('text', 'source', 'url'))]
    if bad: sys.exit(f'every season and occasion needs a note with text, source and url (only sourced facts go on the card): {bad}')
    if not city.get('life') or str(city['life']).endswith('.py'):   # built-in add-ons change the picture by season id themselves
        look, seen = (lambda s: json.dumps({k: v for k, v in s.items() if k not in ('id', 'label', 'icon', 'note')}, sort_keys=True)), {}
        for s in city.get('seasons', []):
            if look(s) in seen: print(f"note: seasons '{seen[look(s)]}' and '{s['id']}' would look the same on screen: give each its own light, water, leaves, bushes, weather or crowd")
            else: seen[look(s)] = s['id']
    kit = lambda n: open(os.path.join(SKILL, 'kit', n + '.js'), encoding='utf-8').read()
    architecture = os.path.join(os.path.dirname(a.scene), 'buildings3d.json')
    if os.path.isfile(architecture):
        with open(architecture, encoding='utf-8') as surfaces: scene['architecture'] = json.load(surfaces)
        from facades import build_facades
        scene['facades'] = build_facades(scene)
    if str(city.get('life', '')).endswith('.py'):          # your own add-on, e.g. work/life.py: populate(scene, osm_path)
        import importlib.util
        spec = importlib.util.spec_from_file_location('life', os.path.join(os.path.dirname(os.path.abspath(a.city)), city['life']))
        life = importlib.util.module_from_spec(spec); spec.loader.exec_module(life)
        life.populate(scene, os.path.join(os.path.dirname(a.scene), 'osm.json'))
    elif city.get('life')=='snowpark':
        from snowpark import populate_park
        populate_park(scene)
    elif city.get('life')=='railway':
        from gorge_rail import populate_rail
        populate_rail(scene)
    elif city.get('life')=='rice':
        from ricefarm import populate_rice
        populate_rice(scene)
    elif city.get('life')=='tea':
        from teafarm import populate_tea
        populate_tea(scene)
    elif city.get('life')=='porec':
        from porec import populate_porec
        populate_porec(scene, os.path.join(os.path.dirname(a.scene), 'osm.json'))
    elif city.get('life') in ('furong','yulong'):
        from rivertowns import populate
        populate(scene, city['life'], os.path.join(os.path.dirname(a.scene), 'osm.json'))
    elif city.get('life'):
        from settlement import populate
        populate(scene, city['life'], os.path.join(os.path.dirname(a.scene), 'osm.json'))
    m = scene['meta']
    data = 'const SCENE=' + json.dumps(scene, ensure_ascii=False, separators=(',', ':')) + ';\nconst CITY=' + json.dumps(city, ensure_ascii=False, separators=(',', ':')) + ';'
    block = lambda i, t: '<script type="text/plain" id="' + i + '">\n' + t.replace('</script', '<' + chr(92) + '/script') + '\n</script>\n'
    tpl = open(os.path.join(SKILL, 'template.html'), encoding='utf-8').read()
    with open(os.path.join(NATURE, 'nature-mark.svg'), encoding='utf-8') as source:
        mark = source.read().strip()
    title = 'Pocket Nature · ' + (city.get('title') or city['name'])
    description = f"Explore {city['name']} in Pocket Nature, an interactive field atlas of illustrated landscapes."
    tpl = re.sub(r'(<span class="brand-icon">)<svg.*?</svg>', lambda _: '<span class="brand-icon" aria-hidden="true">' + mark, tpl, count=1, flags=re.S)
    tpl = tpl.replace('<span class="wordmark">Pocket City</span>', '<span class="wordmark">Pocket Nature</span>')
    tpl = tpl.replace('<title>Pocket City</title>', f'<title>{escape(title)}</title><link rel="icon" href="data:image/svg+xml,{quote(mark, safe="")}">')
    tpl = re.sub(r'<meta name="description" content="[^"]*">', lambda _: f'<meta name="description" content="{escape(description)}">', tpl)
    tpl = tpl.replace('Street atlas controls', 'Pocket Nature landscape controls')
    tpl = tpl.replace('Interactive Amsterdam diorama.', f"Interactive diorama of {escape(city['name'])}.")
    tpl = tpl.replace('>Amsterdam</h1>', f">{escape(city['name'])}</h1>")
    tpl = tpl.replace('>The Netherlands</span>', f">{escape(city.get('region', ''))}</span>")
    tpl = tpl.replace('>Reguliersgracht × Keizersgracht</p>', f">{escape(city.get('place', ''))}</p>")
    tpl = tpl.replace('52.36345° N &nbsp; 4.89598° E', f"{abs(m['lat']):.5f}° {'N' if m['lat'] >= 0 else 'S'} &nbsp; {abs(m['lon']):.5f}° {'E' if m['lon'] >= 0 else 'W'}")
    tpl = tpl.replace('Opening the atlas…', 'Opening Pocket Nature…')
    page = open(os.path.join(SKILL, 'page.js'), encoding='utf-8').read()

    def sub(old, new):
        nonlocal page
        assert page.count(old) == 1, (page.count(old), old[:70]); page = page.replace(old, new)
    sub("document.title='Pocket City · '+(CITY.title||CITY.name);", '')
    sub('Pocket City by April Zhu.', 'Pocket Nature by April Zhu.')
    sub('Use arrow keys to turn, plus and minus to zoom, and Home to reset.', 'Use arrow keys to turn, Shift and arrow keys to pan, plus and minus to zoom, and Home to reset.')
    # the page was written for a 200 m street plot: a longer scale bar, kilometres, the terrain's own data note, the engine block
    bar = next(b for b in (20, 50, 100, 200, 500, 1000, 2000) if b >= m['size'] / 10)
    # a natural place is a kilometre or more across: allow a much closer look than a street plot (city.json maxZoom, times the home view)
    sub('const maxZoom=iso.zoom*10', f"const maxZoom=iso.zoom*{float(city.get('maxZoom', 40))}")
    sub("$('scaleLine').style.width=frame.scale+'px'", """{
    const line=$('scaleLine'), metresPerPixel=20/frame.scale;
    const target=Math.min(138,canvas.clientWidth*.26)*metresPerPixel;
    const power=10**Math.floor(Math.log10(Math.max(.01,target)));
    const units=target/power, metres=(units>=5?5:units>=2?2:1)*power;
    line.parentNode.firstChild.nodeValue=(metres>=1000?metres/1000+' km':Number(metres.toPrecision(5))+' m');
    line.style.width=metres/metresPerPixel+'px';
  }""")
    assert tpl.count('<div class="scale">20 m<') == 1
    if nav:                                               # one tab per place; this place's tab is filled in by the page (#placeTab)
        old = '<nav class="city-nav" aria-label="Place"><a aria-current="page" id="placeTab" href="#"></a></nav>'
        assert tpl.count(old) == 1
        esc = lambda t: t.replace('&', '&amp;').replace('<', '&lt;').replace('"', '&quot;')
        tabs = ''.join(f'<a aria-current="page" id="placeTab" href="{esc(h)}"></a>' if n == city['name'] else f'<a href="{esc(h)}">{esc(n)}</a>'
                       for n, h in (e.split('=', 1) for e in nav.split(',')))
        tpl = tpl.replace(old, '<nav class="city-nav" aria-label="Place">' + tabs + '</nav>')
    if nav and len(nav.split(',')) > 2:
        tpl = tpl.replace('</head>', '<style>@media(max-width:1100px){.top .city-nav{min-width:0;overflow-x:auto;scrollbar-width:thin;overscroll-behavior-x:contain;flex:1}.city-nav a{flex:none;white-space:nowrap}.top .identity,.top .topnav{flex:none}}</style></head>')
    tpl = tpl.replace('<div class="scale">20 m<', f'<div class="scale">{bar if bar < 1000 else bar // 1000} {"m" if bar < 1000 else "km"}<')
    sub("document.querySelector('.metric').lastChild.textContent=' '+size+' × '+size+' m';",
        "document.querySelector('.metric').lastChild.textContent=' '+(size>=1000?(size/1000)+' × '+(size/1000)+' km':size+' × '+size+' m');")
    i = page.index("  '<dt>Map data</dt><dd>"); j = page.index("  '<dt>Drawing</dt>")
    relief = f"{m['low']:.0f} to {m['high']:.0f}"
    measured = (f", measured about every {m['dem']['px']:g} m, drawn on a {m['cell']:.2g} m grid" if m['dem'].get('px') else f", one sample every {m['cell']:.0f} m")
    shaped = (f" Where the data is too coarse, heights were shaped by hand to mapped features ({len(m['shaped'])} {'change' if len(m['shaped']) == 1 else 'changes'}, such as a falls step or a level pool): illustrative." if m.get('shaped') else '')
    added = (" Some water or woods the map lacks were added by hand: illustrative." if m.get('added') else '')
    note = ("  '<dt>Elevation and map data</dt><dd>The ground is real elevation data (" + m['dem']['source'] + measured + "), from " + relief +
            " m above sea level, with no vertical exaggeration." + shaped + " Water, trails, roads, vegetation and named points come from the '+esc(META.osm_base?META.osm_base.slice(0,10):'')+' OpenStreetMap extract." + added + " "
            "The '+(size>=1000?(size/1000)+' km':size+' m')+' square is turned '+Math.round(META.rotation)+'°. Rock and water colours, single plants, light and weather are illustrative. '+osm+' · ODbL</dd>'+\n")
    if city.get('life') in ('furong','yulong'):
        note = "  '<dt>Elevation and map data</dt><dd>Copernicus GLO-30 terrain, sampled at 30 m. The water levels at the mapped ledges are reconstructed. Shorelines and paths follow OpenStreetMap. Architectural details, planting and figures are illustrative. '+osm+' · ODbL</dd>'+\n"
    if city.get('life')=='furong':
        note=note.replace('Shorelines and paths follow OpenStreetMap.', 'OpenStreetMap locates the shoreline and lanes. Lane alignments and their levelled surfaces are adapted to the reconstructed hillside and houses.')
    if city.get('life')=='tea':
        note = "  '<dt>Elevation and map data</dt><dd>GSI DEM5A hillside elevation and GSI aerial imagery. Farm lanes and the viewpoint use OpenStreetMap. Field boundaries are interpreted from the imagery. Individual hedges, bench cuts, seasonal snow, equipment and people are illustrative. '+osm+' · ODbL</dd>'+\n"
    if city.get('life')=='railway':
        note = "  '<dt>Elevation and map data</dt><dd>GSI DEM5A terrain with local cuts for the track and tunnel. The rail alignment, riverbanks and road follow OpenStreetMap. The train, bridge span, portal details and planting are illustrated. '+osm+' · ODbL</dd>'+\n"
    if city.get('life')=='rice':
        note = "  '<dt>Terrain and fields</dt><dd>Terrarium elevation locates the hillside and OpenStreetMap supplies the mapped roads. The terrace cuts, bunds, lanes, houses and workers are illustrated. '+osm+' · ODbL</dd>'+\n"
    page = page[:i] + note + page[j:]
    sub("built from the text blocks: projection, models, streetFigures, data, landmarks, city, foliage, painter.", "built from the text blocks: projection, models, data, nature, painter.")
    sub("const engine=['projection','models','streetFigures','data','landmarks','city','foliage','painter']", "const engine=['projection','models','data','nature','painter']")
    if any(v.get('season') for v in city.get('views', [])):
        sub('  if(cameras[name])goal={...cameras[name]};',
            "  if(cameras[name])goal={...cameras[name]};const preset=CITY.views.find(v=>v.id===name);if(preset?.season&&season!==preset.season)selectSeason(preset.season);")
    if city.get('life') in ('railway','rice'):
        sub('selectSeason(season);setPlay(playing);requestAnimationFrame(tick);',
            "const requestedSeason=new URLSearchParams(location.search).get('season');if(chipSeasons.some(s=>s.id===requestedSeason))season=requestedSeason;selectSeason(season);setPlay(playing);requestAnimationFrame(tick);")
    if city.get('defaultSeason'):
        assert city['defaultSeason'] in [s['id'] for s in city['seasons']]
        sub('let season=months[localMonth-1]', 'let season=CITY.defaultSeason')
    # Nature shares the atlas shell. Keep its terrain navigation local to these pages.
    start = page.index("$('hint').textContent=phone?")
    end = page.index("canvas.addEventListener('wheel'", start)
    page = page[:start] + open(os.path.join(NATURE, 'navigation.js'), encoding='utf-8').read() + page[end:]
    sub("$('hint').textContent=phone?'Drag to turn · Pinch to zoom':'Drag to turn · Scroll to zoom'", "gestureHint()")
    sub("  else{freeView();goal.yaw", """  else if(panEnabled||e.shiftKey){const c={...camera};freeView();
    goal=panFrom(c,{x:0,y:0},{x:key==='ArrowLeft'?48:key==='ArrowRight'?-48:0,y:key==='ArrowUp'?48:key==='ArrowDown'?-48:0},c.zoom);redraw()}
  else{freeView();goal.yaw""")
    marker = '<button class="tool" id="zOut"'
    assert tpl.count(marker) == 1
    tpl = tpl.replace(marker, '<button class="tool" id="pan" aria-label="Pan" aria-pressed="false">Pan</button>'+marker)
    tpl = tpl.replace('</head>', '<style>#pan{width:auto;min-width:44px;padding:0 8px;font:inherit;font-size:14px}#pan[aria-pressed=true]{background:#36594d;color:#fff}</style></head>')
    tpl = tpl.replace('</head>', '''<style>
.season-box .season-scroll { display:block; overflow:visible; touch-action:auto }
.rail .season-box .chips { display:grid; grid-template-columns:minmax(0,1fr); gap:6px }
.season-box .chips .chip {
  width:100%; min-height:36px; height:auto; padding:7px 11px;
  text-align:left; white-space:normal; line-height:1.3; justify-content:flex-start;
}
.season-box .chip svg { flex:none }
.season-box .events:has(> [hidden]:first-child):has(> [hidden]:last-child) { display:none }
</style></head>''')
    sub('frontage:false,entrance:false,time', "followBoat:view==='boat',frontage:false,entrance:false,time")
    sub("shown=frame.seq;const img", "shown=frame.seq;if(frame.boatCamera&&view==='boat'){camera={...frame.boatCamera};goal={...camera}}const img")
    sub('selectSeason(season);setPlay(playing);requestAnimationFrame(tick);',
        "selectSeason(season);setPlay(playing);const initialView=new URLSearchParams(location.search).get('view');if(CITY.views.some(v=>v.id===initialView))setView(initialView);requestAnimationFrame(tick);")
    painter = kit('painter').replace('const cm=m.camera;', 'const cm=(m.followBoat&&boatCamera(m.time,m.width,m.height))||m.camera;').replace('*m.camera.zoom;', '*cm.zoom;').replace('return {angle:Math.atan2', 'return {boatCamera:m.followBoat?cm:null,angle:Math.atan2')
    meta = {k: m[k] for k in ('lat', 'lon', 'size', 'rotation', 'osm_base')}
    engine_source = open(os.path.join(NATURE,'nature.js'), encoding='utf-8').read()
    if city.get('life')=='yulong':
        with open(os.path.join(NATURE,'yulong.js'), encoding='utf-8') as f:
            engine_source += '\n' + f.read()
    if scene.get('railway'):
        with open(os.path.join(NATURE,'railway.js'), encoding='utf-8') as f:
            engine_source += '\n' + f.read()
    if scene.get('rice'):
        with open(os.path.join(NATURE,'rice.js'), encoding='utf-8') as f:
            engine_source += '\n' + f.read()
    if scene.get('tea'):
        with open(os.path.join(NATURE,'tea.js'), encoding='utf-8') as f:
            engine_source += '\n' + f.read()
    if scene.get('park'):
        with open(os.path.join(NATURE,'snowpark.js'), encoding='utf-8') as f:
            engine_source += '\n' + f.read()
        page = page.replace("followBoat:view==='boat'", "followBoat:view==='rider'").replace("if(frame.boatCamera&&view==='boat')","if(frame.boatCamera&&view==='rider')")
        painter = painter.replace('m.followBoat&&boatCamera(m.time,m.width,m.height)', 'm.followBoat&&parkFollow(m.time)')
    projection = kit('projection')
    if m.get('sun') and m['sun'] != [-.47, -.63, .91]:
        # Match surface lighting to the direction used by terrain.py for cast shadows.
        original_sun = 'const SUN=norm([-.47,-.63,.91]);'
        assert projection.count(original_sun) == 1
        projection = projection.replace(original_sun, f'const SUN=norm({json.dumps(m["sun"])});')
    if city.get('cameras', {}).get('rimReveal'):
        sub('minZoom=iso.zoom*.55', 'minZoom=Math.min(iso.zoom*.55,CITY.cameras.bird.zoom*.75)')
        sub("if(view==='cine'){const k=(1-Math.cos(movie*.095))*.5;goal={yaw:iso.yaw+38*k,pitch:iso.pitch-9*k,zoom:iso.zoom*(1+.44*k),x:iso.x,y:iso.y,z:iso.z}}",
            """if(view==='cine'){
    const progress=smallerMotion?1:Math.min(1,movie/12);
    const ease=progress*progress*(3-2*progress);
    const end=CITY.cameras.rimReveal;
    for(const key of Object.keys(iso))goal[key]=iso[key]+(end[key]-iso[key])*ease;
  }""")
    parts = [block('projection', projection), block('models', kit('models')), block('data', data),
             block('nature', engine_source), block('painter', painter),
             '<script type="application/json" id="cityData">' + json.dumps(city, ensure_ascii=False).replace('</', '<\\/') + '</script>\n',
             '<script type="application/json" id="sceneMeta">' + json.dumps(meta) + '</script>\n',
             '<script>\n' + page + '\n</script>\n</body></html>\n']
    html = tpl.replace('<!--POCKET-CITY-BLOCKS-->', ''.join(parts))
    open(a.out, 'w', encoding='utf-8').write(html)
    print(f'Built {a.out} ({len(html) // 1024} KB)')


if __name__ == '__main__':
    main()
