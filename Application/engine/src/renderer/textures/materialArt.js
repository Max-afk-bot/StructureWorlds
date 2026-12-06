import {mix,palette} from './palette.js';

export function stoneSurface(t,p,soft=false){
  const patches=[[0,2,9,3],[12,0,8,4],[24,4,8,5],[5,9,11,5],[20,13,9,4],[0,20,8,6],[12,23,13,5],[26,27,8,5],[8,16,7,3]];
  for(let i=0;i<patches.length;i++){const[x,y,w,h]=patches[i],c=soft?mix(p[2],p[i%2?1:3],.22):p[i%3?2:1];t.rect(x,y,w,h,c);t.rect(x+2,y-1,w-4,1,c);if(!soft)t.line(x+1,y,x+w-2,y,p[3]);}
  t.grain(soft?[mix(p[2],p[1],.2),mix(p[2],p[3],.2)]:[p[1],p[3]],3,23);
}
export function woodPlanks(t,p){
  for(let row=0;row<4;row++){
    const y=row*8,joint=[22,9,26,14][row];t.rect(0,y,32,1,p[0]);t.rect(0,y+1,32,1,p[3]);t.rect(0,y+7,32,1,p[1]);t.rect(joint,y+1,1,6,p[0]);t.rect(joint+1,y+2,1,5,p[3]);
    t.path([[1,y+4],[6,y+3],[12,y+4],[19,y+4]],p[1]);t.path([[15,y+6],[22,y+5],[30,y+5]],p[3]);t.line(3,y+6,9,y+6,p[1]);
  }
  t.ellipse(17,12,3,2,p[1]);t.ellipse(17,12,1,1,p[0]);t.line(13,10,18,9,p[3]);
}
function cobbles(t,p){
  t.rect(0,0,32,32,p[0]);
  for(const[x,y,w,h]of [[-2,-2,12,9],[11,-1,15,8],[27,0,8,11],[1,8,10,12],[12,8,14,9],[27,12,8,10],[-3,22,16,12],[14,19,12,13],[27,25,9,9]]){
    t.rect(x+2,y,w-4,h,p[1]);t.rect(x,y+2,w,h-4,p[2]);t.rect(x+1,y+1,w-2,h-2,p[2]);t.line(x+2,y+1,x+w-3,y+1,p[4]);t.line(x+1,y+2,x+1,y+h-3,p[3]);t.line(x+2,y+h-2,x+w-3,y+h-2,p[1]);
  }
  t.grain([p[1],p[3]],5,31);
}
function bricks(t,p,small=false){
  const width=small?8:16,height=small?8:8;t.rect(0,0,32,32,p[0]);
  for(let row=0;row<4;row++)for(let col=-1;col<5;col++){
    const x=col*width+(row%2?width/2:0),y=row*height;
    t.rect(x+1,y+1,width-1,height-1,p[(row+col+8)%4===0?1:2]);t.line(x+2,y+1,x+width-2,y+1,p[3]);t.line(x+1,y+2,x+1,y+height-2,p[3]);t.line(x+2,y+height-1,x+width-1,y+height-1,p[1]);t.pixel(x+width-2,y+2,p[4]);
  }
}
export function drawMaterial(spec,t,p,a){
  const {pattern,detail='',accent}=spec;
  switch(pattern){
    case 'empty':t.rect(0,0,32,32,'#000000',0);break;
    case 'stone':case 'smooth':case 'snow':case 'clay':
      stoneSurface(t,p,pattern!=='stone');break;
    case 'cobble':cobbles(t,p);break;
    case 'dirt':case 'gravel':case 'sand':
      if(pattern==='gravel'){
        t.rect(0,0,32,32,p[1]);for(let y=-2;y<32;y+=7)for(let x=-3;x<32;x+=9){const dx=x+(y%3),dy=y+(x%3);t.ellipse(dx+4,dy+3,5,3,p[2]);t.line(dx+1,dy+1,dx+5,dy,p[3]);t.line(dx+1,dy+5,dx+6,dy+5,p[0]);}
      }else{
        const palette=pattern==='sand'?[p[1],p[3]]:[p[0],p[1],p[3]];t.grain(palette,8,pattern==='sand'?13:5);
        if(pattern==='dirt')for(const[x,y]of [[3,5],[14,2],[22,11],[5,20],[17,26],[29,23]]){t.rect(x,y,3,2,p[1]);t.line(x+1,y-1,x+3,y-1,p[3]);}
      }
      if(detail==='suspicious')t.path([[3,8],[7,7],[11,10],[14,8]],p[0]);
      if(detail.includes('roots')){t.path([[4,0],[8,8],[6,17],[12,25],[11,31]],p[0]);t.path([[8,8],[17,12],[25,11]],a[1]);}break;
    case 'grass':case 'moss':
      t.grain([p[1],p[3]],4,9);for(const[x,y]of [[2,4],[11,2],[23,7],[7,14],[19,17],[28,22],[3,27],[15,30]]){t.path([[x,y+2],[x+2,y],[x+5,y+1]],p[3]);t.pixel(x+1,y+3,p[1]);}break;
    case 'grass_side':{
      const soil=palette(spec.color);t.grain([soil[1],soil[3]],7,7);
      for(let x=0;x<32;x++){const height=6+[0,1,1,3,4,3,2,1,0,2,3,5,3,2,0,1][x%16];t.rect(x,0,1,height,a[2]);t.pixel(x,height,a[1]);if(x%4===1)t.pixel(x,1,a[3]);}break;
    }
    case 'farmland':
      t.grain([p[1],p[3]],1,9);for(let x=1;x<32;x+=8){t.rect(x,0,2,32,p[0]);t.rect(x+2,0,1,32,p[3]);t.grain([p[1]],x,47);}break;
    case 'bricks':case 'tiles':case 'chiseled':
      bricks(t,p,pattern==='tiles');
      if(pattern==='chiseled'){t.rect(6,6,20,20,p[1]);t.border(7,7,18,18,p[4]);t.border(10,10,12,12,p[0]);t.border(12,12,8,8,p[3]);t.rect(14,14,4,4,p[1]);}
      if(detail.includes('cracked'))t.path([[13,0],[12,6],[16,10],[14,16],[20,20],[18,27],[20,31]],p[0]);
      if(detail.includes('mossy'))for(const[x,y]of [[3,5],[19,17],[8,26]]){t.rect(x,y,6,2,'#718253');t.rect(x+2,y-2,3,6,'#7e905e');t.pixel(x+5,y+2,'#9aab77');}break;
    case 'netherrack':case 'obsidian':case 'debris':
      stoneSurface(t,p);t.path([[0,9],[7,7],[11,12],[17,11],[23,17],[31,15]],p[0]);t.path([[6,0],[9,7],[7,16],[13,24],[12,31]],p[1]);
      if(pattern==='obsidian')for(const[x,y]of [[3,4],[18,12],[24,25]])t.line(x,y,x+5,y-2,p[3]);
      if(pattern==='debris')for(let y=3;y<32;y+=9)t.path([[0,y],[10,y+2],[19,y-1],[31,y+1]],a[1]);break;
    case 'basalt':
      for(let x=0;x<32;x++){const c=[2,1,1,2,3,2,0,1,2,2,3][x%11];t.rect(x,0,1,32,p[c]);if(x%4===1)t.rect(x,(x*7)%27,1,5,p[0]);}break;
    case 'planks':woodPlanks(t,p);break;
    case 'mosaic':
      for(let y=0;y<32;y+=8)for(let x=0;x<32;x+=8){t.rect(x,y,8,8,p[1]);for(let k=1;k<8;k+=2)if((x+y)%16)t.rect(x+k,y+1,1,6,p[3]);else t.rect(x+1,y+k,6,1,p[3]);}break;
    case 'bark':case 'stripped':case 'birch_bark':case 'bamboo':
      for(let x=0;x<32;x++){const band=[2,1,2,3,2,2,0,1,2,1,2][x%11];t.rect(x,0,1,32,p[band]);}
      for(const[x,y]of [[3,5],[11,21],[19,12],[27,27]]){t.path([[x,y-4],[x+2,y],[x,y+5]],p[1]);t.line(x+3,y-2,x+3,y+2,p[3]);}
      if(pattern==='stripped')for(let x=3;x<32;x+=7)t.path([[x,0],[x+1,9],[x-1,19],[x,31]],p[3]);
      if(pattern==='birch_bark'){
        t.rect(0,0,32,32,'#dcd8c4');t.grain(['#cbc9b7','#eeead6'],7,19);
        for(const[x,y,w]of [[0,4,7],[17,8,6],[25,18,8],[5,23,9],[19,30,5]]){t.rect(x,y,w,2,'#5d6055');t.line(x+2,y-1,x+w-2,y-1,'#898b7a');t.pixel(x+w,y+1,'#777c6e');}
      }
      if(pattern==='bamboo')for(const y of [5,23]){t.rect(0,y,32,2,p[0]);t.rect(0,y+2,32,1,p[3]);}break;
    case 'rings':{
      for(let y=0;y<32;y++)for(let x=0;x<32;x++){const r=Math.hypot((x-15.5)*1.05,y-15.5),wave=Math.sin((x+y)*.21);t.pixel(x,y,p[(Math.floor(r+wave)%5===0)?1:2]);}
      t.rect(15,15,2,2,p[0]);t.path([[29,0],[26,6],[26,11]],p[0]);break;
    }
    case 'ore':
      stoneSurface(t,p);for(const[x,y,w,h]of [[3,4,7,5],[18,2,5,6],[23,14,7,5],[11,12,6,7],[2,23,6,5],[18,25,7,6]]){t.rect(x-1,y,w+2,h,p[0]);t.rect(x,y,w,h,a[1]);t.rect(x,y,w-1,1,a[4]);t.rect(x+1,y+1,w-2,h-2,a[2]);t.pixel(x+w-2,y+h-2,a[0]);t.pixel(x+1,y+1,a[3]);}break;
    case 'metal':case 'copper':
      t.border(0,0,32,32,p[0]);t.line(1,1,30,1,p[4]);t.line(1,2,1,29,p[3]);t.line(2,30,30,30,p[1]);t.line(8,8,19,8,p[3]);t.line(10,9,20,9,p[3]);
      if(pattern==='copper'){t.line(16,0,16,31,p[0]);t.line(0,16,31,16,p[1]);for(const[x,y]of [[3,3],[27,3],[3,27],[27,27]]){t.rect(x,y,2,2,p[0]);t.pixel(x,y,p[4]);}}
      if(detail==='raw'){stoneSurface(t,p);for(const[x,y]of [[2,4],[17,18]]){t.border(x,y,11,9,p[0]);t.line(x+2,y+1,x+8,y+1,p[4]);}}break;
    case 'woven':case 'bale':case 'bale_top':
      for(let y=0;y<32;y++)for(let x=0;x<32;x++)t.pixel(x,y,p[(x+y)%4===0?1:(x-y+32)%4===0?3:2]);
      if(pattern==='bale'){t.rect(0,7,32,3,a[1]);t.rect(0,23,32,3,a[1]);}if(pattern==='bale_top')t.border(8,8,16,16,p[1]);break;
    case 'glazed':{
      const variant=[...detail].reduce((n,c)=>n+c.charCodeAt(0),0)%4;
      for(let y=0;y<32;y++)for(let x=0;x<32;x++){
        const dx=Math.abs(x-15.5),dy=Math.abs(y-15.5),distance=variant===0?dx+dy:variant===1?Math.max(dx,dy)*1.5:variant===2?Math.abs(dx-dy)*2:Math.hypot(dx,dy),band=Math.floor(distance/4)%4;
        t.pixel(x,y,band===0?a[2]:band===1?p[3]:band===2?p[1]:a[3]);
      }
      t.border(0,0,32,32,p[0]);break;
    }
    case 'glass':
      t.rect(0,0,32,32,p[2],36);t.border(0,0,32,32,p[2]);t.line(2,2,11,2,p[4],210);t.line(2,3,2,8,p[3],190);t.line(20,27,27,20,p[4],110);t.line(22,28,28,22,p[3],100);break;
    case 'ice':
      t.rect(0,0,32,32,p[2],175);t.line(0,24,24,0,p[4],190);t.line(8,31,31,8,p[3],190);t.line(0,7,7,0,p[1],160);t.path([[3,29],[12,25],[14,18]],p[1],150);break;
    case 'water':
      t.rect(0,0,32,32,p[2],195);for(const y of [4,14,26])for(let x=0;x<32;x++){const yy=y+Math.round(Math.sin((x+y)*Math.PI/16)*1.5);if((x+y)%17<12)t.pixel(x,yy,p[3],195);if((x+y)%17<9)t.pixel(x,yy+1,p[1],195);}break;
    case 'lava':case 'embers':
      stoneSurface(t,p);for(const[x,y,rx,ry]of [[3,6,6,4],[18,2,6,4],[26,15,6,5],[10,19,7,6],[21,29,7,5]]){t.ellipse(x,y,rx,ry,a[1]);t.ellipse(x-1,y-1,rx-2,ry-2,a[3]);t.line(x-2,y-2,x+1,y-2,a[4]);}break;
    case 'portal':
      for(let y=0;y<32;y++)for(let x=0;x<32;x++){const v=Math.max(0,Math.min(4,Math.round(2+Math.sin((x-16)*.31)+Math.cos((y-16)*.26))));t.pixel(x,y,p[v],210);}break;
    case 'slime':case 'honeycomb':case 'sponge':
      if(pattern==='slime'){t.rect(0,0,32,32,p[2],175);t.border(1,1,30,30,p[1]);t.border(4,4,24,24,p[3]);}
      else if(pattern==='honeycomb'){for(let y=-3;y<32;y+=10)for(let x=-3;x<32;x+=9){const dx=x+(y%20?4:0);t.ellipse(dx+4,y+5,4,5,p[0]);t.ellipse(dx+4,y+4,3,4,p[3]);t.ellipse(dx+4,y+5,2,3,p[1]);}}
      else{t.grain([p[1],p[3]],9,11);for(const[x,y]of [[2,3],[15,1],[24,9],[7,17],[18,25],[29,28]]){t.ellipse(x,y,3,2,p[0]);t.line(x-1,y+2,x+2,y+2,p[3]);}}break;
    case 'sculk':
      stoneSurface(t,p);for(const[x,y]of [[3,5],[15,2],[26,10],[10,18],[23,25],[2,28]]){t.path([[x-2,y+1],[x,y-1],[x+2,y],[x+3,y-2]],a[1]);t.pixel(x,y,a[3]);}break;
    default:return false;
  }
  return true;
}
