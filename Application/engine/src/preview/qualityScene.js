// Curated original-art examples, independent of imported terrain and inventories.
export function addQualityDisplay(put,fill){
  fill('air',-36,1,19,-20,5,34);fill('smooth_stone',-36,0,19,-20,0,34);
  put('chest',-34,1,21,{facing_direction:3}).visual={chest:{paired:true,pairX:-33,pairZ:21}};
  put('chest',-33,1,21,{facing_direction:3}).visual={chest:{paired:true,pairX:-34,pairZ:21}};
  put('chest',-30,1,21,{facing_direction:3}).visual={chest:{paired:false}};put('barrel',-27,1,21,{facing_direction:1});
  put('bed',-23,1,21,{direction:0,head_piece_bit:1}).visual={bed:{color:'cyan'}};
  put('bed',-23,1,22,{direction:0,head_piece_bit:0}).visual={bed:{color:'cyan'}};
  for(let i=0;i<4;i++){
    const x=-34+i*4;put('oak_log',x,4,25,{pillar_axis:'x'});
    put(i===1?'cherry_hanging_sign':'oak_hanging_sign',x,3,25,{hanging:1,attached_bit:i%2,ground_sign_direction:i*2,facing_direction:0});
  }
  put('bookshelf',-34,1,27);put('flower_pot',-34,2,27);
  put('lantern',-31,1,27);put('oak_log',-28,3,27);put('soul_lantern',-28,2,27,{hanging:1});
  for(let i=0;i<4;i++)put('wheat',-26+i,1,27,{growth:[0,2,4,7][i]});
  put('oak_slab',-34,1,30,{'minecraft:vertical_half':'bottom'});put('birch_slab',-32,1,30,{'minecraft:vertical_half':'top'});
  put('stone_brick_stairs',-29,1,30,{'minecraft:cardinal_direction':'north','minecraft:corner':'outer_left'});
  put('stone_brick_stairs',-27,1,30,{'minecraft:cardinal_direction':'north','minecraft:corner':'inner_right'});
  put('wooden_door',-23,1,30,{'minecraft:cardinal_direction':'north',door_hinge_bit:0,open_bit:1,upper_block_bit:0});
  put('wooden_door',-23,2,30,{'minecraft:cardinal_direction':'north',door_hinge_bit:0,open_bit:1,upper_block_bit:1});
  for(const [i,color]of ['white','orange','yellow','lime','green','cyan','light_blue','blue','purple','magenta','pink','red','brown','black'].entries())put(color+'_carpet',-35+i,1,33);
  for(const [i,id]of ['poppy','dandelion','pink_tulip','fern'].entries())put(id,-35+i*3,1,24);
}
