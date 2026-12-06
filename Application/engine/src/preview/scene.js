import {addQualityDisplay} from './qualityScene.js';
import {addRedstoneDisplay} from './redstoneScene.js';
// An explicit demonstration fixture, never used to fill missing terrain in imported worlds.
export function createPreviewScene() {
  const cells=new Map();
  const put=(id,x,y,z,states={})=>{const block={id:'minecraft:'+id,x,y,z,states};cells.set(`${x},${y},${z}`,block);return block;};
  const fill=(id,x0,y0,z0,x1,y1,z1,states={})=>{for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(let z=z0;z<=z1;z++)put(id,x,y,z,states);};
  for(let x=-40;x<40;x++)for(let z=-36;z<36;z++){
    const pond=((x+17)/7)**2+((z-3)/5)**2;
    put('stone',x,-2,z);put(pond<1.1?'sand':'dirt',x,-1,z);
    put(pond<.85?'water':pond<1.12?'sand':'grass_block',x,0,z);
    if(pond<.85&&((x+z)%7===0))put('seagrass',x,0,z,{sea_grass_type:'default'});
    if(x>=-1&&x<=1&&z>-4&&z<29)put('grass_path',x,0,z);
    if(z>=15&&z<=17&&x>-26&&x<28)put('grass_path',x,0,z);
    if((x*17+z*13+4000)%43===0&&Math.abs(x)>9&&pond>1.3)put('short_grass',x,1,z);
  }
  // Timber cottage, stone footing, door halves, connected window panes and a pitched roof.
  fill('cobblestone',-6,0,-15,6,0,-3);fill('oak_planks',-6,1,-15,6,1,-3);
  for(let y=2;y<=5;y++)for(let x=-6;x<=6;x++)for(const z of [-15,-3]) {
    if(z===-3&&x===0&&y<4)continue;
    put((Math.abs(x)===6?'oak_log':Math.abs(x)>=2&&Math.abs(x)<=4&&y===3?'glass_pane':'oak_planks'),x,y,z);
  }
  for(let y=2;y<=5;y++)for(let z=-14;z<-3;z++)for(const x of [-6,6])put(y===3&&z>=-11&&z<=-8?'glass_pane':'oak_planks',x,y,z);
  put('wooden_door',0,2,-3,{'minecraft:cardinal_direction':'north',open_bit:1,upper_block_bit:0});
  put('wooden_door',0,3,-3,{'minecraft:cardinal_direction':'north',open_bit:1,upper_block_bit:1});
  for(let x=-7;x<=7;x++){
    const roof=6+Math.floor((7-Math.abs(x))/2);
    for(let z=-16;z<=-2;z++)put(x===0?'spruce_planks':'spruce_stairs',x,roof,z,{weirdo_direction:x<0?0:1,upside_down_bit:0});
    if(Math.abs(x)<=6)for(const z of [-15,-3])for(let y=6;y<roof;y++)put('oak_planks',x,y,z);
  }
  fill('stone_bricks',3,5,-12,4,10,-11);put('campfire',3,11,-12);
  fill('oak_slab',-5,1,-2,5,1,0);for(const x of [-5,5])for(let z=-2;z<=0;z++)put('oak_fence',x,2,z);
  for(let x=-1;x<=1;x++)put('oak_stairs',x,0,1,{weirdo_direction:3});
  put('chest',-3,2,-5,{facing_direction:3});put('chest',-2,2,-5,{facing_direction:3});put('crafting_table',3,2,-5);put('lit_furnace',4,2,-5,{facing_direction:3});
  put('bookshelf',-5,2,-12);put('bookshelf',-5,3,-12);put('flower_pot',-5,4,-12);
  put('bed',3,2,-13,{direction:0,head_piece_bit:1});put('bed',3,2,-12,{direction:0,head_piece_bit:0});
  put('lantern',-4,4,-2);put('lantern',4,4,-2);
  // Pond-side path, low bridge and fenced vegetable plot.
  for(let z=-3;z<=8;z++)for(let x=-18;x<=-16;x++)put('oak_slab',x,1,z);
  for(let z=-3;z<=8;z+=2){put('oak_fence',-19,1,z);put('oak_fence',-15,1,z);}
  for(let x=11;x<=20;x++)for(let z=3;z<=11;z++){
    if(z===7){put('water',x,0,z);continue;}
    put('farmland',x,0,z);put(z<7?'wheat':(x%2?'carrots':'beetroot'),x,1,z,{growth:4+(x+z)%4});
  }
  for(let x=10;x<=21;x++)for(const z of [2,12])put('oak_fence',x,1,z);
  for(let z=3;z<12;z++)for(const x of [10,21])put('oak_fence',x,1,z);
  put('fence_gate',15,1,12,{direction:0,open_bit:1});put('composter',22,1,10);put('hay_block',22,1,8);put('hay_block',23,1,8);
  function tree(x,z,species,height=5) {
    for(let y=1;y<=height;y++)put(species+'_log',x,y,z,{pillar_axis:'y'});
    for(let y=height-2;y<=height+1;y++){const radius=y===height+1?1:2;for(let dx=-radius;dx<=radius;dx++)for(let dz=-radius;dz<=radius;dz++){
      if(Math.abs(dx)===radius&&Math.abs(dz)===radius)continue;
      if(dx===0&&dz===0&&y<=height)continue;
      put(species+'_leaves',x+dx,y,z+dz);
    }}
  }
  for(const[x,z,species,h]of [[-26,-13,'oak',6],[19,-15,'birch',6],[-28,21,'oak',5],[27,18,'birch',6],[24,-25,'cherry',5],[-16,-26,'oak',6],[31,-3,'cherry',5],[-33,-25,'birch',6],[8,26,'oak',5],[-8,26,'birch',5]])tree(x,z,species,h);
  const flowers=['poppy','dandelion','cornflower','oxeye_daisy','allium','pink_tulip'];
  for(let i=0;i<45;i++){const x=8+i%9,z=-22+Math.floor(i/9)*2;put(flowers[i%flowers.length],x,1,z);}
  put('campfire',-10,1,10);put('oak_log',-12,1,10,{pillar_axis:'z'});put('oak_log',-8,1,10,{pillar_axis:'z'});
  put('beehive',19,2,-15);put('bee_nest',-26,4,-13);
  // Small material court for comparing manufactured surfaces in the same lighting.
  const materials=['stone_bricks','cobblestone','deepslate_tiles','brick_block','cut_copper','oxidized_copper','quartz_block','prismarine_bricks','iron_block','gold_block','diamond_ore','emerald_ore'];
  materials.forEach((id,i)=>{const x=-10+i*2;put(id,x,1,22);put(id,x,2,22);put('smooth_stone_slab',x,0,22);});
  addRedstoneDisplay(put,fill);addQualityDisplay(put,fill);
  const chunks={};for(const block of cells.values()){
    const key=`${Math.floor(block.x/16)},${Math.floor(block.z/16)}`;(chunks[key]||=[]).push(block);
  }
  return {id:'original32-preview-scene',name:'Original 32 preview scene',chunks,playerX:21,playerY:13,playerZ:29,cells};
}

export const VIEWPOINTS={
  overview:{position:[21,13,29],target:[0,3,-4]},
  walk:{position:[0,1,13],target:[0,3,-5]},
  cabin:{position:[1,2,-5],target:[-3,2.7,-11]},
  pond:{position:[-9,4,16],target:[-17,.8,2]},
  quality:{position:[-40,10,39],target:[-28,1.6,26]},
  redstone:{position:[36,9,39],target:[27,1.4,25]},
  materials:{position:[1,3,28],target:[1,2,22]}
};
