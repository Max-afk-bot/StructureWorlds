import {LittleEndianNbtReader} from '../nbt/littleEndianNbt.js';
const bedColors=['white','orange','magenta','light_blue','yellow','lime','pink','gray','light_gray','cyan','purple','blue','brown','green','red','black'];

// Retain appearance fields only. No block inventory is kept or simulated.
export function readBlockVisuals(bytes,cx,cz){
  const reader=new LittleEndianNbtReader(bytes,{strict:true}),visuals={};
  while(reader.offset<bytes.length){
    const start=reader.offset,{payload:b}=reader.readRootCompound();
    if(reader.offset<=start)throw new Error('Saved block metadata did not advance.');
    if(!['PistonArm','Chest','Bed'].includes(b.id))continue;
    if(![b.x,b.y,b.z].every(Number.isSafeInteger)||Math.floor(b.x/16)!==cx||Math.floor(b.z/16)!==cz)throw new Error('Block appearance metadata is outside its saved column.');
    const key=`${b.x},${b.y},${b.z}`;
    if(b.id==='Bed'){
      if(!Number.isInteger(b.color)||!bedColors[b.color])throw new Error('Invalid saved bed colour.');
      visuals[key]={bed:{color:bedColors[b.color]}};
    }else if(b.id==='Chest'){
      if(b.pairx===undefined&&b.pairz===undefined)visuals[key]={chest:{paired:false}};
      else{
        if(![b.pairx,b.pairz].every(Number.isSafeInteger)||Math.abs(b.pairx-b.x)+Math.abs(b.pairz-b.z)!==1)throw new Error('Invalid saved chest pairing.');
        visuals[key]={chest:{paired:true,pairX:b.pairx,pairZ:b.pairz}};
      }
    }else{
      if(!Number.isInteger(b.State)||b.State<0||b.State>3)throw new Error('Invalid saved piston state.');
      if(!Number.isFinite(b.Progress)||b.Progress<0||b.Progress>1)throw new Error('Invalid saved piston extension.');
      visuals[key]={piston:{progress:b.Progress,state:b.State}};
    }
  }
  return visuals;
}
