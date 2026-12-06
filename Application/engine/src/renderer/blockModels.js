import {getDetailModel} from './detailModels.js';
import {redstoneShape,getRedstoneModel} from './redstoneModels.js';
import { normalizeBlockId, isAir, isFluid } from './blockIdentity.js';

const box = (x0, y0, z0, x1, y1, z1, texture) => ({ box: [x0, y0, z0, x1, y1, z1], texture });
const full = () => [box(0, 0, 0, 1, 1, 1)];
const state = (s, name, fallback) => s[`minecraft:${name}`] ?? s[name] ?? fallback;

export function blockFacing(states = {}, stair = false) {
  const cardinal = state(states, 'cardinal_direction');
  if (cardinal) return cardinal;
  const facing = state(states, 'facing_direction');
  if (typeof facing === 'string') return facing;
  if (Number.isInteger(facing)) return ['down', 'up', 'north', 'south', 'west', 'east'][facing] || 'north';
  if (stair && states.weirdo_direction !== undefined) return ['east', 'west', 'south', 'north'][states.weirdo_direction] || 'north';
  if (states.direction !== undefined) return ['south', 'west', 'north', 'east'][states.direction] || 'north';
  return 'north';
}

export function facingAngle(facing) {
  return { north: 0, east: -Math.PI / 2, south: Math.PI, west: Math.PI / 2 }[facing] || 0;
}

const shapeCache=new Map();
export function blockShape(id) {
  const key=normalizeBlockId(id);
  if (!shapeCache.has(key)) shapeCache.set(key,resolveBlockShape(key));
  return shapeCache.get(key);
}

