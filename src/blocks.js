// Block, item and recipe registry for Common.
// Block ids are < 256 and double as item ids; pure items start at ITEM_BASE.

export const NONE = 0, CUBE = 1, CROSS = 2, TORCH = 3, LIQUID = 4;
export const ITEM_BASE = 256;

export const blocks = [];
export const items = [];
export const B = {};
export const I = {};
export const byName = {};

export const OPAQUE = new Uint8Array(256);
export const OPACITY = new Uint8Array(256);
export const EMIT = new Uint8Array(256);
export const SOLID = new Uint8Array(256);
export const TYPE = new Uint8Array(256);
export const AOCAST = new Uint8Array(256);
export const CULLSAME = new Uint8Array(256);
export const BLEND = new Uint8Array(256);
export const REPLACE = new Uint8Array(256);
export const FACE_TEX = new Uint8Array(256 * 6);

function blk(name, label, o = {}) {
  const id = blocks.length;
  const d = Object.assign({ id, name, label, type: CUBE, opaque: true, solid: true, hard: 1, sound: 'stone', stack: 64, tex: name }, o);
  if (d.type !== CUBE) d.opaque = false;
  blocks.push(d); B[name] = id; byName[name] = d;
  OPAQUE[id] = d.opaque ? 1 : 0;
  OPACITY[id] = d.opacity ?? (d.opaque ? 15 : 0);
  EMIT[id] = d.light || 0;
  SOLID[id] = d.solid ? 1 : 0;
  TYPE[id] = d.type;
  AOCAST[id] = (d.ao ?? d.opaque) ? 1 : 0;
  CULLSAME[id] = d.cullSame ? 1 : 0;
  BLEND[id] = d.blend ? 1 : 0;
  REPLACE[id] = d.replace ? 1 : 0;
  return d;
}

function item(name, label, o = {}) {
  const id = ITEM_BASE + items.length;
  const d = Object.assign({ id, name, label, stack: 64, icon: 'i_' + name }, o);
  items.push(d); I[name] = id; byName[name] = d;
  return d;
}

export const getItem = (id) => (id < ITEM_BASE ? blocks[id] : items[id - ITEM_BASE]);

const plant = { type: CROSS, solid: false, hard: 0, sound: 'grass', replace: true, drop: 'none' };
const tsb = (top, side, bottom) => ({ top, side, bottom: bottom ?? top });

blk('air', 'Air', { type: NONE, opaque: false, solid: false, replace: true });
blk('stone', 'Stone', { hard: 1.5, tool: 'pick', tier: 1, drop: 'cobble' });
blk('cobble', 'Cobble', { hard: 2, tool: 'pick', tier: 1 });
blk('mossy_cobble', 'Mossy Cobble', { hard: 2, tool: 'pick', tier: 1 });
blk('dirt', 'Dirt', { hard: 0.5, tool: 'shovel', sound: 'dirt' });
blk('grass', 'Turf', { hard: 0.6, tool: 'shovel', sound: 'grass', drop: 'dirt', tex: tsb('grass_top', 'grass_side', 'dirt') });
blk('snowy_grass', 'Frosted Turf', { hard: 0.6, tool: 'shovel', sound: 'grass', drop: 'dirt', tex: tsb('snow', 'snowy_side', 'dirt') });
blk('sand', 'Sand', { hard: 0.5, tool: 'shovel', sound: 'sand', falls: true });
blk('gravel', 'Gravel', { hard: 0.6, tool: 'shovel', sound: 'sand', falls: true });
blk('clay', 'Clay', { hard: 0.6, tool: 'shovel', sound: 'dirt' });
blk('snow', 'Snow', { hard: 0.3, tool: 'shovel', sound: 'sand' });
blk('ice', 'Ice', { hard: 0.5, tool: 'pick', sound: 'glass', opaque: false, opacity: 1, blend: true, cullSame: true, drop: 'none' });
blk('water', 'Water', { type: LIQUID, solid: false, opacity: 2, blend: true, hard: -1, replace: true, hidden: true });
blk('lava', 'Magma', { type: LIQUID, solid: false, opacity: 15, light: 14, hard: -1, replace: true, hidden: true });
blk('bedrock', 'Bedrock', { hard: -1 });
blk('basalt', 'Basalt', { hard: 10, tool: 'pick', tier: 5 });
blk('sandstone', 'Sandstone', { hard: 0.8, tool: 'pick', tier: 1, tex: tsb('sandstone_top', 'sandstone') });

