import {WOODS,woodFor} from './textures/palette.js';

const box=(...values)=>({box:values});
const state=(s,name)=>s[`minecraft:${name}`]??s[name];
const material=(pattern,color,accent='#d7ceb5',layer='opaque')=>({faces:Array(6).fill({pattern,color,accent}),layer});
const dirs={north:[0,-1],south:[0,1],west:[-1,0],east:[1,0]};
const leftOf={north:'west',west:'south',south:'east',east:'north'};
const rightOf={north:'east',east:'south',south:'west',west:'north'};
const opposite={north:'south',south:'north',east:'west',west:'east'};
const topHalf=s=>state(s,'vertical_half')==='top'||!!s.upside_down_bit;

function chain(start,end){
  const width=.1875,[x,y,z]=start,[xx,yy,zz]=end,dx=xx-x,dy=yy-y;
  const appearance=material('chain','#8a9690','#d7d7c5','cutout');
  return [
    {quad:[[x-width/2,y,z],[x+width/2,y,z],[xx+width/2,yy,zz],[xx-width/2,yy,zz]],normal:[0,0,1],appearance},
    {quad:[[x,y,z-width/2],[x,y,z+width/2],[xx,yy,zz+width/2],[xx,yy,zz-width/2]],normal:[dy,-dx,0],appearance}
  ];
}

function inferStairCorner(block,neighbor,helpers){
  const s=block.states||{},facing=helpers.facing(s,true),[dx,dz]=dirs[facing],half=topHalf(s);
  const at=(x,z)=>neighbor(block.x+x,block.y,block.z+z);
  const matching=b=>b&&helpers.shape(b.id)==='stairs'&&topHalf(b.states||{})===half;
  const free=direction=>{const [x,z]=dirs[direction],side=at(x,z);return !matching(side)||helpers.facing(side.states,true)!==facing;};
  const front=at(dx,dz);
  if(matching(front)){
    const direction=helpers.facing(front.states,true);
    if(direction===leftOf[facing]&&free(opposite[direction]))return 'outer_left';
    if(direction===rightOf[facing]&&free(opposite[direction]))return 'outer_right';
  }
  const back=at(-dx,-dz);
  if(matching(back)){
    const direction=helpers.facing(back.states,true);
    if(direction===leftOf[facing]&&free(direction))return 'inner_left';
    if(direction===rightOf[facing]&&free(direction))return 'inner_right';
  }
  return 'none';
}