function resolveBlockShape(id) {
  if(!normalizeBlockId(id).startsWith('minecraft:')) return 'cube';
  const name = normalizeBlockId(id).split(':')[1];
  const circuitShape=redstoneShape(name);if(circuitShape)return circuitShape;
  if (isAir(id) || /^light_block(?:_\d+)?$/.test(name) || ['structure_void', 'barrier'].includes(name)) return 'invisible';
  if (name.includes('campfire')) return 'campfire';
  if (name==='flower_pot'||name==='decorated_pot') return 'pot';
  if (name==='bookshelf'||name==='chiseled_bookshelf') return 'cube';
  if (name.includes('copper_golem_statue')) return 'statue';
  if (name==='stonecutter_block'||name==='grindstone') return 'workstation';
  if (name==='frame'||name==='glow_frame') return 'flat';
  if (name==='amethyst_cluster'||name.endsWith('_amethyst_bud')) return 'crystal';
  if (name==='chorus_flower') return 'cube';
  if (name==='cocoa') return 'pod';
  if (name==='shelf_mushroom') return 'mushroom_shelf';
  if (name==='spore_blossom') return 'ceiling_plant';
  if (name==='azalea'||name==='flowering_azalea') return 'shrub';
  if (/coral/.test(name)&&!name.endsWith('_block')) return name.includes('fan')?'coral_fan':'plant';
  if (['end_portal','portal'].includes(name)) return 'portal';
  if (name === 'sea_lantern') return 'cube';
  if (name.includes('candle_cake')) return 'candle_cake';
  if (/torchflower|allium|azure_bluet|wither_rose|lilac|peony|lily_of_the_valley|propagule|nether_sprouts|nether_wart|pitcher_|red_shrub|kelp|reeds|mushroom$/.test(name) && !name.includes('block')) return 'plant';
  if (/shelf$/.test(name)) return 'shelf';
  if (/head$|skull$/.test(name)) return 'head';
  if (/egg$/.test(name)) return 'egg';
  if (name.includes('lightning_rod') || name === 'iron_chain') return 'rod';
  if (/comparator|repeater/.test(name)) return 'repeater';
  if (/daylight_detector/.test(name)) return 'detector';
  if (name === 'bell') return 'bell';
  if (name === 'brewing_stand') return 'brewing';
  if (name === 'composter') return 'cauldron';
  if (name === 'scaffolding') return 'scaffolding';
  if (name === 'lectern') return 'lectern';
  if (name === 'lever') return 'lever';
  if (name.includes('piston_arm_collision')) return 'piston_head';
  if (name === 'chorus_plant') return 'chorus';
  if (/dripleaf/.test(name)) return 'dripleaf';
  if (/sea_pickle|cocoa|dried_ghast/.test(name)) return 'small';
  if (/fire$|web$/.test(name)) return 'plant';
  if (/waterlily|frog_spawn|leaf_litter|resin_clump/.test(name)) return 'carpet';
  if (/pointed_dripstone|sulfur_spike|icicle/.test(name)) return 'spike';
  if (name === 'bubble_column') return 'invisible';
  if (isFluid(id)) return 'fluid';
  if (name.includes('double') && name.includes('slab')) return 'cube';
  if (name.endsWith('_stairs')) return 'stairs';
  if (name.includes('slab')) return 'slab';
  if (name.includes('trapdoor')) return 'trapdoor';
  if (name.endsWith('_door') || name === 'wooden_door' || name === 'iron_door') return 'door';
  if (name.includes('fence_gate')) return 'gate';
  if (name.includes('fence')) return 'fence';
  if (name.endsWith('_wall')) return 'wall';
  if (name.includes('glass_pane') || name.endsWith('_bars')) return 'pane';
  if (name.includes('chest')) return 'chest';
  if (name.includes('carpet') || name === 'moss_carpet') return 'carpet';
  if (name.includes('pressure_plate') || ['weighted_pressure_plate_light', 'weighted_pressure_plate_heavy'].includes(name)) return 'plate';
  if (name.endsWith('_bed') || name === 'bed') return 'bed';
  if (name.includes('torch')) return 'torch';
  if (name.endsWith('_lantern') || name==='lantern') return 'lantern';
  if (name.includes('candle')) return 'candle';
  if (name.includes('rail')) return 'rail';
  if (name.includes('button')) return 'button';
  if (name.includes('ladder') || name.includes('vine') || name.includes('lichen')) return 'flat';
  if (name.includes('sign') || name.includes('banner')) return 'sign';
  if (name.includes('sapling') || /flower|tulip|orchid|daisy|poppy|dandelion|fern|tallgrass|tall_grass|dry_grass|short_grass|seagrass|deadbush|wheat|carrot|potato|beetroot|roots|fungus|bush|petals|eyeblossom|melon_stem|pumpkin_stem/.test(name)) return 'plant';
  if (name === 'snow_layer') return 'snow';
  if (name === 'farmland' || name.endsWith('path')) return 'path';
  if (name === 'cactus') return 'cactus';
  if (name === 'bamboo' || name === 'end_rod' || name === 'chain' || name === 'lightning_rod') return 'rod';
  if (name.includes('anvil')) return 'anvil';
  if (name.includes('hopper')) return 'hopper';
  if (name.includes('cauldron')) return 'cauldron';
  if (name.includes('enchanting_table')) return 'table';
  if (name.includes('campfire')) return 'campfire';
  if (name.includes('flower_pot') || name.includes('decorated_pot')) return 'pot';
  if (name.includes('cake')) return 'cake';
  if (name.includes('redstone_wire') || name.includes('trip_wire')) return 'wire';
  return 'cube';
}

export function isFullOpaque(block) {
  if (!block || !['cube','observer'].includes(blockShape(block.id))) return false;
  return !/glass|leaves|ice|grate|spawner|structure_void|barrier/.test(block.id);
}

