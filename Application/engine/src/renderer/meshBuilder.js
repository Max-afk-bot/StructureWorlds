import {getBlockModel,isFullOpaque} from './blockModels.js';
import {isAir,isFluid} from './blockIdentity.js';
import {getOriginalAppearance} from './textures/blockAppearance.js';
const faces = [
  { n: [1, 0, 0], corners: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]] },
  { n: [-1, 0, 0], corners: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]] },
  { n: [0, 1, 0], corners: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]] },
  { n: [0, -1, 0], corners: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
  { n: [0, 0, 1], corners: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
  { n: [0, 0, -1], corners: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]] }
];

class AttributeBuilder {
  constructor(Type){this.Type=Type;this.array=new Type(1024);this.length=0;}
  push(...values){
    const needed=this.length+values.length;
    if(needed>this.array.length){const next=new this.Type(Math.max(needed,this.array.length*2));next.set(this.array);this.array=next;}
    this.array.set(values,this.length);this.length=needed;
  }
  finish(){const result=this.array.slice(0,this.length);this.array=null;return result;}
}

function rotate(v, model, normal = false) {
  let [x, y, z] = v;
  if (!normal) { x -= .5; y -= .5; z -= .5; }
  if (model.axis === 'x') [x, y] = [y, -x];
  if (model.axis === 'z') [y, z] = [-z, y];
  if (model.pitch) {
    const c=Math.cos(model.pitch),s=Math.sin(model.pitch);
    [y,z]=[y*c-z*s,y*s+z*c];
  }
  const c = Math.cos(model.angle), s = Math.sin(model.angle);
  [x, z] = [x * c + z * s, z * c - x * s];
  if (!normal) { x += .5; y += .5; z += .5; }
  return [x, y, z];
}

function rotatePart(value,transform,normal=false){
  if(!transform)return value;
  const pivot=normal?[0,0,0]:transform.pivot||[.5,.5,.5];
  let [x,y,z]=value.map((v,a)=>v-pivot[a]);const c=Math.cos(transform.angle),s=Math.sin(transform.angle);
  if(transform.axis==='x')[y,z]=[y*c-z*s,y*s+z*c];
  if(transform.axis==='y')[x,z]=[x*c+z*s,z*c-x*s];
  if(transform.axis==='z')[x,y]=[x*c-y*s,x*s+y*c];
  return [x,y,z].map((v,a)=>v+pivot[a]+(normal?0:transform.offset?.[a]||0));
}

