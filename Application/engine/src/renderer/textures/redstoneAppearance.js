import {mix} from './palette.js';

const tile=(pattern,color,accent='#d2c9b7',detail='')=>({pattern,color,accent,detail});
const all=spec=>Array(6).fill(spec);
const sides=(side,top,bottom=side,front=side,back=side)=>[side,side,top,bottom,back,front];
const appearance=(faces,layer='opaque')=>({family:'circuit',faces,layer,coverage:'authored'});
export const dustColor=signal=>mix('#541519','#ef4433',Math.max(0,Math.min(15,Number(signal)||0))/15);

// Independently authored component materials, shared by block faces and their small parts.
export function circuitPart(kind,{on=false,sticky=false}={}) {
  if(kind==='pin')return appearance(all(tile('circuit_pin','#927047',on?'#ef4939':'#582329')),on?'emissive':'opaque');
  if(kind==='handle')return appearance(all(tile('stripped','#a48358','#d6b780')));
  if(kind==='piston_head')return appearance(sides(tile('piston_edge','#a78e65'),tile('piston_edge','#a78e65'),tile('piston_edge','#a78e65'),tile('piston_face',sticky?'#8aa967':'#bda274',sticky?'#537847':'#6a604c')));
  if(kind==='piston_body')return appearance(sides(tile('piston_side','#8a9187','#b49a6d'),tile('piston_side','#8a9187','#b49a6d'),tile('piston_side','#8a9187','#b49a6d'),tile('piston_inner','#646e65','#a39977')));
  if(kind==='rod')return appearance(all(tile('stripped','#b69b6d','#d4bd86')));
  return appearance(all(tile('cobble','#858c87','#b6b9ac')));
}

export function redstoneAppearance(name,states) {
  if(name==='redstone_wire')return appearance(all(tile('redstone_dust',dustColor(states.redstone_signal))), 'cutout');
  if(/^(unpowered|powered)_(repeater|comparator)$/.test(name)) {
    const comparator=name.endsWith('comparator'),on=name.startsWith('powered_');
    return appearance(sides(tile('smooth','#a7a298'),tile(comparator?'comparator_board':'repeater_board','#c2bbaa',on?'#dc4b3e':'#713337'),tile('stone','#92978e')));
  }
  if(name==='lever')return circuitPart('base');
  if(name==='redstone_torch'||name==='unlit_redstone_torch')return circuitPart('pin',{on:name==='redstone_torch'});
  if(/^(sticky_)?piston$/.test(name))return appearance(sides(tile('piston_side','#8a9187','#b49a6d'),tile('piston_side','#8a9187','#b49a6d'),tile('piston_side','#8a9187','#b49a6d'),tile('piston_face',name.startsWith('sticky')?'#8aa967':'#bda274'),tile('cobble','#858c87')));
  if(name.includes('piston_arm_collision'))return circuitPart('piston_head',{sticky:name.startsWith('sticky')});
  if(name==='observer')return appearance(sides(tile('machine_top','#8d9690'),tile('observer_arrow','#969e96','#6c5140'),tile('stone','#7c857e'),tile('observer','#969e96','#343c38'),tile('observer_output','#8a938d',states.powered_bit?'#ed4437':'#662c2a')));
  if(name==='redstone_lamp'||name==='lit_redstone_lamp'){
    const on=name.startsWith('lit_');return appearance(all(tile('lamp',on?'#efd47f':'#675039',on?'#a9864c':'#44392c')),on?'emissive':'opaque');
  }
  if(/(?:^|_)copper_bulb$/.test(name)){
    const frame=name.includes('oxidized')?'#6e9d84':name.includes('weathered')?'#81957a':name.includes('exposed')?'#b18b63':'#b77851';
    return appearance(all(tile('copper_bulb',frame,states.lit?'#f2d994':'#514d3e')),states.lit?'emissive':'opaque');
  }
  if(['golden_rail','powered_rail','detector_rail','activator_rail'].includes(name)){
    const pattern=name.includes('detector')?'detector_rail':name.includes('activator')?'activator_rail':'powered_rail';
    return appearance(all({...tile(pattern,'#c9b06d',states.rail_data_bit?'#e94b39':'#613a33',String(states.rail_direction||0)),active:!!states.rail_data_bit}),'cutout');
  }
  if(name==='daylight_detector'||name==='daylight_detector_inverted')return appearance(sides(tile('planks','#a98b5d'),tile('solar',name.endsWith('inverted')?'#858ba2':'#b9a174','#d9d0ae')));
  return null;
}