// Models are independently authored cuboids in block-local coordinates, front facing north (-Z).
const modelCache=new WeakMap();
const emptyStates={};
const redstoneHelpers={solid:isFullOpaque,shape:blockShape,facing:blockFacing,angle:facingAngle};
export function getBlockModel(block,neighbor=()=>null) {
  const shape=blockShape(block.id);
  const circuit=getRedstoneModel(block,neighbor,redstoneHelpers);if(circuit)return circuit;
  const detail=getDetailModel(block,neighbor,redstoneHelpers);if(detail)return detail;
  if (['fence','wall','pane','chorus','fluid','chest'].includes(shape)) return buildBlockModel(block,neighbor);
  const states=block.states || emptyStates;
  let byId=modelCache.get(states);
  if (!byId) {byId=new Map();modelCache.set(states,byId);}
  if (!byId.has(block.id)) byId.set(block.id,buildBlockModel(block,neighbor));
  return byId.get(block.id);
}

function buildBlockModel(block, neighbor = () => null) {
  const s = block.states || {}, shape = blockShape(block.id);
  const facing = blockFacing(s, shape === 'stairs');
  let angle = facingAngle(facing), parts, modelPitch;
  switch (shape) {
    case 'invisible': return { parts: [], angle: 0, shape };
    case 'statue': parts=[box(.25,0,.1875,.75,.125,.8125),box(.3125,.125,.3125,.6875,.6875,.6875),box(.1875,.6875,.1875,.8125,1.125,.8125),box(.125,.3125,.375,.3125,.75,.625),box(.6875,.3125,.375,.875,.75,.625)];break;
    case 'workstation': parts=[box(.125,0,.125,.375,.5,.375),box(.625,0,.625,.875,.5,.875),box(0,.5,0,1,.875,1),box(.25,.875,.4375,.75,1,.5625,'minecraft:iron_block')];break;
    case 'pod': parts=[box(.25,.25,0,.75,.8125,.5),box(.4375,.8125,0,.5625,1,.125)];break;
    case 'shrub': parts=[box(.375,0,.375,.625,.5,.625,'minecraft:oak_log'),box(0,.5,0,1,1,1,'minecraft:azalea_leaves')];break;
    case 'mushroom_shelf': parts=[box(0,.375,0,1,.625,.5)];break;
    case 'ceiling_plant': parts=[{cross:true,height:.75,base:.25}];modelPitch=Math.PI;break;
    case 'crystal': {
      const h=block.id.includes('small')?.3125:block.id.includes('medium')?.5:block.id.includes('large')?.6875:.9375;
      parts=[box(.375,0,.375,.625,h,.625),box(.1875,0,.25,.375,h*.65,.4375),box(.625,0,.5,.8125,h*.8,.6875)];break;
    }
    case 'coral_fan': parts=block.id.includes('wall')?[{quad:[[0,.125,0],[1,.125,0],[1,.5,.75],[0,.5,.75]],normal:[0,1,-.4]}]:[{quad:[[0,.125,1],[1,.125,1],[1,.125,0],[0,.125,0]],normal:[0,1,0]}];break;
    case 'shelf': parts = [box(0,0,.75,1,1,1),box(0,0,0,1,.125,.75),box(0,.875,0,1,1,.75),box(0,.125,0,.125,.875,.75),box(.875,.125,0,1,.875,.75)]; break;
    case 'egg': parts = [box(.3125,0,.3125,.6875,.625,.6875),box(.375,.625,.375,.625,.8125,.625)]; break;
    case 'small': parts = [box(.3125,0,.3125,.6875,.5,.6875)]; break;
    case 'detector': parts = [box(0,0,0,1,.375,1)]; break;
    case 'bell': parts = [box(.25,.25,.25,.75,.75,.75),box(.1875,.1875,.1875,.8125,.3125,.8125),box(.4375,.75,.4375,.5625,1,.5625)]; break;
    case 'brewing': parts = [box(.125,0,.125,.875,.125,.875),box(.4375,.125,.4375,.5625,.875,.5625),box(.1875,.375,.1875,.8125,.5,.3125)]; break;
    case 'scaffolding': parts = [box(0,.875,0,1,1,1),...[[0,0],[.875,0],[0,.875],[.875,.875]].map(([x,z])=>box(x,0,z,x+.125,.875,z+.125))]; break;
    case 'lectern': parts = [box(0,0,0,1,.125,1),box(.3125,.125,.3125,.6875,.75,.6875),box(0,.75,.125,1,.875,.875)]; break;
    case 'portal': parts = [box(0,0,.4375,1,1,.5625)]; break;
    case 'dripleaf': parts = [box(.4375,0,.4375,.5625,.875,.5625),box(0,.875,0,1,.9375,1)]; break;
    case 'spike': parts = [box(.25,0,.25,.75,.375,.75),box(.3125,.375,.3125,.6875,.75,.6875),box(.4375,.75,.4375,.5625,1,.5625)]; break;
    case 'chorus': {
      angle=0;parts=[box(.3125,.3125,.3125,.6875,.6875,.6875)];
      for (const [dx,dy,dz] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) {
        const other=neighbor(block.x+dx,block.y+dy,block.z+dz);
        if (other && /chorus|end_stone/.test(other.id)) parts.push(box(dx<0?0:.3125,dy<0?0:.3125,dz<0?0:.3125,dx>0?1:.6875,dy>0?1:.6875,dz>0?1:.6875));
      }
      break;
    }
    case 'slab': {
      const top = state(s, 'vertical_half') === 'top' || s.top_slot_bit === 1 || s.top_slot_bit === true;
      parts = [box(0, top ? .5 : 0, 0, 1, top ? 1 : .5, 1)]; break;
    }
    case 'fence': case 'wall': case 'pane': {
      angle = 0;
      const width = shape === 'pane' ? .125 : shape === 'wall' ? .5 : .25;
      const lo = .5 - width / 2, hi = .5 + width / 2;
      const hidePost=shape==='wall'&&(s.wall_post_bit===0||s.wall_post_bit===false);
      parts = hidePost?[]:[box(lo, 0, lo, hi, 1, hi)];
      const dirs = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
      for (const [dir, [dx, dz]] of Object.entries(dirs)) {
        const other = neighbor(block.x + dx, block.y, block.z + dz);
      const connection = state(s, `connection_${dir}`) ?? s[`wall_connection_type_${dir}`];
        if (connection === false || connection === 0 || connection === 'none') continue;
        if (!connection && !(other && (isFullOpaque(other) || blockShape(other.id) === shape || blockShape(other.id) === 'gate'))) continue;
        const x0 = dx < 0 ? 0 : lo, x1 = dx > 0 ? 1 : hi;
        const z0 = dz < 0 ? 0 : lo, z1 = dz > 0 ? 1 : hi;
        if (shape === 'fence') parts.push(box(x0, .375, z0, x1, .5625, z1), box(x0, .75, z0, x1, .9375, z1));
        else parts.push(box(x0, 0, z0, x1, shape === 'wall' && connection!=='tall' ? .875 : 1, z1));
      }
      break;
    }
    case 'gate':
      parts = [box(0, 0, .375, .1875, 1, .625), box(.8125, 0, .375, 1, 1, .625)];
      if (!s.open_bit) parts.push(box(.1875, .375, .4375, .8125, .5625, .5625), box(.1875, .75, .4375, .8125, .9375, .5625));
      break;
    case 'rail': {
      angle=0;modelPitch=0;const d=Number(s.rail_direction)||0;
      const height=(x,z)=>.03125+(d===2?x:d===3?1-x:d===4?1-z:d===5?z:0);
      parts=[{quad:[[0,height(0,1),1],[1,height(1,1),1],[1,height(1,0),0],[0,height(0,0),0]],normal:[d===2?-1:d===3?1:0,1,d===4?1:d===5?-1:0]}];break;
    }
    case 'carpet': case 'wire': parts = [box(0, 0, 0, 1, shape === 'carpet' ? .0625 : .03125, 1)]; break;
    case 'snow': parts = [box(0, 0, 0, 1, Math.min(1, ((s.height || 0) + 1) / 8), 1)]; break;
    case 'path': parts = [box(0, 0, 0, 1, .9375, 1)]; break;
    case 'cactus': parts = [box(.0625, 0, .0625, .9375, 1, .9375)]; break;
    case 'rod': parts = [box(.4375, 0, .4375, .5625, 1, .5625)]; break;
    case 'candle': case 'candle_cake': {
      parts=shape==='candle_cake'?[box(.0625,0,.0625,.9375,.5,.9375)]:[];
      const count=shape==='candle_cake'?1:Math.max(1,Math.min(4,Number(s.candles || 0)+1));
      for(let i=0;i<count;i++){const x=count===1?.4375:.3125+(i%2)*.25,z=count===1?.4375:.3125+Math.floor(i/2)*.25;parts.push(box(x,shape==='candle_cake'?.5:0,z,x+.125,shape==='candle_cake'?.875:.5,z+.125));}
      break;
    }
    case 'flat': parts = [box(0, 0, .9375, 1, 1, 1)]; break;
    case 'fluid': {
      angle = 0;
      const above = neighbor(block.x, block.y + 1, block.z);
      const depth = Math.min(7, Number(s.liquid_depth) || 0);
      const height = above && above.id === block.id ? 1 : (8 - depth) / 9;
      parts = [box(0, 0, 0, 1, height, 1)]; break;
    }
    case 'anvil': parts = [box(.125, 0, .125, .875, .25, .875), box(.3125, .25, .25, .6875, .625, .75), box(0, .625, .1875, 1, 1, .8125)]; break;
    case 'hopper': parts = [box(0, .625, 0, 1, 1, 1), box(.25, .25, .25, .75, .625, .75), box(.375, 0, .375, .625, .25, .625)]; break;
    case 'cauldron': parts = [box(0, .1875, 0, .125, 1, 1), box(.875, .1875, 0, 1, 1, 1), box(.125, .1875, 0, .875, 1, .125), box(.125, .1875, .875, .875, 1, 1), box(0, .125, 0, 1, .25, 1)]; break;
    case 'table': parts = [box(0, 0, 0, 1, .75, 1)]; break;
    case 'campfire':
      parts=[box(.0625,0,.125,.9375,.1875,.375,'minecraft:oak_log'),box(.0625,0,.625,.9375,.1875,.875,'minecraft:oak_log'),box(.125,.1875,.0625,.375,.375,.9375,'minecraft:oak_log'),box(.625,.1875,.0625,.875,.375,.9375,'minecraft:oak_log')];
      if(!s.extinguished)parts.push({cross:true,height:.625,base:.1875,texture:block.id.includes('soul')?'minecraft:soul_fire':'minecraft:fire'});
      break;
    case 'pot': {
      const decorated=block.id.includes('decorated'),lo=decorated?.125:.3125,hi=1-lo,h=decorated?.875:.375,w=decorated?.125:.0625;
      parts=[box(lo,0,lo,hi,w,hi),box(lo,w,lo,lo+w,h,hi),box(hi-w,w,lo,hi,h,hi),box(lo+w,w,lo,hi-w,h,lo+w),box(lo+w,w,hi-w,hi-w,h,hi)];break;
    }
    case 'cake': parts = [box(.0625, 0, .0625, .9375, .5, .9375)]; break;
    default: parts = full();
  }
  const axis = s.pillar_axis || state(s, 'block_face');
  const pitch=modelPitch ?? (facing==='up'?Math.PI/2:facing==='down'?-Math.PI/2:0);
  if (s.ground_sign_direction !== undefined && /sign|head|skull|banner/.test(block.id)) angle=-(Number(s.ground_sign_direction)||0)*Math.PI/8;
  return { parts, angle, shape, axis, facing, pitch };
}