for (const [w, label] of [['oak', 'Oak'], ['birch', 'Birch'], ['pine', 'Pine']]) {
  blk(w + '_log', label + ' Log', { hard: 2, tool: 'axe', sound: 'wood', tex: tsb(w + '_log_top', w + '_log'), group: 'log' });
  blk(w + '_leaves', label + ' Leaves', { hard: 0.2, sound: 'grass', opaque: false, opacity: 1, ao: true, drop: 'none' });
  blk(w + '_planks', label + ' Planks', { hard: 2, tool: 'axe', sound: 'wood', group: 'planks' });
}

blk('cactus', 'Cactus', { hard: 0.4, sound: 'cloth', tex: tsb('cactus_top', 'cactus') });
blk('coal_ore', 'Coal Ore', { hard: 3, tool: 'pick', tier: 1, drop: 'coal' });
blk('copper_ore', 'Copper Ore', { hard: 3, tool: 'pick', tier: 1 });
blk('iron_ore', 'Iron Ore', { hard: 3, tool: 'pick', tier: 2 });
blk('gold_ore', 'Gold Ore', { hard: 3, tool: 'pick', tier: 4 });
blk('crystal_ore', 'Crystal Ore', { hard: 3, tool: 'pick', tier: 4, drop: 'crystal' });
blk('copper_block', 'Copper Block', { hard: 4, tool: 'pick', tier: 2 });
blk('iron_block', 'Iron Block', { hard: 5, tool: 'pick', tier: 2 });
blk('gold_block', 'Gold Block', { hard: 4, tool: 'pick', tier: 4 });
blk('crystal_block', 'Crystal Block', { hard: 5, tool: 'pick', tier: 4 });
blk('glass', 'Glass', { hard: 0.3, sound: 'glass', opaque: false, cullSame: true, drop: 'none' });
blk('brick', 'Bricks', { hard: 2, tool: 'pick', tier: 1 });
blk('stone_brick', 'Stone Bricks', { hard: 1.5, tool: 'pick', tier: 1 });
blk('bookshelf', 'Bookshelf', { hard: 1.5, tool: 'axe', sound: 'wood', tex: tsb('oak_planks', 'bookshelf') });
blk('workbench', 'Workbench', { hard: 2.5, tool: 'axe', sound: 'wood', tex: tsb('workbench_top', 'workbench_side', 'oak_planks'), station: 'workbench' });
blk('kiln', 'Kiln', { hard: 3.5, tool: 'pick', tier: 1, tex: tsb('stone_brick', 'kiln'), station: 'kiln', light: 8 });
blk('lamp', 'Lamp', { hard: 0.3, sound: 'glass', light: 15 });
blk('torch', 'Torch', { type: TORCH, solid: false, hard: 0, sound: 'wood', light: 14 });
blk('thatch', 'Thatch', { hard: 0.5, sound: 'grass' });

const CLOTH = [['white', 'White'], ['red', 'Red'], ['orange', 'Orange'], ['yellow', 'Yellow'], ['green', 'Green'], ['blue', 'Blue'], ['purple', 'Purple'], ['black', 'Black']];
for (const [c, label] of CLOTH) blk('cloth_' + c, label + ' Cloth', { hard: 0.8, sound: 'cloth' });

blk('tall_grass', 'Wild Grass', { ...plant });
blk('flower_red', 'Red Bloom', { ...plant, drop: undefined });
blk('flower_yellow', 'Sun Bloom', { ...plant, drop: undefined });
blk('flower_blue', 'Bell Bloom', { ...plant, drop: undefined });
blk('mushroom', 'Mushroom', { ...plant, drop: undefined });
blk('dry_bush', 'Dry Bush', { ...plant });

// ---- Items ----
item('stick', 'Stick');
item('coal', 'Coal');
item('copper_ingot', 'Copper Ingot');
item('iron_ingot', 'Iron Ingot');
item('gold_ingot', 'Gold Ingot');
item('crystal', 'Crystal');
item('fiber', 'Plant Fiber');
item('apple', 'Apple', { food: 4 });

