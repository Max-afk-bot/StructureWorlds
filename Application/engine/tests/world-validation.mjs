import {readFile,writeFile} from 'node:fs/promises';
import {unzipSync} from 'fflate';
import {extractChunksFromLevelDbFiles,TERRAIN_PARSER_VERSION} from '../src/leveldb/bedrockLevelDbReader.js';
import {decodeSection,sectionBlocks} from '../src/leveldb/subChunkDecoder.js';
import {buildMcstructureBinary,parseMcstructureBinary} from '../src/exporter/mcstructureExporter.js';
const path=process.argv[2];if(!path)throw new Error('Pass a copied .mcworld fixture path.');
const started=performance.now(),files=unzipSync(new Uint8Array(await readFile(path))),chunks=await extractChunksFromLevelDbFiles(files,null,{compact:true,requireManifest:true});
const report={parserVersion:TERRAIN_PARSER_VERSION,columns:chunks.size,sections:0,valid:0,errors:[],versions:{},ids:{},player:chunks.playerPos,elapsedMs:0};
let sample;
for(const [key,column] of chunks){const [cx,cz]=key.split(',').map(Number);for(const raw of column.subChunks){
  report.sections++;report.versions[raw.bytes[0]]=(report.versions[raw.bytes[0]]||0)+1;
  try{const section=decodeSection(raw.bytes,raw.y);report.valid++;
    for(const layer of section.layers)for(const p of layer.palette)report.ids[p.id]=(report.ids[p.id]||0)+1;
    if(!sample&&section.layers.some(l=>l.palette.some(p=>p.id!=='minecraft:air'))){
      const bounds={minX:cx*16,minY:raw.y*16,minZ:cz*16,sizeX:16,sizeY:16,sizeZ:16},blocks=Array.from(sectionBlocks(section,cx,cz));
      const result=buildMcstructureBinary(blocks,bounds,'validation.mcstructure'),parsed=parseMcstructureBinary(result.bytes);
      if(parsed.blocks.length!==blocks.length)throw new Error('Structure round-trip changed block count.');
      sample={key,y:raw.y,blocks:blocks.length,bytes:result.bytes.length};
    }
  }catch(error){report.errors.push({key,y:raw.y,message:error.message});}
}}
report.elapsedMs=Math.round(performance.now()-started);report.uniqueIds=Object.keys(report.ids).length;report.sample=sample;
const dest=process.argv[3];if(dest)await writeFile(dest,JSON.stringify(report,null,2));
console.log(JSON.stringify({...report,ids:undefined,errors:report.errors.slice(0,12)},null,2));
if(report.errors.length)process.exitCode=1;
