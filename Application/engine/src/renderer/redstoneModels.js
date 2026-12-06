import {circuitPart} from './textures/redstoneAppearance.js';

const box=(...values)=>({box:values});
const directions={north:[0,0,-1],south:[0,0,1],west:[-1,0,0],east:[1,0,0],up:[0,1,0],down:[0,-1,0]};
const opposite={north:'south',south:'north',east:'west',west:'east'};
const setting=(states,key)=>states[`minecraft:${key}`]??states[key];
export const pistonFacing=states=>['down','up','south','north','east','west'][states.facing_direction]||'north';

export function redstoneShape(name){
  if(name==='redstone_wire')return 'dust';
  if(name==='lever')return 'lever';
  if(/^(unpowered|powered)_repeater$/.test(name))return 'repeater';
  if(/^(unpowered|powered)_comparator$/.test(name))return 'comparator';
  if(/^(sticky_)?piston$/.test(name))return 'piston';
  if(name.includes('piston_arm_collision'))return 'piston_head';
  if(name==='observer')return 'observer';
  return null;
}

function topQuad(x0,z0,x1,z1,y=1/64){
  const quad=[[x0,y,z1],[x1,y,z1],[x1,y,z0],[x0,y,z0]];
  return {quad,normal:[0,1,0],uv:quad.map(([x,,z])=>[x,1-z])};
}

export function dustConnections(block,neighbor,{solid,shape,facing}){
  const s=block.states||{},connections={};
  const at=(dx,dy,dz)=>neighbor(block.x+dx,block.y+dy,block.z+dz);
  const support=b=>b&&(solid(b)||/glass$|glowstone$|piston$/.test(b.id)||(shape(b.id)==='slab'&&(setting(b.states||{},'vertical_half')==='top'||b.states?.top_slot_bit)));
  const connects=(b,dir)=>{
    if(!b)return false;
    if(b.id==='minecraft:redstone_wire')return true;
    if(/(?:unpowered|powered)_repeater$/.test(b.id))return [dir,opposite[dir]].includes(facing(b.states));
    if(b.id==='minecraft:observer')return facing(b.states)===dir;
    return /^(minecraft:)(redstone_torch|unlit_redstone_torch|redstone_block|lever|.*button|.*pressure_plate|.*comparator|.*piston|daylight_detector.*|target|tripwire_hook|trapped_chest)$/.test(b.id);
  };
  for(const [dir,[dx,,dz]]of Object.entries(directions).slice(0,4)){
    const saved=setting(s,`redstone_${dir}`);
    if(['none','side','up'].includes(saved)){connections[dir]=saved;continue;}
    const beside=at(dx,0,dz);
    if(connects(beside,dir))connections[dir]='side';
    else if(support(beside)&&!support(at(0,1,0))&&at(dx,1,dz)?.id==='minecraft:redstone_wire')connections[dir]='up';
    else if(!solid(beside)&&at(dx,-1,dz)?.id==='minecraft:redstone_wire')connections[dir]='side';
    else connections[dir]='none';
  }
  return connections;
}

function dustModel(block,neighbor,helpers){
  const connections=dustConnections(block,neighbor,helpers),draw={...connections};
  const connected=Object.keys(draw).filter(dir=>draw[dir]!=='none');
  if(connected.length===1)draw[opposite[connected[0]]]='side';
  const parts=[topQuad(.375,.375,.625,.625)];
  for(const [dir,type]of Object.entries(draw)){
    if(type==='none')continue;
    parts.push(dir==='north'?topQuad(.40625,0,.59375,.5):dir==='south'?topQuad(.40625,.5,.59375,1):dir==='west'?topQuad(0,.40625,.5,.59375):topQuad(.5,.40625,1,.59375));
    if(type==='up'){
      const [dx,,dz]=directions[dir],epsilon=1/512;
      const quad=dx?[[dx>0?1-epsilon:epsilon,0,.40625],[dx>0?1-epsilon:epsilon,0,.59375],[dx>0?1-epsilon:epsilon,1,.59375],[dx>0?1-epsilon:epsilon,1,.40625]]:[[.40625,0,dz>0?1-epsilon:epsilon],[.59375,0,dz>0?1-epsilon:epsilon],[.59375,1,dz>0?1-epsilon:epsilon],[.40625,1,dz>0?1-epsilon:epsilon]];
      parts.push({quad,normal:[-dx,0,-dz],uv:[[0,0],[.1875,0],[.1875,1],[0,1]]});
    }
  }
  return {parts,angle:0,pitch:0,shape:'dust',connections};
}

function pin(x,z,height,on){
  return {...box(x-1/16,.125,z-1/16,x+1/16,height,z+1/16),appearance:circuitPart('pin',{on})};
}