export const TIERS = [
  ['wood', 'Wooden', 1, 2, 60, '#planks'],
  ['stone', 'Stone', 2, 4, 132, 'cobble'],
  ['copper', 'Copper', 3, 5, 200, 'copper_ingot'],
  ['iron', 'Iron', 4, 6.5, 320, 'iron_ingot'],
  ['crystal', 'Crystal', 5, 9, 1200, 'crystal'],
];
const TOOLS = [['pick', 'Pickaxe', 3], ['axe', 'Hatchet', 3], ['shovel', 'Spade', 1]];
for (const [t, tl, tier, speed, dur] of TIERS)
  for (const [k, kl] of TOOLS)
    item(t + '_' + k, tl + ' ' + kl, { stack: 1, tool: { type: k, tier, speed, dur } });

// ---- Recipes ----
// station: null = craft anywhere, otherwise requires an open workbench / kiln.
export const recipes = [];
const rec = (out, n, ins, station = null) => recipes.push({ out, n, ins, station });

for (const w of ['oak', 'birch', 'pine']) rec(w + '_planks', 4, [[w + '_log', 1]]);
rec('stick', 4, [['#planks', 2]]);
rec('workbench', 1, [['#planks', 4]]);
rec('torch', 4, [['coal', 1], ['stick', 1]]);
for (const [t, , , , , mat] of TIERS)
  for (const [k, , n] of TOOLS) rec(t + '_' + k, 1, [[mat, n], ['stick', 2]], 'workbench');
rec('kiln', 1, [['cobble', 8]], 'workbench');
rec('stone_brick', 4, [['stone', 4]], 'workbench');
rec('sandstone', 1, [['sand', 4]], 'workbench');
rec('mossy_cobble', 1, [['cobble', 1], ['fiber', 1]], 'workbench');
rec('thatch', 1, [['fiber', 4]], 'workbench');
rec('cloth_white', 1, [['fiber', 4]], 'workbench');
rec('cloth_red', 1, [['cloth_white', 1], ['flower_red', 1]], 'workbench');
rec('cloth_yellow', 1, [['cloth_white', 1], ['flower_yellow', 1]], 'workbench');
rec('cloth_blue', 1, [['cloth_white', 1], ['flower_blue', 1]], 'workbench');
rec('cloth_orange', 2, [['cloth_white', 2], ['flower_red', 1], ['flower_yellow', 1]], 'workbench');
rec('cloth_purple', 2, [['cloth_white', 2], ['flower_red', 1], ['flower_blue', 1]], 'workbench');
rec('cloth_green', 1, [['cloth_white', 1], ['cactus', 1]], 'workbench');
rec('cloth_black', 1, [['cloth_white', 1], ['coal', 1]], 'workbench');
rec('bookshelf', 1, [['#planks', 6], ['fiber', 3]], 'workbench');
rec('lamp', 1, [['glass', 4], ['gold_ingot', 1], ['torch', 1]], 'workbench');
for (const m of ['copper', 'iron', 'gold']) {
  rec(m + '_block', 1, [[m + '_ingot', 9]], 'workbench');
  rec(m + '_ingot', 9, [[m + '_block', 1]], 'workbench');
}
rec('crystal_block', 1, [['crystal', 9]], 'workbench');
rec('crystal', 9, [['crystal_block', 1]], 'workbench');
rec('coal', 1, [['#log', 2]], 'kiln');
rec('stone', 4, [['cobble', 4], ['coal', 1]], 'kiln');
rec('glass', 4, [['sand', 4], ['coal', 1]], 'kiln');
rec('brick', 4, [['clay', 4], ['coal', 1]], 'kiln');
for (const m of ['copper', 'iron', 'gold']) rec(m + '_ingot', 2, [[m + '_ore', 2], ['coal', 1]], 'kiln');

/** Does an item id satisfy an ingredient name (plain name or #group)? */
export function matches(id, ing) {
  const d = getItem(id);
  if (!d) return false;
  return ing[0] === '#' ? d.group === ing.slice(1) : d.name === ing;
}

/** Map texture names to atlas layers. `tiles` is the ordered list of tile names. */
export function resolveTextures(names) {
  const ix = (n) => { const i = names.indexOf(n); if (i < 0) throw new Error('missing texture ' + n); return i; };
  for (const d of blocks) {
    if (d.type === NONE) continue;
    const t = typeof d.tex === 'string' ? { top: d.tex, side: d.tex, bottom: d.tex } : d.tex;
    const s = ix(t.side);
    FACE_TEX.set([s, s, ix(t.top), ix(t.bottom), s, s], d.id * 6);
    d.sideTex = t.side; d.topTex = t.top;
  }
  for (const d of items) d.layer = ix(d.icon);
}
