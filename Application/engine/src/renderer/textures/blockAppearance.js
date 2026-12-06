import {redstoneAppearance} from './redstoneAppearance.js';
import { normalizeBlockId } from '../blockIdentity.js';
import { VANILLA_IDS } from '../catalog/vanillaCatalog.js';
import { DYES, WOODS, woodFor, dyeFor, mix } from './palette.js';

const cache=new Map();
const textureStates=['door_hinge_bit','head_piece_bit','redstone_signal','rail_data_bit','output_lit_bit','output_subtract_bit','color','upper_block_bit','lit','lit_bit','powered_bit','growth','age','age_bit','honey_level','fill_level','candles','bite_counter','books_stored','berries','end_portal_eye_bit','rail_direction','minecraft:vertical_half'];
const tile=(pattern,color,accent='#d8ceb0',detail='')=>({pattern,color,accent,detail});
const all=spec=>Array(6).fill(spec);
const sides=(side,top,bottom=top,front=side)=>[side,side,top,bottom,side,front];
const stoneColors={sulfur:'#c7b45d',cinnabar:'#a9574c',resin:'#cc7e36',blackstone:'#423b49',deepslate:'#4e505a',granite:'#a47f70',diorite:'#c2c2b7',andesite:'#858b88',tuff:'#7a8272',calcite:'#dddcd0',dripstone:'#9d8271',sandstone:'#d6c394',red_sandstone:'#bb7951',end_stone:'#d9dba6',purpur:'#b38caf',prismarine:'#6a9d91',quartz:'#e0dbcc',basalt:'#626369',netherrack:'#804b4e',nether_brick:'#553a48',red_nether:'#99453d',mud:'#756759',bone:'#d9d1ae',stone:'#8e9697'};
const namedColors={amethyst:'#9f83c5',coal:'#3c4248',diamond:'#70c8c4',emerald:'#4caa76',gold:'#dab650',iron:'#bdc4c3',lapis:'#4265a2',netherite:'#574f50',copper:'#bb815d',redstone:'#be4944'};
const floral={poppy:'#db5345',dandelion:'#efcf5a',golden_dandelion:'#f4c95c',allium:'#b986ce',azure_bluet:'#e8e0cb',cornflower:'#7194d2',blue_orchid:'#8fc7dd',oxeye_daisy:'#f1ecd8',wither_rose:'#544450',lily_of_the_valley:'#f1ecdc',lilac:'#b98caf',peony:'#dfa3c0',sunflower:'#e0ba4b',closed_eyeblossom:'#bc9971',open_eyeblossom:'#f5b34b',cactus_flower:'#dd87ac'};

function resolveName(id,states) {
  let n=normalizeBlockId(id).split(':').slice(1).join(':').replace(/^original_/,'').replace(/_(upper|lower)$/,'');
  if (id.startsWith('structureworld:original_')) return n;
  if (n==='planks') return (states.wood_type||'oak')+'_planks';
  if (['log','log2','leaves','leaves2'].includes(n)) return (states.old_log_type||states.new_log_type||states.old_leaf_type||states.new_leaf_type||'oak')+'_'+(n.includes('leaves')?'leaves':'log');
  if (states.color && /^(wool|concrete|concrete_powder|stained_glass|stained_glass_pane|carpet|terracotta|shulker_box)$/.test(n)) n=states.color+'_'+n;
  if (n==='stone'&&states.stone_type) n=states.stone_type;
  return n;
}

export function getOriginalAppearance(blockOrId,states={}) {
  const block=typeof blockOrId==='string'?{id:blockOrId,states}:blockOrId;
  if(!normalizeBlockId(block.id).startsWith('minecraft:')&&!block.id.startsWith('structureworld:original_')) {
    return {name:block.id,key:block.id,known:false,authorship:'StructureWorld fallback',family:'custom',faces:all(tile('unknown','#8f6a92','#d1b7d0')),layer:'opaque',coverage:'custom'};
  }
  const s=block.visual?.bed?{...block.states,color:block.visual.bed.color}:block.states||{},name=resolveName(block.id,s);
  const relevant=textureStates.filter(k=>s[k]!==undefined).map(k=>[k,s[k]]);
  const key=JSON.stringify([name,relevant]);
  if (cache.has(key)) return cache.get(key);
  const result=describe(name,s);
  result.name=name;result.key=key;
  result.known=VANILLA_IDS.has(normalizeBlockId(block.id));
  result.authorship='StructureWorld original 32×32';
  cache.set(key,result);
  return result;
}