export function getRedstoneModel(block,neighbor,helpers){
  if(!block.id.startsWith('minecraft:'))return null;
  const s=block.states||{},name=block.id.slice(10),shape=helpers.shape(block.id);
  let facing=helpers.facing(s),angle=helpers.angle(facing),pitch=0,parts;
  if(shape==='dust')return dustModel(block,neighbor,helpers);
  if(shape==='lever'){
    const mount=s.lever_direction||'up_north_south';
    if(mount.startsWith('down_'))pitch=Math.PI;
    else if(!mount.startsWith('up_')){facing=mount;angle=helpers.angle(mount);pitch=-Math.PI/2;}
    if(mount.endsWith('east_west'))angle=-Math.PI/2;
    parts=[box(.25,0,.3125,.75,.1875,.6875),{...box(.4375,.1875,.4375,.5625,.6875,.5625),appearance:circuitPart('handle'),rotation:{axis:'x',angle:s.open_bit?-Math.PI/4:Math.PI/4,pivot:[.5,.1875,.5]}}];
  }else if(shape==='repeater'||shape==='comparator'){
    const on=name.startsWith('powered_')||!!s.output_lit_bit;
    parts=[box(0,0,0,1,.125,1)];
    if(shape==='comparator')parts.push(pin(.3125,.6875,.5,on),pin(.6875,.6875,.5,on),pin(.5,.25,s.output_subtract_bit?.5:.375,!!s.output_subtract_bit));
    else{
      const delay=Math.max(0,Math.min(3,Number(s.repeater_delay)||0)),[dx,,dz]=directions[facing];
      const locked=[[-dz,dx],[dz,-dx]].some(([sx,sz])=>{
        const other=neighbor(block.x+sx,block.y,block.z+sz);if(!other||!/^minecraft:powered_(repeater|comparator)$/.test(other.id))return false;
        const [ox,,oz]=directions[helpers.facing(other.states)];return ox===-sx&&oz===-sz;
      });
      parts.push(pin(.5,.1875,.5,on));
      parts.push(locked?{...box(.125,.1875,.4375+delay*.125,.875,.375,.5625+delay*.125),appearance:circuitPart('base')}:pin(.5,.5+delay*.125,.5,on));
    }
  }else if(shape==='piston'||shape==='piston_head'){
    facing=pistonFacing(s);angle=helpers.angle(facing);pitch=facing==='up'?Math.PI/2:facing==='down'?-Math.PI/2:0;
    const sticky=name.startsWith('sticky'),headPart=coordinates=>({...box(...coordinates),appearance:circuitPart('piston_head',{sticky})}),rod=coordinates=>({...box(...coordinates),appearance:circuitPart('rod')});
    if(shape==='piston_head'){
      const [dx,dy,dz]=directions[facing],base=neighbor(block.x-dx,block.y-dy,block.z-dz);
      const progress=base?.visual?.piston?.progress;
      const moving=base?.id===`minecraft:${sticky?'sticky_':''}piston`&&pistonFacing(base.states||{})===facing&&Number.isFinite(progress)&&progress<1;
      parts=moving?[]:[headPart([0,0,0,1,1,.25]),rod([.375,.375,.25,.625,.625,1])];
    }
    else{
      const [dx,dy,dz]=directions[facing],other=neighbor(block.x+dx,block.y+dy,block.z+dz);
      const hasHead=other?.id===`minecraft:${sticky?'sticky_':''}piston_arm_collision`&&pistonFacing(other.states||{})===facing;
      const saved=block.visual?.piston?.progress,progress=Number.isFinite(saved)?Math.max(0,Math.min(1,saved)):hasHead?1:0;
      parts=[{...box(0,0,.25,1,1,1),appearance:circuitPart('piston_body')}];
      if(!hasHead||progress<1)parts.push(headPart([0,0,-progress,1,1,.25-progress]));
      if(progress>0)parts.push(rod([.375,.375,hasHead&&progress===1?0:.25-progress,.625,.625,.25]));
    }
  }else if(shape==='torch'){
    const support=s.torch_facing_direction,wall=['north','south','east','west'].includes(support),on=!name.startsWith('unlit_');
    angle=wall?helpers.angle(support):0;
    const rotation=wall?{axis:'x',angle:Math.PI/8,pivot:[.5,0,.5],offset:[0,.2,-.4]}:undefined;
    parts=[{...box(.4375,0,.4375,.5625,.5,.5625),appearance:circuitPart('handle'),rotation}, {...box(.40625,.4375,.40625,.59375,.625,.59375),appearance:name.includes('redstone')?circuitPart('pin',{on}):undefined,rotation}];
  }else if(shape==='button'){
    const depth=s.button_pressed_bit?1/16:1/8;
    if(facing==='up'||facing==='down')parts=[box(.3125,facing==='up'?0:1-depth,.375,.6875,facing==='up'?depth:1,.625)];
    else parts=[box(.3125,.375,1-depth,.6875,.625,1)];
  }else if(shape==='plate'){
    parts=[box(.0625,0,.0625,.9375,Number(s.redstone_signal)>0?1/32:1/16,.9375)];angle=0;
  }else if(shape==='observer'){
    parts=[box(0,0,0,1,1,1)];pitch=facing==='up'?Math.PI/2:facing==='down'?-Math.PI/2:0;
  }else return null;
  return {parts,angle,pitch,facing,shape};
}
