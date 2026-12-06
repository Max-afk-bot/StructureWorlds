import * as THREE from 'three';
import { getOriginalAppearance } from './blockAppearance.js';
import { drawPixelTile,TILE_SIZE } from './pixelArt.js';

const textures=new Map(),materials=new Map();
function textureFor(spec) {
  const key=JSON.stringify(spec);
  if(textures.has(key))return textures.get(key);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=TILE_SIZE;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(TILE_SIZE,TILE_SIZE);
  image.data.set(drawPixelTile(spec));ctx.putImageData(image,0,0);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.magFilter=texture.minFilter=THREE.NearestFilter;texture.generateMipmaps=false;
  textures.set(key,texture);return texture;
}
export function getTileMaterial(spec){
  const key=JSON.stringify(spec);
  if(!materials.has(key))materials.set(key,new THREE.MeshLambertMaterial({map:textureFor(spec)}));
  return materials.get(key);
}
export function getOriginalMaterials(blockOrId,states={}) {
  const appearance=getOriginalAppearance(blockOrId,states);
  const faces=appearance.faces.map(spec=>{
    return getTileMaterial(spec);
  });
  return faces;
}
