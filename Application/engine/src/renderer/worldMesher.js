import * as THREE from 'three';
import {createMeshDataJob} from './meshBuilder.js';
import {TexturePages} from './textures/texturePages.js';

const textures=new TexturePages();
export const getBlockTextureStats=()=>textures.stats();

// Each quad uses one texture layer. Splitting only where pages differ keeps shared buffers in the common case.
function* splitByTexturePage(group,tiles){
  const buckets=new Map();
  for(let vertex=0;vertex<group.tileIds.length;vertex+=4){
    const {page}=tiles[group.tileIds[vertex]];
    if(!buckets.has(page))buckets.set(page,[]);buckets.get(page).push(vertex);
    if(vertex%4096===4092)yield;
  }
  if(buckets.size===1){
    const page=buckets.keys().next().value,tileLayers=new Uint8Array(group.tileIds.length);
    for(let i=0;i<tileLayers.length;i++)tileLayers[i]=tiles[group.tileIds[i]].layer;
    yield {page,group,tileLayers};return;
  }
  for(const [page,vertices]of buckets){
    const count=vertices.length*4,result={layer:group.layer,positions:new Float32Array(count*3),normals:new Float32Array(count*3),uvs:new Float32Array(count*2),colors:new Float32Array(count*3),indices:count>65535?new Uint32Array(vertices.length*6):new Uint16Array(vertices.length*6)};
    const tileLayers=new Uint8Array(count);
    for(let face=0;face<vertices.length;face++){
      const source=vertices[face],target=face*4;
      for(const [name,size]of [['positions',3],['normals',3],['uvs',2],['colors',3]])result[name].set(group[name].subarray(source*size,(source+4)*size),target*size);
      tileLayers.fill(tiles[group.tileIds[source]].layer,target,target+4);
      for(let i=0;i<6;i++)result.indices[face*6+i]=group.indices[source/4*6+i]-source+target;
      if(face%512===511)yield;
    }
    yield {page,group:result,tileLayers};
  }
}

export function* createMeshesFromDataJob(data){
  const tiles=data.tiles.map(spec=>textures.allocate(spec)),meshes=[];let complete=false;
  try{
    for(const group of data.groups){
      for(const part of splitByTexturePage(group,tiles)){
        if(!part){yield;continue;}
        const g=part.group,geometry=new THREE.BufferGeometry(),mesh=new THREE.Mesh(geometry,textures.pages[part.page].materials[g.layer]);
        mesh.userData.ownsGeometry=true;meshes.push(mesh);
        geometry.setAttribute('position',new THREE.BufferAttribute(g.positions,3));
        geometry.setAttribute('normal',new THREE.BufferAttribute(g.normals,3));
        geometry.setAttribute('uv',new THREE.BufferAttribute(g.uvs,2));
        geometry.setAttribute('color',new THREE.BufferAttribute(g.colors,3));
        geometry.setAttribute('tileLayer',new THREE.BufferAttribute(part.tileLayers,1));
        geometry.setIndex(new THREE.BufferAttribute(g.indices,1));geometry.computeBoundingSphere();yield;
      }
    }
    complete=true;return meshes;
  }finally{if(!complete)disposeChunkMeshes(meshes);}
}
export function* createChunkMeshJob(blocks,outsideNeighbor,options){
  const data=yield* createMeshDataJob(blocks,outsideNeighbor,options);
  return yield* createMeshesFromDataJob(data);
}
export function disposeChunkMeshes(meshes,scene){
  for(const mesh of meshes||[]){scene?.remove(mesh);mesh.dispose?.();if(mesh.userData.ownsGeometry)mesh.geometry.dispose();}
}