// Yield while collecting faces so a dense chunk cannot monopolize an animation frame.
export function* createMeshDataJob(blocks, outsideNeighbor = () => null, {ambientOcclusion=true,maxVertices=Infinity} = {}) {
  const groups = new Map(), tiles=[],tileKeys=new Map();
  const tileId=spec=>{const key=JSON.stringify(spec);if(!tileKeys.has(key)){tileKeys.set(key,tiles.length);tiles.push(spec);}return tileKeys.get(key);};
  const lookup = new Map();
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i], key = `${b.x},${b.y},${b.z}`;
    if (!lookup.has(key) || !isFluid(b.id)) lookup.set(key, b);
    if (i % 512 === 511) yield;
  }
  const neighbor = (x,y,z) => lookup.get(`${x},${y},${z}`) || outsideNeighbor(x,y,z);
  const planes=new Map();let vertexCount=0;
  function append(vertices,normal,uvs,shades,texture,layer){
    vertexCount+=4;if(vertexCount>maxVertices)throw new Error('Preview is too detailed. Use a smaller selection; the saved blocks remain available for export.');
    if(!groups.has(layer))groups.set(layer,{positions:new AttributeBuilder(Float32Array),normals:new AttributeBuilder(Float32Array),uvs:new AttributeBuilder(Float32Array),colors:new AttributeBuilder(Float32Array),tileIds:new AttributeBuilder(Uint16Array),indices:new AttributeBuilder(Uint32Array)});
    const g=groups.get(layer),index=g.positions.length/3;
    for(let k=0;k<4;k++){g.positions.push(...vertices[k]);g.normals.push(...normal);g.uvs.push(...uvs[k]);g.tileIds.push(texture);g.colors.push(shades[k],shades[k],shades[k]);}
    g.indices.push(index,index+1,index+2,index,index+2,index+3);
  }
  function emit(block,model,corners,normal,material,layer,textureCoordinates=null,occlude=false,partRotation=null){
    const n=rotate(rotatePart(normal,partRotation,true),model,true),texture=tileId(material),uvs=textureCoordinates||[[0,0],[1,0],[1,1],[0,1]];
    const direction=n.map(Math.round),axis=direction.findIndex(v=>v!==0),tangents=[0,1,2].filter(a=>a!==axis),vertices=[],shades=[];
    for(let k=0;k<4;k++){
      const v=rotate(rotatePart(corners[k],partRotation),model);vertices.push(v.map((c,a)=>c+[block.x,block.y,block.z][a]));let shade=1;
      if(ambientOcclusion&&occlude&&axis>=0){
        const cell=[block.x,block.y,block.z].map((c,a)=>c+direction[a]),[a,b]=tangents,sa=v[a]>.5?1:-1,sb=v[b]>.5?1:-1;
        const occupied=offset=>isFullOpaque(neighbor(...cell.map((c,a)=>c+(offset[a]||0))));
        const sideA=occupied({[a]:sa}),sideB=occupied({[b]:sb}),corner=occupied({[a]:sa,[b]:sb});
        shade=1-(sideA&&sideB?3:Number(sideA)+Number(sideB)+Number(corner))*.13;
      }
      shades.push(shade);
    }
    // Merge only axis-aligned opaque faces with identical textures and uniform AO.
    // Nonuniform corner shading and all partial, cutout and fluid models keep their own quads.
    if(occlude&&layer==='opaque'&&isFullOpaque(block)&&shades.every(v=>v===shades[0])&&vertices.every(v=>v.every(c=>Math.abs(c-Math.round(c))<1e-7))){
      const [a,b]=tangents,base=[block.x,block.y,block.z],derivatives=[a,b].map(t=>{
        const i=vertices.findIndex(v=>Math.abs(v[t]-vertices[0][t])>.5&&tangents.filter(x=>x!==t).every(x=>Math.abs(v[x]-vertices[0][x])<1e-7));
        return uvs[i].map((value,j)=>(value-uvs[0][j])/(vertices[i][t]-vertices[0][t]));
      });
      const key=JSON.stringify([axis,direction[axis],Math.round(vertices[0][axis]),texture,shades[0],derivatives]);
      if(!planes.has(key))planes.set(key,{a,b,normal:n,texture,layer,cells:new Map(),derivatives});
      planes.get(key).cells.set(`${base[a]},${base[b]}`,{vertices,uvs,shades,x:base[a],y:base[b]});
    }else append(vertices,n,uvs,shades,texture,layer);
  }
  for (let i = 0; i < blocks.length; i++) {
    if (i % 256 === 255) yield;
    const b = blocks[i];
    if (isAir(b.id)) continue;
    if (isFullOpaque(b) && faces.every(f=>isFullOpaque(neighbor(b.x+f.n[0],b.y+f.n[1],b.z+f.n[2])))) continue;
    const model = getBlockModel(b, neighbor);
    for (const part of model.parts) {
      const source=part.texture?{id:part.texture,states:{}}:b;
      const appearance=part.appearance||getOriginalAppearance(source);
      const layer=appearance.layer,mat=face=>appearance.faces[face];
      if (part.cross) {
        const y0=part.base||0,y1=y0+(part.height||1);
        emit(b, model, [[0,y0,0],[1,y0,1],[1,y1,1],[0,y1,0]], [-.707,0,.707], mat(0), 'cutout');
        emit(b, model, [[1,y0,0],[0,y0,1],[0,y1,1],[1,y1,0]], [-.707,0,-.707], mat(0), 'cutout');
        continue;
      }
      if(part.quad){
        const length=Math.hypot(...part.normal),normal=part.normal.map(n=>n/length);
        emit(b,model,part.quad,normal,mat(2),'cutout',part.uv,false,part.rotation);
        continue;
      }
      const [x0,y0,z0,x1,y1,z1] = part.box;
      for (let face = 0; face < 6; face++) {
        let faceBottom = y0;
        const f = faces[face], worldNormal = rotate(f.n, model, true).map(Math.round);
        const other = neighbor(b.x+worldNormal[0],b.y+worldNormal[1],b.z+worldNormal[2]);
        // Only boundary faces of full cubes can disappear against adjacent full cubes.
        const boundary = [x0,y0,z0].every((v)=>v===0) && [x1,y1,z1].every((v)=>v===1);
        if (boundary && isFullOpaque(other)) continue;
        if (boundary && layer==='glass' && other?.id===b.id) continue;
        if (model.shape === 'fluid' && other && isFluid(other.id) && other.id.replace('flowing_','') === b.id.replace('flowing_','')) {
          if (face === 2) continue;
          const otherHeight = getBlockModel(other,neighbor).parts[0].box[4];
          if (face === 3) {
            if (otherHeight === 1) continue;
          } else {
            if (otherHeight >= y1) continue;
            faceBottom = Math.max(y0,otherHeight);
          }
        }
        const corners = f.corners.map(([x,y,z]) => [x ? x1 : x0,y ? y1 : faceBottom,z ? z1 : z0]);
        const mapped=part.uvBounds?corners.map(point=>point.map((v,a)=>(v-part.uvBounds[a])/(part.uvBounds[a+3]-part.uvBounds[a]))):corners;
        const texCoords=mapped.map(([x,y,z])=>face===0?[1-z,y]:face===1?[z,y]:face===2?[x,1-z]:face===3?[x,z]:face===4?[x,y]:[1-x,y]);
        emit(b,model,corners,f.n,mat(face),layer,texCoords,boundary&&!part.rotation,part.rotation);
      }
    }
  }
  for(const plane of planes.values()){
    const {cells,a,b,normal,texture,layer,derivatives}=plane;
    while(cells.size){
      const cell=cells.values().next().value,{x,y}=cell;let width=1,height=1;
      while(cells.has(`${x+width},${y}`))width++;
      outer:while(true){for(let dx=0;dx<width;dx++)if(!cells.has(`${x+dx},${y+height}`))break outer;height++;}
      for(let dx=0;dx<width;dx++)for(let dy=0;dy<height;dy++)cells.delete(`${x+dx},${y+dy}`);
      const vertices=cell.vertices.map(v=>v.slice()),uvs=cell.uvs.map(v=>v.slice());
      for(let k=0;k<4;k++){
        const da=vertices[k][a]>x+.5?width-1:0,db=vertices[k][b]>y+.5?height-1:0;
        vertices[k][a]+=da;vertices[k][b]+=db;
        for(let j=0;j<2;j++)uvs[k][j]+=derivatives[0][j]*da+derivatives[1][j]*db;
      }
      append(vertices,normal,uvs,cell.shades,texture,layer);yield;
    }
  }
  const result=[];
  for(const [layer,g] of groups){
    const group={layer};
    for(const [name,size] of [['positions',3],['normals',3],['uvs',2],['colors',3]]){group[name]=g[name].finish();g[name]=null;yield;}
    group.tileIds=g.tileIds.finish();const indices=g.indices.finish();group.indices=group.positions.length/3>65535?indices:new Uint16Array(indices);
    result.push(group);yield;
  }
  return {groups:result,tiles};
}