function describe(n,s) {
  const circuit=redstoneAppearance(n,s);if(circuit)return circuit;
  let family='mineral',layer='opaque',faces;
  const wood=woodFor(n),[plank,bark,heart]=WOODS[wood];
  const dye=dyeFor(n),color=DYES[dye]||'#b69a68';
  const set=(f,p,c,a,d='')=>{family=f;faces=all(tile(p,c,a,d));};
  const woodParts=/planks|slab|stairs|fence|gate|button|pressure_plate|sign|shelf|trapdoor|door|mosaic/.test(n);
  const hasWood=Object.keys(WOODS).some(w=>n.includes(w))||/^(wooden_|standing_sign|wall_sign|fence_gate|trapdoor|standing_banner|wall_banner)/.test(n);
  const rock=Object.keys(stoneColors).sort((a,b)=>b.length-a.length).find(k=>n.includes(k));
  const ore=Object.keys(namedColors).find(k=>n.includes(k));
  if (['air','cave_air','void_air','structure_void','barrier','bubble_column'].includes(n)||/^light_block/.test(n)) {
    set('invisible','empty','#000000');layer='cutout';
  } else if (/^(unknown)$/.test(n)) {
    set('diagnostic','unknown','#775386','#c9b1da');
  } else if (/^element_\d+$/.test(n)) {
    const atomic=Number(n.split('_')[1]);
    set('education','element',atomic<3?'#81b2b3':atomic<21?'#8da771':atomic<57?'#a28bb2':'#bc9c70','#e3e8da',String(atomic));
  } else if (/portal/.test(n)&&!n.includes('frame')) {
    set('portal','portal',n==='end_portal'?'#173b42':'#7352a1','#bc95db');layer='glass';
  } else if (/water/.test(n)&&!n.includes('lily')&&!n.includes('cauldron')&&!n.includes('underwater')) {
    set('water','water','#477f9e','#99cbd2');layer='water';
  } else if (/^(flowing_)?lava$/.test(n)) {
    set('lava','lava','#de813d','#f5d77c');layer='emissive';
  } else if (/glass|ice|ice_crystal|icicle/.test(n)) {
    set(n.includes('glass')?'glass':'ice',n.includes('glass')?'glass':'ice',DYES[dye]|| (n==='tinted_glass'?'#625d72':n==='blue_ice'?'#8cc3d4':'#b1d5df'),'#e3f1e8');
    layer='glass';
  } else if (/leaves/.test(n)) {
    const leaf=wood==='cherry'?'#dca5b3':wood==='pale_oak'?'#a6ad91':wood==='spruce'?'#4d7765':wood==='birch'?'#85a25e':n.includes('red_poplar')?'#b55b42':n.includes('orange_poplar')?'#c78d45':n.includes('yellow_poplar')?'#c7af50':'#638c4f';
    set('foliage','leaves',leaf,n.includes('flower')?'#d1a0bd':mix(leaf,'#e5d78c',.25),n.includes('flower')?'flower':'');layer='cutout';
  } else if (/coral/.test(n)) {
    const c=n.includes('dead')?'#a29c8a':n.includes('brain')?'#c379a0':n.includes('bubble')?'#a57bc2':n.includes('fire')?'#bd675a':n.includes('horn')?'#d6b45c':'#628db6';
    set('coral',n.endsWith('block')?'coral':'coral_branch',c,'#e8d3b6');if(!n.endsWith('block'))layer='cutout';
  } else if (/campfire/.test(n)) {
    family='campfire';faces=sides(tile('bark','#886b4e'),tile('embers',n.includes('soul')?'#4c9fa8':'#c97a3c','#e9ca79'),tile('planks','#6a513c'));
  } else if (/fire$/.test(n)) {
    set('fire','fire',n.includes('soul')?'#55b5c2':'#efa353',n.includes('soul')?'#b4e6df':'#ffe1a1');layer='cutout';
  } else if (/flower_pot|decorated_pot/.test(n)) {
    family='pottery';faces=sides(tile('pot','#a57559','#d4ad80'),tile('pot_top','#9d7056','#d4ad80'));
  } else if (/head$|skull$|dried_ghast/.test(n)) {
    const c=n.includes('creeper')?'#6d995b':n.includes('zombie')?'#819360':n.includes('piglin')?'#c59a83':n.includes('player')?'#cba486':n.includes('dragon')||n.includes('wither')?'#444149':'#cbc9b3';
    family='head';faces=sides(tile('smooth',c),tile('smooth',c),tile('smooth',c),tile('face',c,'#37383b',n));
  } else if (/chest/.test(n)) {
    const c=n.includes('copper')?copperColor(n):n.includes('ender')?'#3f5a59':'#b58b51';
    family='storage';faces=sides(tile('chest_side',c,'#5b4532'),tile('chest_top',c,'#5b4532'),tile('planks',c),tile('chest_front',c,n.includes('trapped')?'#a94a3d':'#d1c7a0'));
  } else if (/barrel/.test(n)) {
    family='storage';faces=sides(tile('barrel','#9f8053','#54544b'),tile('barrel_top','#b09261','#57594f'));
  } else if (/door|trapdoor/.test(n)) {
    const metal=/iron|copper/.test(n),c=n.includes('copper')?copperColor(n):metal?'#bbc3be':plank;
    family='door';const upper=!!s.upper_block_bit;
    const front={...tile(n.includes('trapdoor')?'trapdoor':upper?'door_upper':'door_lower',c,metal?'#4f6965':bark,wood),flipX:!!s.door_hinge_bit};
    faces=n.includes('trapdoor')?all(front):sides(tile('planks',c),tile('planks',c),tile('planks',c),front);
    if(!n.includes('trapdoor'))faces[4]={...front,flipX:!front.flipX};layer='cutout';
  } else if (/shelf|bookshelf/.test(n)) {
    family='bookshelf';faces=sides(tile('planks',plank),tile('planks',plank),tile('planks',plank),tile('bookshelf',plank,'#a7564d'));
  } else if (hasWood && /log|wood$|stem$|hyphae|bamboo_block/.test(n)) {
    family='timber';const stripped=n.startsWith('stripped_');
    const side=tile(stripped?'stripped':wood==='birch'?'birch_bark':'bark',stripped?heart:bark,heart,wood);
    faces=sides(side,/wood$|hyphae/.test(n)?side:tile('rings',heart,bark));
  } else if(n==='ladder'){
    set('woodwork','ladder',plank,bark);layer='cutout';
  } else if ((hasWood&&woodParts)||/^scaffolding$/.test(n)) {
    set('woodwork',n.includes('mosaic')?'mosaic':'planks',plank,bark,wood);
  } else if (/grass_block|mycelium|podzol|nylium/.test(n)) {
    const top=n.includes('mycelium')?'#a095a7':n.includes('podzol')?'#8f794e':n.includes('crimson')?'#b04e64':n.includes('warped')?'#4c9c8d':'#79a65a';
    family='soil';faces=sides(tile('grass_side','#8a7052',top,n),tile('grass',top,mix(top,'#e5db92',.25)),tile('dirt','#897055'));
  } else if (/dirt|mud|path$|farmland|rooted/.test(n)&&!n.includes('brick')) {
    const c=n.includes('mud')?'#746a61':n.includes('path')?'#b09a6b':'#947859';
    family='soil';faces=sides(tile('dirt',c,'#c0a47f',n),tile(n==='farmland'?'farmland':'dirt',c,'#baa47c',n));
  } else if (/ore$/.test(n)) {
    family='ore';const base=n.includes('deepslate')?'#575c64':n.includes('nether')?'#854e51':'#969c9a';
    faces=all(tile('ore',base,namedColors[ore]||'#d5c5a5',ore||'quartz'));layer=n.startsWith('lit_')?'emissive':'opaque';
  } else if (/copper/.test(n)||n.includes('lightning_rod')) {
    const c=copperColor(n);set('copper',n.includes('grate')||n.includes('bars')?'grate':n.includes('chain')?'chain':n.includes('bulb')?'lamp':n.includes('chiseled')?'chiseled':'copper',c,'#e7c38d');
    if(/grate|bars|chain/.test(n))layer='cutout';
    if(n.includes('bulb')&&(s.lit||s.lit_bit))layer='emissive';
  } else if (/wool|carpet|banner|bed$/.test(n)) {
    const fabric=n==='straw_bed'?'#b6a35d':n==='bed'?DYES[s.color]||'#bb5550':DYES[dye]||'#7e9b58';
    if(n.endsWith('bed')){
      family='fabric';faces=sides(tile('bed_side',fabric),tile(s.head_piece_bit?'bed_head':'bed_foot',fabric),tile('planks',plank));
    }else set('fabric',n.includes('banner')?'banner':'woven',fabric,'#e3d5b2');
  } else if (/concrete|terracotta|hardened_clay/.test(n)) {
    set('ceramic',n.includes('glazed')?'glazed':n.includes('powder')?'sand':n.includes('terracotta')||n==='hardened_clay'?'clay':'smooth',DYES[dye]||'#ae7c60',mix(DYES[dye]||'#ae7c60','#eee0b6',.5),n);
  } else if (/shulker/.test(n)) {
    set('storage','shulker',DYES[dye]||'#a184a3','#eee0c1');
  } else if (/candle/.test(n)) {
    set('wax','candle',DYES[dye]||'#ddcfa7','#57494a');
  } else if (n==='cake') {
    family='food';faces=sides(tile('cake_side','#d1a36f','#f2dfc1'),tile('cake_top','#eee1c7','#bd605d'),tile('smooth','#c69662'));
  } else if (/pumpkin|melon/.test(n)&&!n.includes('stem')) {
    const pumpkin=!n.includes('melon'),c=pumpkin?'#cf934a':'#8aa453';
    family='food';faces=sides(tile('gourd',c,pumpkin?'#a06439':'#527448'),tile('gourd_top',c,'#697346'),tile('gourd_top',c),tile(/carved|lit_/.test(n)?'pumpkin_face':'gourd',c,n.startsWith('lit_')?'#f5d17d':'#624333'));
  } else if (/mushroom_block|mushroom_stem/.test(n)) {
    family='fungal';faces=all(tile(n==='mushroom_stem'?'stripped':'mushroom',n.startsWith('red')?'#bd6253':n.startsWith('brown')?'#a99078':'#d0c6ae','#e5d7be'));
  } else if (/cactus$/.test(n)) {
    family='cactus';faces=sides(tile('cactus','#6a9659','#344d39'),tile('cactus_top','#8bac69','#c0bf84'));
  } else if (isPlant(n)) {
    let flower=Object.keys(floral).find(f=>n===f||n.startsWith(f+'_'));
    const sapling=/sapling|propagule/.test(n),crop=/wheat|beetroot|carrots|potatoes|nether_wart/.test(n);
    const tulip=n.includes('tulip'),dry=/dry|deadbush/.test(n);
    let c=flower?floral[flower]:tulip?DYES[dye]||'#e4a4b9':n.includes('rose')?'#c06570':n.includes('fungus')?n.includes('warped')?'#67aaa0':'#b46571':n.includes('eyeblossom')?'#d5ac69':'#e6ca6c';
    if(/mushroom|fungus/.test(n))c=n.includes('brown')?'#a07c5d':n.includes('warped')?'#61a69b':'#bc5e53';
    const lower=s.upper_block_bit===false||s.upper_block_bit===0;
    const tall=/sunflower|lilac|rose_bush|peony|tall_grass|large_fern|pitcher_plant/.test(n);
    const motif=tall&&lower?'plant_stem':n==='reeds'?'reeds':sapling?'sapling':crop?'crop':/fern|grass|roots|sprouts|seagrass|kelp/.test(n)?'grass_plant':'flower';
    set('plant',motif,dry?'#a99b67':sapling&&wood==='cherry'?'#c99fac':sapling?'#779759':'#668e4b',c,crop?`${n}:${s.growth??7}`:n);
    layer='cutout';
  } else if (/vine|lichen|web|roots/.test(n)) {
    set('climber',/web/.test(n)?'web':'vine',/web/.test(n)?'#d7d9c6':'#64865a','#a2b985',n);layer='cutout';
  } else if (/torch|lantern|end_rod/.test(n)) {
    set('light','lantern',n.includes('soul')?'#78c4c8':n.includes('redstone')?'#cf6052':'#eac279','#685545',n);layer='emissive';
  } else if (/rail/.test(n)) {
    set('rail','rail',/golden|powered/.test(n)?'#cfb260':'#aab2b0','#826845',String(s.rail_direction||0));layer='cutout';
  } else if (/iron_bars|chain$/.test(n)) {
    set('metalwork',n.includes('chain')?'chain':'grate','#aab5b1','#d8e0cf');layer='cutout';
  } else if (/snow/.test(n)) {
    set('snow','snow','#dfe8dd','#f2f3df');
  } else if (/sand|gravel|clay$/.test(n)&&!n.includes('sandstone')&&!n.includes('soul')) {
    set('sediment',n.includes('gravel')?'gravel':n==='clay'?'clay':'sand',n==='red_sand'?'#c68c59':n.includes('gravel')?'#9c9a93':n==='clay'?'#a2b1b7':'#d9c69d','#eddfb7',n.includes('suspicious')?'suspicious':'');
  } else if (/crafting_table|crafter|cartography_table|fletching_table|smithing_table|loom|stonecutter|grindstone/.test(n)) {
    family='workshop';const base=n.includes('smith')?'#6c6261':n.includes('grind')||n.includes('stonecutter')?'#9d9e95':'#ad895d';
    faces=sides(tile('workbench_side',base,'#664f3e',n),tile('workbench_top',base,'#4d453c',n));
  } else if (/furnace|smoker|dispenser|dropper|observer|piston/.test(n)) {
    const front=n.includes('piston')?'piston':n.includes('observer')?'observer':n.includes('dispenser')||n.includes('dropper')?'dispenser':'furnace';
    family='mechanism';faces=sides(tile('cobble','#8c9492'),tile('machine_top','#8c9492','#d1d0b9'),tile('cobble','#737e7c'),tile(front,'#909b96',n.startsWith('lit_')?'#ecaa58':'#374646',n));
  } else if (/command_block|jigsaw|structure_block/.test(n)) {
    family='technical';const c=n.includes('chain')?'#80a78e':n.includes('repeating')?'#a292b8':n==='structure_block'?'#505b64':'#c8a077';
    faces=sides(tile('technical',c,'#dde0cb',n),tile('technical',c,n==='structure_block'?'#68c2c2':'#e6d4a7',n));
  } else if (/spawner|vault/.test(n)) {
    set('mechanism','spawner',n.includes('trial')?'#637a76':'#4a5b63','#9bada0',n);layer='cutout';
  } else if (/tnt/.test(n)) {
    family='explosive';faces=sides(tile('tnt','#bd6554','#e8d9bb'),tile('tnt_top','#c47a5f','#54473e'));
  } else if (/redstone|comparator|repeater|trip_wire|target|lever|daylight/.test(n)) {
    set('circuit',n.includes('lamp')?'lamp':n==='target'?'target':n.includes('daylight')?'solar':'circuit',n.includes('lamp')?'#8e714d':n.includes('block')?'#a84942':'#8f958b','#c94e45',n);
    if(n.startsWith('lit_'))layer='emissive';
  } else if (/glowstone|shroomlight|sea_lantern|froglight|beacon/.test(n)) {
    set('light',n==='sea_lantern'?'sea_lantern':'glow',n.includes('verdant')?'#b3c9a2':n.includes('pearlescent')?'#c4b3ce':n==='sea_lantern'?'#b6d3c5':n==='beacon'?'#82baba':'#e2c284','#f2e7c5');layer='emissive';
  } else if (/moss|azalea/.test(n)) {
    set('moss','moss',n.startsWith('pale')?'#9b9e80':'#7e9559','#b3b979');
  } else if (/sculk/.test(n)) {
    set('sculk','sculk','#253f47','#69a6a1',n);
  } else if (/honey/.test(n)) {
    set('honey','honeycomb','#c69c4d','#efd37c');if(n==='honey_block')layer='glass';
  } else if (/slime/.test(n)) {
    set('gel','slime','#91ba6d','#cae7a5');layer='glass';
  } else if (/sponge/.test(n)) {
    set('porous','sponge',n==='wet_sponge'?'#99955c':'#c9bd73','#777945');
  } else if (/beehive|bee_nest/.test(n)) {
    family='apiary';faces=sides(tile(n==='beehive'?'beehive':'nest','#b49b65','#66533c'),tile('planks','#c0a474'));
  } else if (/noteblock|note_block|jukebox/.test(n)) {
    family='music';faces=sides(tile('speaker','#9c7754','#544638'),tile(n==='jukebox'?'jukebox':'speaker','#ac8960','#4e4438'));
  } else if (/hay|dried_kelp/.test(n)) {
    family='bale';faces=sides(tile('bale',n==='dried_kelp_block'?'#67745a':'#c4ac63','#9b6647'),tile('bale_top','#d5bc71','#a09153'));
  } else if (/obsidian|ancient_debris|respawn_anchor|crying/.test(n)) {
    set('volcanic',n==='ancient_debris'?'debris':'obsidian',n==='ancient_debris'?'#897366':'#454354',n==='crying_obsidian'?'#b08cc4':'#786882',n);
  } else if (/amethyst|sulfur_spike|dripstone/.test(n)) {
    set('crystal','crystal',n.includes('amethyst')?'#a78dca':n.includes('sulfur')?'#d4c36e':'#a78e7c','#e5d6b9');layer=/bud|cluster/.test(n)?'cutout':'opaque';
  } else if (rock) {
    const c=stoneColors[rock];
    set('masonry',/chiseled/.test(n)?'chiseled':/brick/.test(n)?'bricks':/tile/.test(n)?'tiles':/cobble/.test(n)?'cobble':/basalt/.test(n)?'basalt':/polished|smooth/.test(n)?'smooth':rock==='netherrack'?'netherrack':'stone',c,mix(c,'#dfd0ae',.22),/cracked|mossy|infested/.test(n)?n:'');
  } else if (ore&&/block$|pressure_plate/.test(n)) {
    set('mineral','metal',namedColors[ore],mix(namedColors[ore],'#f2e1ab',.4),n.startsWith('raw_')?'raw':'');
  } else {
    return specialAppearance(n);
  }
  return {family,faces,layer,coverage:'authored'};
}

