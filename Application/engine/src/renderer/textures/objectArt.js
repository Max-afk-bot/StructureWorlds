import {woodPlanks,stoneSurface} from './materialArt.js';
import {lettering} from './glyphs.js';

const studs=(t,color)=>{for(const[x,y]of [[3,3],[27,3],[3,27],[27,27]]){t.rect(x,y,2,2,color);t.pixel(x,y,'#e4dcc5');}};
function frame(t,p){t.border(0,0,32,32,p[0]);t.line(1,1,30,1,p[4]);t.line(1,2,1,29,p[3]);t.line(2,30,30,30,p[1]);}
function door(t,p,a,pattern,wood){
  woodPlanks(t,p);frame(t,p);t.border(2,2,28,28,p[1]);t.border(3,3,26,26,p[3]);
  const solid=/spruce|dark_oak|crimson|warped|iron/.test(wood);
  if(pattern==='door_upper'&&!solid){
    if(/birch|jungle/.test(wood)){t.rect(8,5,16,20,p[0]);t.rect(9,6,14,18,'#a6c7c0',40);t.line(9,6,22,6,p[3]);}
    else for(const[x,y]of [[6,5],[18,5],[6,17],[18,17]]){t.rect(x,y,8,10,p[0]);t.rect(x+1,y+1,6,8,'#a6c7c0',40);t.line(x+1,y+1,x+6,y+1,p[4]);}
  }else if(pattern==='trapdoor'){
    for(const[x,y]of [[6,6],[19,6],[6,19],[19,19]]){t.rect(x,y,7,7,p[0]);t.rect(x+1,y+1,5,5,'#a6c7c0',0);}
    t.rect(0,15,32,2,p[1]);
  }else{
    t.border(6,6,20,20,p[0]);t.border(7,7,18,18,p[3]);t.border(10,9,12,14,p[1]);if(pattern==='door_lower'){t.rect(25,10,3,4,a[1]);t.rect(25,10,2,3,a[4]);}
    if(/spruce|iron/.test(wood)){t.rect(3,8,26,2,a[1]);t.rect(3,23,26,2,a[1]);studs(t,a[0]);}
  }
}
function rail(spec,t,p,a){
  const direction=Number(spec.detail)||0;t.rect(0,0,32,32,p[0],0);
  if(direction>=6){
    const cx=direction===6||direction===9?32:0,cy=direction===6||direction===7?32:0;
    for(let y=0;y<32;y++)for(let x=0;x<32;x++){const r=Math.hypot(x-cx,y-cy);if((r>=6&&r<9)||(r>=23&&r<26))t.pixel(x,y,r%1<.5?p[4]:p[1]);else if(r>=5&&r<=28&&Math.floor(Math.atan2(y-cy,x-cx)*11)%3===0)t.pixel(x,y,a[1]);}
  }else{
    for(let y=2;y<32;y+=8){t.rect(2,y,28,4,'#806743');t.line(3,y,28,y,'#b99a63');}
    for(const x of [6,23]){t.rect(x,0,3,32,p[1]);t.rect(x+1,0,1,32,p[4]);}
    if(spec.pattern!=='rail'){t.rect(12,0,2,32,a[1]);t.rect(18,0,2,32,a[2]);}
    if(spec.pattern==='detector_rail'){t.rect(10,8,12,16,p[0]);t.rect(11,9,10,14,spec.active?a[3]:p[3]);t.border(12,10,8,12,p[1]);}
    if(spec.pattern==='activator_rail'){t.rect(13,10,6,12,a[1]);t.rect(14,11,4,6,a[3]);}
    if([1,2,3].includes(direction))t.transpose();
  }
}
export function drawObject(spec,t,p,a){
  const {pattern,detail='',accent}=spec;
  switch(pattern){
    case 'chest_side':case 'chest_front':case 'chest_top':
      woodPlanks(t,p);frame(t,p);t.border(2,2,28,28,a[0]);t.border(3,3,26,26,p[3]);
      if(pattern==='chest_top'){t.border(6,6,20,20,p[1]);t.line(7,7,24,7,p[3]);}
      else{t.rect(0,10,32,2,a[0]);t.line(3,12,28,12,p[4]);for(const[x,y]of [[5,6],[26,6],[5,26],[26,26]])t.rect(x,y,1,2,p[0]);
        if(pattern==='chest_front'){t.rect(14,9,5,10,a[0]);t.rect(14,9,4,8,a[2]);t.line(14,9,17,9,a[4]);t.rect(16,13,1,3,a[0]);}}
      break;
    case 'barrel':case 'barrel_top':
      if(pattern==='barrel'){for(let x=0;x<32;x+=8){t.rect(x,0,1,32,p[0]);t.line(x+1,0,x+1,31,p[3]);}for(const y of [6,23]){t.rect(0,y,32,3,a[0]);t.line(0,y,31,y,a[2]);}}
      else{woodPlanks(t,p);frame(t,a);t.border(2,2,28,28,p[1]);t.rect(14,10,4,11,p[0]);t.line(15,11,15,19,p[4]);}break;
    case 'bookshelf':
      woodPlanks(t,p);for(const y of [0,16]){t.rect(2,y+2,28,12,p[0]);const colors=['#ba7563','#7d9e94','#c5ae73','#86916c','#9881a0','#5e7e98'];let x=4;for(let book=0;book<7;book++){const height=8+book%3;t.rect(x,y+14-height,2+book%2,height,colors[(book+y)%colors.length]);t.line(x,y+15-height,x,y+12,'#d0b993');t.pixel(x+1,y+11,'#e2cc9e');x+=3+book%2;}}break;
    case 'door_upper':case 'door_lower':case 'trapdoor':door(t,p,a,pattern,detail);break;
    case 'furnace':case 'dispenser':case 'observer':case 'machine_top':
      stoneSurface(t,p);frame(t,p);
      if(pattern==='furnace'){t.rect(6,5,20,6,p[0]);t.line(7,6,24,6,p[3]);t.rect(4,18,24,10,p[0]);t.rect(6,20,20,4,a[2]);t.line(8,24,24,24,a[1]);t.rect(9,26,14,1,p[1]);}
      if(pattern==='dispenser'){t.border(6,6,20,20,p[4]);t.border(7,7,18,18,p[0]);t.rect(10,12,12,10,p[0]);t.rect(12,13,8,2,p[1]);}
      if(pattern==='observer'){t.rect(4,8,24,14,p[1]);t.rect(8,10,4,4,p[0]);t.rect(21,10,4,4,p[0]);t.line(12,19,20,19,p[0]);t.pixel(9,10,p[3]);}
      if(pattern==='machine_top'){t.border(4,4,24,24,p[0]);for(let x=8;x<25;x+=4){t.rect(x,8,1,16,p[1]);t.rect(x+1,8,1,16,p[3]);}}break;
    case 'workbench_top':case 'workbench_side':
      woodPlanks(t,p);if(pattern==='workbench_top'){t.border(2,2,28,28,a[0]);t.border(3,3,26,26,p[3]);for(const k of [11,21]){t.line(k,4,k,27,a[1]);t.line(4,k,27,k,a[1]);}
        if(detail.includes('stonecutter')){t.rect(6,12,20,6,'#bcc5bb');for(let x=6;x<26;x+=3)t.rect(x,10,2,2,'#e4e6cf');}}
      else{t.border(4,6,24,22,p[0]);t.path([[9,8],[10,17],[19,25]],a[0]);t.rect(16,7,9,3,a[3]);t.line(11,9,11,24,p[4]);}break;
    case 'face':
      stoneSurface(t,p,true);t.rect(6,10,6,6,a[0]);t.rect(21,10,6,6,a[0]);t.rect(10,21,12,3,a[0]);
      if(detail.includes('creeper')){t.rect(12,15,8,8,a[0]);t.rect(8,21,5,8,a[0]);t.rect(19,21,5,8,a[0]);}
      if(/skull|skeleton/.test(detail)){for(let x=9;x<25;x+=4)t.rect(x,24,2,3,p[1]);t.rect(14,16,4,4,a[0]);}
      if(detail.includes('player')){t.rect(0,0,32,8,'#5d4938');t.rect(2,8,4,7,'#6f5540');}break;
    case 'rail':case 'powered_rail':case 'detector_rail':case 'activator_rail':rail(spec,t,p,a);break;
    case 'grate':case 'chain':case 'spawner':case 'ladder':
      t.rect(0,0,32,32,p[0],0);
      if(pattern==='chain'){for(let y=-4;y<32;y+=12){t.border(13,y,6,10,p[1]);t.border(14,y+1,4,8,p[3]);t.line(13,y+2,13,y+7,p[4]);}}
      else if(pattern==='ladder'){for(const x of [5,25]){t.rect(x,0,3,32,p[1]);t.rect(x+1,0,1,32,p[3]);}for(let y=3;y<32;y+=8){t.rect(5,y,23,3,p[1]);t.line(6,y,26,y,p[3]);}}
      else{for(let k=0;k<32;k+=8){t.rect(k,0,2,32,p[1]);t.line(k+1,0,k+1,31,p[3]);t.rect(0,k,32,1,p[3]);}if(pattern==='spawner'){t.ellipse(16,17,5,7,a[1]);t.rect(13,11,5,4,a[2]);t.pixel(14,12,a[4]);}}break;
    case 'lantern':case 'lamp':case 'sea_lantern':case 'glow':
      frame(t,p);t.border(2,2,28,28,p[1]);t.rect(4,4,24,24,p[3]);t.rect(8,8,16,16,p[4]);
      if(pattern==='lantern'||pattern==='lamp'){for(const k of [5,26]){t.rect(k,0,1,32,a[0]);t.rect(0,k,32,1,a[0]);}t.border(7,7,18,18,a[1]);}
      if(pattern==='glow')for(const[x,y]of [[3,5],[15,2],[24,9],[6,23],[21,25]]){t.ellipse(x,y,4,3,p[1]);t.pixel(x-1,y-1,p[4]);}break;
    case 'bed':case 'bed_head':case 'bed_foot':case 'bed_side':case 'banner':
      t.grain([p[1],p[3]],3,19);t.border(1,1,30,30,p[1]);t.line(3,3,28,3,p[3]);
      if(pattern==='bed'||pattern==='bed_head'){t.rect(2,2,28,10,'#e6dfc9');t.rect(3,3,26,1,'#faf0d7');t.line(4,11,27,11,'#c2baa5');t.line(3,15,28,15,p[4]);}
      if(pattern==='bed_foot')t.line(3,27,28,27,p[4]);break;
    case 'shulker':
      stoneSurface(t,p,true);t.rect(0,12,32,2,p[0]);t.line(0,14,31,14,p[3]);t.border(4,4,24,24,p[1]);t.line(6,6,25,6,p[3]);break;
    case 'pot':case 'pot_top':
      frame(t,p);t.line(2,4,29,4,p[3]);t.line(5,27,26,27,p[1]);
      if(pattern==='pot_top'){t.rect(6,6,20,20,p[0]);t.border(4,4,24,24,p[3]);t.border(5,5,22,22,a[1]);}
      else{t.border(8,10,16,13,p[1]);t.path([[11,20],[16,13],[21,20]],a[1]);t.rect(15,19,2,4,a[3]);}break;
    case 'technical':case 'lab':case 'enchant':case 'portal_frame':
      frame(t,p);t.border(4,4,24,24,p[3]);t.rect(8,8,16,16,p[0]);t.border(10,10,12,12,a[3]);t.rect(14,14,4,4,a[1]);studs(t,a[2]);
      if(detail==='structure_block'){t.path([[10,13],[16,9],[22,13]],a[2]);t.line(16,15,16,25,a[2]);}
      if(pattern==='enchant'){t.border(6,6,20,20,a[1]);t.rect(9,12,6,10,'#d9c8a0');t.rect(16,12,6,10,'#e8d9b8');}break;
    case 'redstone_dust':
      t.grain([p[1],p[3]],2,13);for(const[x,y]of [[2,3],[11,9],[25,5],[19,25],[5,28]]){t.pixel(x,y,p[0]);t.pixel(x+1,y,p[3]);}break;
    case 'circuit_pin':
      woodPlanks(t,p);t.rect(0,0,32,10,a[2]);t.rect(0,0,32,2,a[4]);t.line(2,3,27,3,a[3]);t.rect(7,11,3,21,p[3]);break;
    case 'repeater_board':case 'comparator_board':
      t.grain([p[1],p[3]],3,43);frame(t,p);t.rect(15,0,2,32,a[1]);t.line(17,0,17,31,a[3]);
      if(pattern==='comparator_board'){t.rect(9,19,14,2,a[2]);t.rect(9,19,2,8,a[1]);t.rect(21,19,2,8,a[1]);}
      else for(let y=16;y<32;y+=4)t.rect(11,y,10,1,p[0]);break;
    case 'piston_side':case 'piston_edge':case 'piston_face':case 'piston_inner':
      if(pattern==='piston_face'){woodPlanks(t,p);t.border(0,0,32,32,a[1]);studs(t,'#899386');}
      else if(pattern==='piston_edge'){woodPlanks(t,p);t.line(2,0,2,31,p[3]);}
      else{stoneSurface(t,p,true);frame(t,p);if(pattern==='piston_side'){t.rect(0,0,32,7,a[2]);t.line(0,7,31,7,p[0]);t.rect(4,9,3,23,p[0]);t.rect(25,9,2,23,p[3]);t.rect(8,26,16,3,p[1]);}else{t.border(8,8,16,16,p[1]);t.rect(10,10,12,12,p[0]);}}break;
    case 'observer_arrow':
      stoneSurface(t,p);t.rect(15,8,2,20,a[1]);t.path([[7,12],[15,4],[24,12]],a[1]);t.path([[8,13],[15,6],[23,13]],a[3]);break;
    case 'observer_output':
      stoneSurface(t,p);t.rect(10,10,12,12,p[0]);t.rect(12,12,8,8,a[2]);t.line(12,12,18,12,a[4]);t.rect(14,14,2,2,a[3]);break;
    case 'copper_bulb':
      frame(t,p);t.border(4,4,24,24,p[3]);t.rect(8,8,16,16,a[2]);t.border(10,10,12,12,a[3]);t.rect(14,14,4,4,a[4]);studs(t,p[1]);break;
    case 'circuit':
      frame(t,p);t.rect(15,0,2,32,a[1]);t.rect(0,15,32,2,a[1]);t.rect(12,12,8,8,a[2]);t.rect(14,14,3,3,a[4]);break;
    case 'solar':
      t.rect(0,0,32,32,a[0]);for(let y=2;y<32;y+=10)for(let x=2;x<32;x+=10){t.rect(x,y,8,8,p[2]);t.line(x,y,x+7,y,p[4]);t.rect(x+1,y+1,1,6,p[3]);}break;
    case 'target':for(let inset=0;inset<16;inset+=3)t.border(inset,inset,32-inset*2,32-inset*2,inset%2?a[2]:p[3]);break;
    case 'speaker':case 'jukebox':
      woodPlanks(t,p);t.rect(4,4,24,24,a[0]);if(pattern==='speaker'){for(let y=6;y<27;y+=3)for(let x=6;x<27;x+=3)t.pixel(x,y,p[3]);t.border(5,5,22,22,p[0]);}
      else{t.border(6,6,20,20,p[3]);t.rect(12,14,11,3,a[0]);t.line(12,14,22,14,p[1]);}break;
    case 'beehive':case 'nest':
      woodPlanks(t,p);if(pattern==='nest')for(let y=3;y<32;y+=7)t.path([[0,y],[8,y+2],[18,y-1],[31,y+1]],p[1]);t.rect(4,14,24,5,a[0]);t.rect(7,16,17,2,'#d2b25f');break;
    case 'tnt':case 'tnt_top':
      for(let x=0;x<32;x+=8){t.rect(x,0,1,32,p[0]);t.rect(x+1,0,1,32,p[3]);}
      if(pattern==='tnt'){t.rect(0,10,32,12,a[3]);lettering(t,'TNT',p[0],13);}
      else for(const[x,y]of [[4,4],[19,4],[4,19],[19,19]]){t.border(x,y,9,9,a[0]);t.border(x+1,y+1,7,7,p[3]);}break;
    case 'border':for(let y=0;y<32;y++)for(let x=0;x<32;x++)t.pixel(x,y,(x+y)%12<6?p[2]:a[2]);break;
    case 'frame':frame(t,p);t.border(2,2,28,28,p[3]);t.rect(6,6,20,20,a[2]);t.border(7,7,18,18,a[1]);break;
    case 'element':case 'unknown':
      frame(t,p);t.border(4,4,24,24,p[1]);t.line(5,5,26,5,p[3]);lettering(t,pattern==='element'?detail:'?',a[4],12);break;
    case 'crystal':
      for(let y=0;y<32;y++)for(let x=0;x<32;x++)t.pixel(x,y,p[Math.min(4,Math.floor(((x+y)%19)/4))]);t.line(2,25,23,4,p[4]);t.line(13,31,30,14,a[3]);break;
    case 'cake_top':case 'cake_side':
      t.rect(0,0,32,pattern==='cake_top'?32:11,a[3]);for(const[x,y]of [[4,6],[16,3],[24,14],[10,24],[26,28]])t.rect(x,y,3,2,pattern==='cake_top'?accent:p[3]);
      if(pattern==='cake_side')for(let x=4;x<32;x+=9)t.rect(x,11,3,3,a[3]);break;
    case 'candle':
      t.line(1,1,30,1,p[4]);for(const[x,h]of [[6,11],[20,7]]){t.rect(x,2,3,h,p[3]);t.rect(x+1,h+2,1,2,p[3]);}t.rect(15,0,2,4,a[0]);break;
    default:return false;
  }
  return true;
}
