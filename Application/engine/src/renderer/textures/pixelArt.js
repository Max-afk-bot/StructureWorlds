import {palette} from './palette.js';
import {PixelCanvas,TILE_SIZE} from './pixelCanvas.js';
import {drawMaterial} from './materialArt.js';
import {drawFoliage} from './foliageArt.js';
import {drawObject} from './objectArt.js';
export {TILE_SIZE};

// Every motif is painted directly on the native 32-pixel grid.
export function drawPixelTile(spec){
  spec={accent:'#d8ceb0',detail:'',...spec};
  const p=palette(spec.color),a=palette(spec.accent||'#d8ceb0'),tile=new PixelCanvas(p[2]);
  if(!drawMaterial(spec,tile,p,a)&&!drawFoliage(spec,tile,p,a)&&!drawObject(spec,tile,p,a))throw new Error('Unauthored pixel-art motif: '+spec.pattern);
  if(spec.flipX){const source=tile.data.slice();for(let y=0;y<TILE_SIZE;y++)for(let x=0;x<TILE_SIZE;x++)tile.data.set(source.subarray((y*TILE_SIZE+TILE_SIZE-1-x)*4,(y*TILE_SIZE+TILE_SIZE-x)*4),(y*TILE_SIZE+x)*4);}
  return tile.data;
}
