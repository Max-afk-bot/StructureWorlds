// Explicit saved-state examples. Nothing here calculates power or runs a circuit.
export function addRedstoneDisplay(put,fill){
  fill('air',19,1,17,36,4,34);
  fill('smooth_stone',19,0,17,36,0,34);
  for(let signal=0;signal<16;signal++)put('redstone_wire',20+signal,1,18,{redstone_signal:signal,redstone_east:'side',redstone_west:'side',redstone_north:'none',redstone_south:'none'});
  for(let delay=0;delay<4;delay++)put(delay%2?'powered_repeater':'unpowered_repeater',20+delay*3,1,21,{'minecraft:cardinal_direction':'north',repeater_delay:delay});
  put('unpowered_comparator',32,1,21,{'minecraft:cardinal_direction':'north',output_subtract_bit:0,output_lit_bit:0});
  put('powered_comparator',35,1,21,{'minecraft:cardinal_direction':'north',output_subtract_bit:1,output_lit_bit:1});
  for(let i=0;i<2;i++){
    put('lever',20+i*3,1,24,{lever_direction:'up_north_south',open_bit:i});
    put('quartz_block',26+i*3,1,25);put('lever',26+i*3,1,24,{lever_direction:'north',open_bit:i});
    put('quartz_block',32+i*3,1,23);put(i?'redstone_torch':'unlit_redstone_torch',32+i*3,1,24,{torch_facing_direction:'north'});
    put('stone_button',20+i*2,1,28,{facing_direction:1,button_pressed_bit:i});
    put('stone_pressure_plate',24+i*2,1,28,{redstone_signal:i*15});
  }
  put('piston',29,1,28,{facing_direction:2}).visual={piston:{progress:0,state:0}};
  put('sticky_piston',32,1,28,{facing_direction:2}).visual={piston:{progress:1,state:2}};
  put('sticky_piston_arm_collision',32,1,29,{facing_direction:2});
  put('observer',35,1,28,{'minecraft:facing_direction':'south',powered_bit:1});
  put('redstone_wire',20,1,31,{redstone_signal:10});put('stone',21,1,31);put('redstone_wire',21,2,31,{redstone_signal:10});
  put('copper_bulb',24,1,32,{lit:0,powered_bit:0});put('copper_bulb',26,1,32,{lit:1,powered_bit:1});
  put('redstone_lamp',29,1,32);put('lit_redstone_lamp',31,1,32);
  put('golden_rail',34,1,32,{rail_direction:1,rail_data_bit:0});put('golden_rail',35,1,32,{rail_direction:1,rail_data_bit:1});
}
