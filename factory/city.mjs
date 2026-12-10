// Turns a look (from the research, or the plain default) into the kit's city.json. Deterministic: same look, same file.

const PALETTE = { ground: '#e9dec9', road: '#b7b0ad', pavement: '#e2d6c4', walk: '#ddd2bf', grass: '#b2d47e', water: '#86c3c8',
  slab: '#d7c4a8', marking: '#f6f3ec', kerb: '#dcd6cb', paving: '#cbbfac' };

export function composeCity(look, ctx) {
  const notes = [
    { title: 'Where this comes from', text: 'Buildings, streets, water and trees are drawn from OpenStreetMap. Heights the map does not give, colours, cars and people are illustrative.',
      links: [{ label: 'OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' }] },
    ...(ctx.area ? [{ title: 'The neighbourhood, not the house', text: 'This drawing was asked for with a home address, so it shows the neighbourhood near it, not the house. No street names or house numbers are drawn.',
      links: [{ label: 'Map data: OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' }] }] : []),
    ...(look.notes || []).map(n => ({ title: n.title, text: n.text, links: [{ label: 'Source', url: n.url }] })),
  ];
  return {
    name: ctx.label, title: ctx.label, region: ctx.region || '', place: ctx.area ? 'A neighbourhood' : ctx.label, level: 3.2,
    styles: {
      default: { facade: look.facade, wall: look.wall, trim: '#e8e0d2', glass: ['#7d97a3', '#8fa6ae'], frame: '#4f5357',
        roof: look.roof, roofColour: look.roofColour, flatRoof: '#c9c3b8', levels: look.levels, floor: 3.2, shop: 'poi' },
      rules: [
        { if: { maxArea: 140 }, set: { levels: 1, shop: 'none' } },
        { if: { use: 'parking' }, set: { facade: 'office', wall: ['#d3ccbf'], shop: 'none', roof: 'flat' } },
      ],
    },
    palette: PALETTE,
    seasons: look.seasons, months: look.months,
    notes,
  };
}

export function applyFixes(look, fixes) {
  const out = structuredClone(look);
  for (const { knob, value } of fixes) {
    if (knob === 'wall') out.wall = [value];
    else if (knob === 'roofColour') out.roofColour = value;
    else if (knob === 'roof') out.roof = value;
    else if (knob === 'levels') out.levels = Number(value);
  }
  return out;
}
