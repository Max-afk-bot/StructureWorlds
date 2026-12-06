import {stoneSurface} from './materialArt.js';

function leaf(t,x,y,w,h,p){
  t.ellipse(x,y,w,h,p[1]);t.ellipse(x,y-1,w-1,Math.max(1,h-1),p[2]);t.line(x-w+2,y,x+w-2,y,p[3]);t.pixel(x-1,y+1,p[0]);
}
function canopy(t,p,accent,flower){
  t.rect(0,0,32,32,p[0]);
  for(const[x,y,w,h]of [[2,3,6,3],[13,1,7,3],[25,4,7,4],[7,10,6,4],[20,10,8,4],[0,18,7,3],[12,20,7,4],[27,19,7,4],[3,28,7,4],[20,29,8,4]])leaf(t,x,y,w,h,p);
  for(const[x,y]of [[0,0],[16,6],[8,16],[24,24],[0,24],[29,11],[15,31]]){t.rect(x,y,2,2,p[0],0);t.pixel(x+2,y,p[0],0);}
  if(flower)for(const[x,y]of [[6,6],[24,15],[10,27]]){t.rect(x-2,y,5,2,accent);t.rect(x,y-2,2,5,accent);t.pixel(x,y,'#ecd9b0');}
}
export function drawFoliage(spec,t,p,a){
  const {pattern,detail='',accent}=spec;
  switch(pattern){
    case 'leaves':canopy(t,p,accent,/flower|cherry/.test(detail));break;
    case 'flower':case 'sapling':case 'grass_plant':case 'crop':case 'plant_stem':case 'reeds':{
      t.rect(0,0,32,32,p[0],0);
      if(pattern==='sapling'){
        for(const[x,y,w,h]of [[10,6,7,4],[22,6,7,4],[16,3,6,3],[8,15,6,4],[23,15,7,4],[16,12,8,5]])leaf(t,x,y,w,h,p);
        t.rect(15,12,2,20,'#826347');t.path([[15,22],[9,17],[8,12]],p[1]);t.path([[16,19],[23,14],[24,10]],p[0]);t.line(16,14,16,30,'#ba9764');
        if(detail.includes('cherry'))for(const[x,y]of [[7,5],[21,4],[26,15],[11,15]])t.rect(x,y,3,2,'#d7a4ad');
      }else if(pattern==='reeds'){
        for(const[x,top]of [[5,5],[13,1],[23,7]]){t.rect(x,top,2,32-top,p[2]);t.line(x+2,top,x+2,31,p[3]);for(let y=top+5;y<31;y+=9){t.rect(x,y,3,1,p[0]);t.path([[x+1,y],[x+6,y-4],[x+7,y-7]],p[3]);}}
      }else if(pattern==='plant_stem'){
        t.rect(15,0,2,32,p[1]);for(const[x,y,sign]of [[15,7,-1],[17,15,1],[15,24,-1]]){t.path([[x,y],[x+sign*6,y-3],[x+sign*9,y-2]],p[2]);t.path([[x,y+1],[x+sign*6,y],[x+sign*9,y-2]],p[3]);}
      }else if(pattern==='grass_plant'||pattern==='crop'){
        const seedling=pattern==='crop'&&Number(detail.split(':').pop())<3,fern=/fern/.test(detail),leafCrop=/carrot|potato|beetroot/.test(detail);
        for(const[x,y,lean]of [[5,16,-3],[11,5,-2],[17,10,3],[24,8,4],[28,20,2]]){
          t.path([[x,31],[x,22],[x+lean,y]],p[1]);t.path([[x+1,30],[x+1,21],[x+lean,y+1]],p[3]);
          if(fern||leafCrop){for(let yy=y+5;yy<28;yy+=5){t.line(x,yy,x-5,yy-3,p[2]);t.line(x+1,yy+1,x+6,yy-2,p[3]);}}
          else t.path([[x,25],[x-4,19],[x-5,14]],p[2]);
          if(pattern==='crop'&&!seedling&&!leafCrop){t.ellipse(x+lean,y+2,2,5,a[2]);t.line(x+lean-1,y-1,x+lean-1,y+5,a[4]);t.line(x+lean-2,y,x+lean-4,y-2,a[1]);t.line(x+lean+2,y+2,x+lean+4,y,a[3]);}
        }
        if(leafCrop&&!seedling)for(const[x,y]of [[9,29],[20,30]])t.ellipse(x,y,2,1,detail.includes('beetroot')?'#a84b55':detail.includes('carrot')?'#d3944f':'#c2a473');
      }else{
        const mushroom=/mushroom|fungus/.test(detail),tall=/lilac|peony|sunflower|pitcher/.test(detail);
        t.rect(15,10,2,22,mushroom?'#c4b598':p[1]);t.line(17,15,17,31,mushroom?'#ded2b3':p[3]);
        if(!mushroom){t.path([[15,25],[8,19],[4,20]],p[2]);t.path([[17,22],[25,15],[28,16]],p[3]);}
        if(mushroom){t.ellipse(16,10,12,6,a[2]);t.rect(4,10,25,4,a[2]);t.ellipse(15,7,9,3,a[3]);for(const[x,y]of [[9,7],[19,6],[23,11],[13,12]])t.rect(x,y,3,2,a[4]);}
        else if(/tulip/.test(detail)){t.rect(11,3,11,11,a[2]);t.rect(10,1,3,9,a[3]);t.rect(19,2,3,8,a[1]);t.rect(14,5,2,7,a[4]);t.rect(13,14,6,2,p[2]);}
        else if(tall){for(const[x,y,w,h]of [[16,6,9,5],[13,14,7,4],[18,21,6,3]]){t.ellipse(x,y,w,h,a[2]);t.ellipse(x-1,y-1,w-2,h-1,a[3]);t.rect(x,y,2,2,a[4]);}}
        else{t.ellipse(16,7,5,7,a[2]);t.ellipse(16,7,9,3,a[3]);t.ellipse(15,6,4,3,a[2]);t.rect(14,6,4,3,'#e9ce74');t.pixel(14,6,'#f1dfa3');}
      }
      break;
    }
    case 'vine':case 'roots':
      t.rect(0,0,32,32,p[0],0);for(const[x,y]of [[5,-2],[22,4],[10,20]]){t.path([[x,y],[x+2,y+6],[x,y+13],[x+4,y+21]],p[1]);leaf(t,x-1,y+5,3,2,p);leaf(t,x+5,y+11,4,2,p);leaf(t,x+1,y+18,3,2,p);}break;
    case 'web':
      t.rect(0,0,32,32,p[0],0);for(const end of [[0,0],[31,0],[0,31],[31,31],[15,0],[15,31],[0,15],[31,15]])t.line(15,15,...end,p[3]);
      for(const r of [5,10,15])t.path([[15-r,15],[15-r+2,15-r+2],[15,15-r],[15+r-2,15-r+2],[15+r,15],[15+r-2,15+r-2],[15,15+r],[15-r+2,15+r-2],[15-r,15]],p[1]);break;
    case 'fire':
      t.rect(0,0,32,32,p[0],0);for(let x=2;x<30;x++){const height=10+Math.round((Math.sin(x*.86)+1)*8);t.rect(x,32-height,1,height,p[2]);t.rect(x,32-Math.floor(height*.68),1,Math.floor(height*.68),a[2]);if(x%4)t.rect(x,32-Math.floor(height*.36),1,Math.floor(height*.36),a[4]);}break;
    case 'cactus':case 'cactus_top':
      if(pattern==='cactus'){t.grain([p[1],p[3]],6,31);for(let x=3;x<32;x+=8){t.rect(x,0,2,32,p[1]);t.rect(x+2,0,1,32,p[3]);for(let y=5;y<32;y+=11){t.line(x-1,y,x+2,y-2,a[0]);t.pixel(x+1,y-2,p[4]);}}}
      else{t.border(2,2,28,28,p[1]);t.border(5,5,22,22,p[3]);t.ellipse(16,16,5,4,a[2]);t.line(15,10,15,22,p[1]);}break;
    case 'mushroom':
      stoneSurface(t,p,true);for(const[x,y,rx,ry]of [[5,5,3,2],[21,4,4,3],[13,15,4,3],[29,21,4,3],[6,27,4,2],[22,30,3,2]]){t.ellipse(x,y,rx,ry,a[2]);t.line(x-1,y-1,x+1,y-1,a[3]);}break;
    case 'coral':
      for(const[x,y]of [[3,4],[16,1],[26,12],[8,19],[20,27]]){t.ellipse(x,y,4,4,p[0]);t.ellipse(x,y-1,3,3,p[3]);t.ellipse(x,y,1,2,p[0]);t.pixel(x-1,y-2,a[3]);}break;
    case 'coral_branch':
      t.rect(0,0,32,32,p[0],0);t.rect(15,18,3,14,p[1]);for(const[x,y]of [[3,9],[9,3],[17,1],[25,6],[30,13]]){t.path([[16,29],[x,16],[x,y]],p[2]);t.path([[17,29],[x+1,16],[x+1,y]],p[3]);t.rect(x-1,y,4,3,p[3]);t.pixel(x,y,p[4]);}break;
    case 'lily':case 'spawn':case 'litter':
      t.rect(0,0,32,32,p[0],0);
      if(pattern==='lily'){t.ellipse(16,16,15,14,p[2]);t.line(16,1,16,17,p[0],0);t.line(17,1,17,12,p[0],0);for(const[x,y]of [[3,8],[28,8],[3,24],[28,24],[12,29]])t.line(16,17,x,y,p[3]);t.line(16,18,16,29,p[1]);}
      else for(const[x,y]of [[3,6],[15,3],[25,14],[8,25]]){t.ellipse(x,y,pattern==='spawn'?4:5,pattern==='spawn'?3:2,p[3]);if(pattern==='spawn')t.rect(x,y,2,2,a[0]);else t.line(x-3,y,x+3,y,p[0]);}break;
    case 'egg':
      for(const[x,y]of [[5,6],[19,3],[26,18],[8,24],[20,29]]){t.rect(x,y,3,3,a[2]);t.pixel(x+1,y+2,a[0]);t.pixel(x-1,y,a[3]);}break;
    case 'gourd':case 'gourd_top':case 'pumpkin_face':
      for(let x=2;x<32;x+=8){t.rect(x,0,2,32,p[1]);t.rect(x+2,0,1,32,p[3]);t.rect(x+4,4,1,16,p[3]);}
      if(pattern==='gourd_top'){t.ellipse(16,16,6,5,a[0]);t.rect(14,10,4,9,a[2]);t.line(15,10,15,17,a[3]);}
      if(pattern==='pumpkin_face'){t.rect(6,9,6,5,a[0]);t.rect(21,9,6,5,a[0]);t.path([[7,22],[11,24],[14,22],[18,25],[24,21]],a[0]);t.rect(12,19,8,4,a[0]);}break;
    case 'soul':
      t.grain([p[1],p[3]],4,7);for(const[x,y]of [[5,6],[20,19]]){t.ellipse(x+2,y+2,5,6,p[1]);t.rect(x-1,y,2,2,a[0]);t.rect(x+4,y,2,2,a[0]);t.ellipse(x+2,y+5,2,3,a[0]);}break;
    default:return false;
  }
  return true;
}