export function getDetailModel(block,neighbor,helpers){
  if(!block.id.startsWith('minecraft:'))return null;
  const s=block.states||{},shape=helpers.shape(block.id),name=block.id.slice(10);
  let facing=helpers.facing(s,shape==='stairs'),angle=helpers.angle(facing),pitch=0,parts;
  if(shape==='stairs'){
    const top=topHalf(s),lo=top?0:.5,hi=top?.5:1,corner=state(s,'corner')??inferStairCorner(block,neighbor,helpers);
    parts=[box(0,top?.5:0,0,1,top?1:.5,1)];
    if(corner.startsWith('outer'))parts.push(box(corner==='outer_left'?0:.5,lo,0,corner==='outer_left'?.5:1,hi,.5));
    else{parts.push(box(0,lo,0,1,hi,.5));if(corner.startsWith('inner'))parts.push(box(corner==='inner_left'?0:.5,lo,.5,corner==='inner_left'?.5:1,hi,1));}
  }else if(shape==='chest'){
    const [dx,dz]={north:[1,0],south:[-1,0],east:[0,1],west:[0,-1]}[facing]||[1,0],saved=block.visual?.chest;
    const joins=(side,ox,oz)=>{
      if(name.includes('ender'))return false;
      if(saved)return saved.paired&&saved.pairX===block.x+ox&&saved.pairZ===block.z+oz&&side?.id===block.id;
      return side?.id===block.id&&helpers.facing(side.states)===facing;
    };
    const left=joins(neighbor(block.x-dx,block.y,block.z-dz),-dx,-dz),right=joins(neighbor(block.x+dx,block.y,block.z+dz),dx,dz);
    const lo=left?0:.0625,hi=right?1:.9375,uvBounds=[lo,0,.0625,hi,.875,.9375];
    parts=[{...box(lo,0,.0625,hi,.625,.9375),uvBounds},{...box(lo,.625,.0625,hi,.875,.9375),uvBounds}];
    if(!left)parts.push({...box(right?.9375:.4375,.4375,0,right?1.0625:.5625,.6875,.0625),appearance:material('metal',name.includes('trapped')?'#aa7966':'#b8b99e')});
  }else if(shape==='sign'){
    const [plank]=WOODS[woodFor(name)];
    if(name.includes('banner')){
      const wood=material('planks',plank);
      if(name.includes('wall')){
        const bounds=[.0625,-.625,.875,.9375,.9375,.90625];parts=[{...box(...bounds),uvBounds:bounds},{...box(0,.9375,.875,1,1,1),appearance:wood}];
      }else{
        const bounds=[.0625,.25,.46875,.9375,1.8125,.5];parts=[{...box(...bounds),uvBounds:bounds},{...box(.46875,0,.46875,.53125,1.875,.53125),appearance:wood},{...box(0,1.8125,.4375,1,1.875,.5625),appearance:wood}];angle=-(Number(s.ground_sign_direction)||0)*Math.PI/8;
      }
    }else if(name.includes('hanging_sign')){
      const hanging=!!s.hanging,attached=!!s.attached_bit;
      angle=hanging?-(Number(s.ground_sign_direction)||0)*Math.PI/8:helpers.angle(facing);
      const uvBounds=[.0625,.125,.4375,.9375,.625,.5625];
      parts=[{...box(...uvBounds),uvBounds}];
      parts.push(...chain([.1875,.625,.5],[hanging&&attached?.4375:.1875,.96875,.5]));
      parts.push(...chain([.8125,.625,.5],[hanging&&attached?.5625:.8125,.96875,.5]));
      if(!hanging)parts.push(box(0,.875,.4375,1,1,.5625),box(.4375,.875,.5,.5625,1,1));
    }else if(name.includes('wall')){
      const bounds=[0,.28125,.875,1,.84375,1];parts=[{...box(...bounds),uvBounds:bounds}];
    }else{
      const bounds=[0,.5,.4375,1,1,.5625];parts=[box(.4375,0,.4375,.5625,.5625,.5625),{...box(...bounds),uvBounds:bounds}];
      angle=-(Number(s.ground_sign_direction)||0)*Math.PI/8;
    }
  }else if(shape==='lantern'){
    const y=s.hanging?.25:0,metal=material('metal',name.includes('oxidized')?'#779e88':name.includes('copper')?'#b0815a':'#756b58');
    const glow=material('lantern',name.includes('soul')?'#7bc5ca':'#edcd82','#625c4d','emissive');
    parts=[{...box(.34375,y+.0625,.34375,.65625,y+.4375,.65625),appearance:glow}, {...box(.28125,y,.28125,.71875,y+.0625,.71875),appearance:metal}, {...box(.28125,y+.4375,.28125,.71875,y+.5,.71875),appearance:metal}];
    for(const x of [.3125,.65625])for(const z of [.3125,.65625])parts.push({...box(x,y+.0625,z,x+.03125,y+.4375,z+.03125),appearance:metal});
    parts.push({...box(.40625,y+.5,.46875,.4375,y+.71875,.53125),appearance:metal},{...box(.5625,y+.5,.46875,.59375,y+.71875,.53125),appearance:metal},{...box(.40625,y+.6875,.46875,.59375,y+.75,.53125),appearance:metal});
    angle=0;
  }else if(shape==='door'){
    if(s.open_bit)angle+=s.door_hinge_bit?-Math.PI/2:Math.PI/2;
    parts=[box(0,0,0,1,1,.1875)];
    if(!s.upper_block_bit){const x=s.door_hinge_bit?.8125:.125;parts.push({...box(x,.4375,-.03125,x+.0625,.5,0),appearance:material('metal','#c4b47a')},{...box(x,.4375,.1875,x+.0625,.5,.21875),appearance:material('metal','#c4b47a')});}
  }else if(shape==='trapdoor'){
    const top=!!s.upside_down_bit||state(s,'vertical_half')==='top';
    parts=s.open_bit?[box(0,0,0,1,1,.1875)]:[box(0,top?.8125:0,0,1,top?1:.1875,1)];
  }else if(shape==='bed'){
    const head=!!s.head_piece_bit,z=head?.8125:.0625;
    parts=[box(0,.1875,0,1,.5625,1),{...box(.0625,0,z,.1875,.1875,z+.125),appearance:material('planks','#92714d')},{...box(.8125,0,z,.9375,.1875,z+.125),appearance:material('planks','#92714d')}];
    if(head)parts.push({...box(.0625,.5625,.6875,.9375,.625,.9375),appearance:material('woven','#e4dfcd')});
  }else if(shape==='head'){
    const wall=!['up','down'].includes(facing)&&s.facing_direction!==undefined;
    parts=wall?[box(.25,.25,.5,.75,.75,1)]:[box(.25,0,.25,.75,.5,.75)];
    if(!wall)angle=-(Number(s.ground_sign_direction)||0)*Math.PI/8;
  }else if(shape==='plant'){
    const crop=/wheat|carrots|potatoes|beetroot/.test(name),growth=Math.max(0,Math.min(7,Number(s.growth??7)));
    const height=crop?.1875+growth/7*.6875:/short_grass|deadbush/.test(name)?.75:/fern/.test(name)?.875:1;
    parts=[{cross:true,height}];angle=0;
  }else return null;
  return {parts,angle,pitch,facing,shape};
}
