import * as THREE from 'three';
import {drawPixelTile,TILE_SIZE} from './pixelArt.js';

const LAYERS_PER_PAGE=256,MAX_PAGES=16;
const layers=['opaque','cutout','glass','water','emissive'];

export class TexturePages {
  constructor(){this.pages=[];this.tiles=new Map();}
  allocate(spec){
    const key=JSON.stringify(spec);if(this.tiles.has(key))return this.tiles.get(key);
    const index=this.tiles.size,pageIndex=Math.floor(index/LAYERS_PER_PAGE),layer=index%LAYERS_PER_PAGE;
    if(pageIndex>=MAX_PAGES)throw new Error('Block texture memory budget exceeded. Restart the app to release accumulated preview textures.');
    const pixels=drawPixelTile(spec);
    if(pixels.length!==TILE_SIZE*TILE_SIZE*4)throw new Error('Invalid block texture dimensions.');
    if(!this.pages[pageIndex])this.pages.push(this.createPage());
    const page=this.pages[pageIndex];
    page.texture.image.data.set(pixels,layer*pixels.length);
    page.texture.addLayerUpdate(layer);page.texture.needsUpdate=true;
    const tile={page:pageIndex,layer};this.tiles.set(key,tile);return tile;
  }
  createPage(){
    const texture=new THREE.DataArrayTexture(new Uint8Array(TILE_SIZE*TILE_SIZE*4*LAYERS_PER_PAGE),TILE_SIZE,TILE_SIZE,LAYERS_PER_PAGE);
    texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    texture.magFilter=THREE.NearestFilter;texture.minFilter=THREE.NearestMipmapLinearFilter;
    texture.generateMipmaps=true;texture.anisotropy=4;
    const materials={};
    for(const layer of layers){
      const Material=layer==='emissive'?THREE.MeshBasicMaterial:THREE.MeshLambertMaterial;
      const material=new Material({map:texture,vertexColors:true,
        side:layer==='opaque'||layer==='emissive'?THREE.FrontSide:THREE.DoubleSide,
        alphaTest:layer==='cutout'?.3:0,transparent:layer==='glass'||layer==='water',depthWrite:layer!=='glass'&&layer!=='water'});
      material.onBeforeCompile=shader=>{
        shader.vertexShader='attribute float tileLayer; varying float vTileLayer;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvTileLayer=tileLayer;');
        shader.fragmentShader='varying float vTileLayer;\n'+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_pars_fragment>','#ifdef USE_MAP\nuniform highp sampler2DArray map;\n#endif');
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP
          vec2 tileUv=vec2(vMapUv.x,1.0-vMapUv.y);
          diffuseColor*=texture(map,vec3(tileUv,vTileLayer));
        #endif`);
      };
      material.customProgramCacheKey=()=>`original-${TILE_SIZE}-array-v1`;
      materials[layer]=material;
    }
    return {texture,materials};
  }
  stats(){
    const pixels=this.pages.length*LAYERS_PER_PAGE*TILE_SIZE*TILE_SIZE;
    let mipPixels=0;for(let side=TILE_SIZE;side>=1;side=Math.floor(side/2))mipPixels+=side*side;
    return {tileSize:TILE_SIZE,tiles:this.tiles.size,pages:this.pages.length,cpuBytes:pixels*4,estimatedGpuBytesPerContext:this.pages.length*LAYERS_PER_PAGE*mipPixels*4};
  }
  dispose(){for(const page of this.pages){page.texture.dispose();for(const material of Object.values(page.materials))material.dispose();}this.pages=[];this.tiles.clear();}
}
