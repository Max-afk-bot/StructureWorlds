import {rgb} from './palette.js';
export const TILE_SIZE=32;
const colors=new Map();
const rgba=color=>{if(Array.isArray(color))return color;if(!colors.has(color))colors.set(color,rgb(color));return colors.get(color);};
export class PixelCanvas {
  constructor(base){this.data=new Uint8ClampedArray(TILE_SIZE*TILE_SIZE*4);this.rect(0,0,TILE_SIZE,TILE_SIZE,base);}
  pixel(x,y,color,alpha=255){
    x=Math.floor(x);y=Math.floor(y);if(x<0||x>=TILE_SIZE||y<0||y>=TILE_SIZE)return;
    const at=(y*TILE_SIZE+x)*4,c=rgba(color);this.data[at]=c[0];this.data[at+1]=c[1];this.data[at+2]=c[2];this.data[at+3]=alpha;
  }
  rect(x,y,w,h,color,alpha=255){for(let yy=Math.max(0,Math.floor(y));yy<Math.min(TILE_SIZE,y+h);yy++)for(let xx=Math.max(0,Math.floor(x));xx<Math.min(TILE_SIZE,x+w);xx++)this.pixel(xx,yy,color,alpha);}
  line(x0,y0,x1,y1,color,alpha=255){const steps=Math.max(Math.abs(x1-x0),Math.abs(y1-y0));if(!steps){this.pixel(x0,y0,color,alpha);return;}for(let i=0;i<=steps;i++)this.pixel(Math.round(x0+(x1-x0)*i/steps),Math.round(y0+(y1-y0)*i/steps),color,alpha);}
  path(points,color,alpha=255){for(let i=1;i<points.length;i++)this.line(...points[i-1],...points[i],color,alpha);}
  border(x,y,w,h,color){this.rect(x,y,w,1,color);this.rect(x,y+h-1,w,1,color);this.rect(x,y,1,h,color);this.rect(x+w-1,y,1,h,color);}
  ellipse(cx,cy,rx,ry,color,alpha=255){for(let y=Math.floor(cy-ry);y<=cy+ry;y++)for(let x=Math.floor(cx-rx);x<=cx+rx;x++)if(((x-cx)/rx)**2+((y-cy)/ry)**2<=1)this.pixel(x,y,color,alpha);}
  grain(palette,seed=0,density=11,alpha=null){
    for(let y=0;y<TILE_SIZE;y++)for(let x=0;x<TILE_SIZE;x++){
      const hash=((x*71+y*137+seed*47)^((x+seed)*13*(y+11)))>>>0,at=(y*TILE_SIZE+x)*4;
      if(hash%density===0&&this.data[at+3])this.pixel(x,y,palette[hash%palette.length],alpha??this.data[at+3]);
    }
  }
  transpose(){const source=this.data.slice();for(let y=0;y<TILE_SIZE;y++)for(let x=0;x<TILE_SIZE;x++)this.data.set(source.subarray((x*TILE_SIZE+y)*4,(x*TILE_SIZE+y)*4+4),(y*TILE_SIZE+x)*4);}
}