function copperColor(n) {return n.includes('oxidized')?'#6fa58a':n.includes('weathered')?'#83a080':n.includes('exposed')?'#ae9370':'#c18a69';}
function isPlant(n) {
  return /sapling|propagule|flower|tulip|orchid|daisy|poppy|dandelion|fern|grass$|roots$|sprouts|bush|petals|eyeblossom|wheat|carrots|potatoes|beetroot|fungus|mushroom$|nether_wart$|kelp$|reeds$|pitcher|seagrass|sunflower|lilac|peony|allium|azure_bluet|wither_rose|lily_of_the_valley|melon_stem|pumpkin_stem|red_shrub|spore_blossom/.test(n);
}

function specialAppearance(n) {
  const specs={
    bedrock:['stone','#555b5d','#b1b1a1'], brick_block:['bricks','#b37e68','#dbc49c'], brick:['bricks','#b37e68','#dbc49c'],
    border_block:['border','#c6715e','#e7d6ba'], allow:['technical','#a6aa85','#d9deba'], deny:['technical','#796d6d','#d7b5a0'],
    camera:['observer','#5c6669','#d9d9bf'], heavy_core:['metal','#78817b','#b4b8a3'], lodestone:['chiseled','#888e8a','#c9c8b7'],
    composter:['barrel','#9a8056','#554c3c'], cauldron:['metal','#555f65','#a0b0ac'], hopper:['metal','#667575','#a7b9ad'],
    anvil:['metal','#59676b','#a1b0ac'], chipped_anvil:['metal','#59676b','#a1b0ac'], damaged_anvil:['metal','#59676b','#a1b0ac'],
    bell:['metal','#d5b86e','#f0d99b'], conduit:['technical','#789e99','#e1d5a8'], enchanting_table:['enchant','#605164','#cb7a70'],
    brewing_stand:['metal','#8a8065','#c8b68b'], lectern:['workbench_top','#b99a68','#806745'], cocoa:['gourd','#9a7953','#d2ae6e'],
    turtle_egg:['egg','#d6d6b1','#789c78'], sniffer_egg:['egg','#a8a077','#9b7196'], dragon_egg:['obsidian','#4e455e','#af84b6'],
    end_portal_frame:['portal_frame','#7a9f8a','#b9c8a0'], end_bricks:['bricks','#d8d6a6','#eef0c7'],
    web:['web','#e1e3cd','#b5bba5'], waterlily:['lily','#6c9659','#b3ba79'], frog_spawn:['spawn','#d5dfca','#4d5a45'],
    sea_pickle:['cactus','#87a666','#d2d9a2'], leaf_litter:['litter','#a1895f','#c6ad72'], resin_clump:['litter','#c98c4f','#e7b96f'],
    chorus_plant:['bark','#957e9c','#c0a7b7'], chorus_flower:['coral','#b69cb7','#e1d2c9'],
    mangrove_roots:['roots','#857456','#b7a076'], muddy_mangrove_roots:['roots','#706858','#aa9472'],
    big_dripleaf:['leaves','#78a366','#adc686'], small_dripleaf_block:['leaves','#78a366','#adc686'],
    frame:['frame','#ad8f61','#dac798'], glow_frame:['frame','#a7b596','#e3e3ba'],
    stonecutter_block:['workbench_top','#969e97','#d6d5c0'], tripwire_hook:['metal','#9fada5','#806b4e'],
    chemical_heat:['technical','#a96e5d','#e0b994'], compound_creator:['lab','#a4b5b3','#7398ad'], lab_table:['lab','#b4b6ad','#68999d'],
    material_reducer:['lab','#a3b0ab','#ab8eae'], element_constructor:['lab','#96aaa7','#d2b46f'], disc_press:['jukebox','#7c8984','#c3ad83'],
    nether_wart_block:['moss','#994c5d','#c48581'], warped_wart_block:['moss','#4c8b83','#80b2a0'],
    soul_sand:['soul','#8c7862','#4f4b45'], soul_soil:['dirt','#746650','#a5916b'], magma:['lava','#a25c44','#e9af65'],
    nether_brick:['bricks','#5c3e47','#9b7b76'], red_nether_brick:['bricks','#9c5349','#be8266'],
    petrified_oak_slab:['planks','#b69a68','#735f43'], petrified_oak_double_slab:['planks','#b69a68','#735f43'],
    creaking_heart:['rings','#9a7959','#bf6c56'], potent_sulfur:['crystal','#cfbb5e','#ece095']
  };
  let spec=specs[n];
  if(!spec&&/brick_(slab|stairs|wall|double_slab)$/.test(n))spec=specs.brick_block;
  if(!spec&&/nether_brick_fence/.test(n))spec=specs.nether_brick;
  if(!spec&&/copper_golem_statue/.test(n))spec=['metal',copperColor(n),'#d7c398'];
  if(!spec&&/bamboo$/.test(n))spec=['bamboo','#aab96b','#d0d48d'];
  if(!spec&&/^quartz_ore/.test(n))spec=['ore','#8d5858','#d2cbb0'];
  if(!spec&&/^iron_|^light_weighted|^heavy_weighted/.test(n))spec=['metal','#b7c2bb','#e0e2cd'];
  if(!spec&&/^snow$/.test(n))spec=['snow','#dfe8dd','#f2f3df'];
  if(!spec&&/tall_dry_grass|short_dry_grass/.test(n))spec=['grass_plant','#a89f6d','#d1c494'];
  const coverage=spec?'authored':'unresolved';
  if(!spec)spec=['unknown','#8f6a92','#d1b7d0'];
  return {family:coverage==='authored'?'special':'unresolved',faces:all(tile(...spec,n)),layer:/web|frame|waterlily|frog_spawn|sea_pickle|leaf_litter|resin_clump/.test(n)?'cutout':'opaque',coverage};
}
