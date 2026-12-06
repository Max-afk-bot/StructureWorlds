// IndexedDB keeps metadata separate from section payloads and original import files.
const DB_NAME='WorldEditorAppDB',DB_VERSION=4;
const WORLDS_STORE='worlds',STRUCTURES_STORE='structures',CHUNKS_STORE='worldChunks',SOURCES_STORE='worldSources',INDEXES_STORE='worldIndexes';

function splitWorld(record){
  const {chunks,dbFiles,chunkIndex,...metadata}=record;
  const index=chunks?Object.fromEntries(Object.entries(chunks).map(([key,value])=>[key,value.subChunks?value.subChunks.map(s=>s.y):[...new Set(value.map(b=>Math.floor(b.y/16)))]])):chunkIndex||{};
  return {metadata:{...metadata,chunkStoreId:record.id,sourceAvailable:!!dbFiles||!!metadata.sourceAvailable},index,chunks,dbFiles};
}
function openDB(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB_NAME,DB_VERSION);
    request.onupgradeneeded=()=>{
      const db=request.result,tx=request.transaction;
      if(!db.objectStoreNames.contains(WORLDS_STORE)){
        const store=db.createObjectStore(WORLDS_STORE,{keyPath:'id'});store.createIndex('type','type');store.createIndex('dateAdded','dateAdded');
      }
      if(!db.objectStoreNames.contains(STRUCTURES_STORE)){
        const store=db.createObjectStore(STRUCTURES_STORE,{keyPath:'id'});store.createIndex('dateExported','dateExported');
      }
      if(!db.objectStoreNames.contains(CHUNKS_STORE)){
        const store=db.createObjectStore(CHUNKS_STORE,{keyPath:['worldId','key']});store.createIndex('worldId','worldId');
      }
      if(!db.objectStoreNames.contains(SOURCES_STORE))db.createObjectStore(SOURCES_STORE,{keyPath:'id'});
      if(!db.objectStoreNames.contains(INDEXES_STORE))db.createObjectStore(INDEXES_STORE,{keyPath:'id'});
      // All payload writes and metadata replacement share this upgrade transaction.
      // An interrupted migration rolls back rather than losing the old world record.
      const cursor=tx.objectStore(WORLDS_STORE).openCursor();
      cursor.onsuccess=()=>{
        const current=cursor.result;if(!current)return;
        const record=current.value;
        if(record.chunks||record.dbFiles||record.chunkIndex){
          const parts=splitWorld(record);
          for(const [key,value] of Object.entries(parts.chunks||{}))tx.objectStore(CHUNKS_STORE).put({worldId:record.id,key,value});
          if(parts.dbFiles)tx.objectStore(SOURCES_STORE).put({id:record.id,files:parts.dbFiles});
          tx.objectStore(INDEXES_STORE).put({id:record.id,index:parts.index});
          current.update(parts.metadata);
        }
        current.continue();
      };
    };
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();resolve(db);};
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('Close other StructureWorld tabs to update world storage.'));
  });
}
function completed(db,tx,result){
  return new Promise((resolve,reject)=>{
    tx.oncomplete=()=>{db.close();resolve(typeof result==='function'?result():result);};
    tx.onabort=()=>{db.close();reject(tx.error||new Error('World storage transaction aborted.'));};
  });
}
export async function saveWorldToStorage(record){
  if(!record?.id)throw new Error('A world identifier is required.');
  const db=await openDB(),parts=splitWorld(record),tx=db.transaction([WORLDS_STORE,CHUNKS_STORE,SOURCES_STORE,INDEXES_STORE],'readwrite');
  const write=()=>{
    for(const [key,value] of Object.entries(parts.chunks||{}))tx.objectStore(CHUNKS_STORE).put({worldId:record.id,key,value});
    if(parts.dbFiles)tx.objectStore(SOURCES_STORE).put({id:record.id,files:parts.dbFiles});
    if(parts.chunks||record.chunkIndex)tx.objectStore(INDEXES_STORE).put({id:record.id,index:parts.index});
    tx.objectStore(WORLDS_STORE).put(parts.metadata);
  };
  if(parts.chunks){
    const old=tx.objectStore(CHUNKS_STORE).index('worldId').getAllKeys(record.id);
    old.onsuccess=()=>{for(const key of old.result)tx.objectStore(CHUNKS_STORE).delete(key);write();};
  }else write();
  return completed(db,tx,parts.metadata);
}
export async function getAllImportedWorlds(){
  const db=await openDB(),tx=db.transaction(WORLDS_STORE,'readonly'),request=tx.objectStore(WORLDS_STORE).getAll();
  return completed(db,tx,()=>request.result.sort((a,b)=>(b.dateAdded||0)-(a.dateAdded||0)));
}
async function readRecord(store,key){
  const db=await openDB(),tx=db.transaction(store,'readonly'),request=tx.objectStore(store).get(key);
  return completed(db,tx,()=>request.result);
}
export async function getImportedWorld(id){
  const db=await openDB(),tx=db.transaction([WORLDS_STORE,INDEXES_STORE],'readonly');
  const record=tx.objectStore(WORLDS_STORE).get(id),index=tx.objectStore(INDEXES_STORE).get(id);
  return completed(db,tx,()=>record.result?{...record.result,chunkIndex:index.result?.index||{}}:undefined);
}
export async function getWorldChunk(worldId,key){return (await readRecord(CHUNKS_STORE,[worldId,key]))?.value;}
export async function getWorldSourceFiles(id){return (await readRecord(SOURCES_STORE,id))?.files;}
export async function deleteMultipleWorldsFromStorage(ids){
  if(!ids?.length)return true;
  const db=await openDB(),tx=db.transaction([WORLDS_STORE,CHUNKS_STORE,SOURCES_STORE,INDEXES_STORE],'readwrite');
  for(const id of ids){
    tx.objectStore(WORLDS_STORE).delete(id);tx.objectStore(SOURCES_STORE).delete(id);tx.objectStore(INDEXES_STORE).delete(id);
    const request=tx.objectStore(CHUNKS_STORE).index('worldId').getAllKeys(id);
    request.onsuccess=()=>{for(const key of request.result)tx.objectStore(CHUNKS_STORE).delete(key);};
  }
  return completed(db,tx,true);
}
export const deleteWorldFromStorage=id=>deleteMultipleWorldsFromStorage([id]);

// =========================================================================
// Structures Storage Operations (App Data structures folder)
// =========================================================================

export async function saveStructureToStorage(structureRecord) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STRUCTURES_STORE, 'readwrite');
    const store = tx.objectStore(STRUCTURES_STORE);
    const putRequest = store.put(structureRecord);

    tx.oncomplete = () => { db.close(); resolve(structureRecord); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('Structure save aborted.')); };
    putRequest.onerror = () => reject(putRequest.error);
  });
}

export async function getAllExportedStructures() {
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STRUCTURES_STORE,'readonly'), structures=[];
    const request=tx.objectStore(STRUCTURES_STORE).openCursor();
    request.onsuccess=()=>{
      const cursor=request.result;
      if (!cursor) return;
      const {blocks,...record}=cursor.value;
      structures.push(record);cursor.continue();
    };
    tx.oncomplete=()=>{db.close();structures.sort((a,b)=>(b.dateExported||0)-(a.dateExported||0));resolve(structures);};
    tx.onabort=()=>{db.close();reject(tx.error);};
  });
}

export async function deleteStructureFromStorage(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STRUCTURES_STORE, 'readwrite');
    const store = tx.objectStore(STRUCTURES_STORE);
    const delRequest = store.delete(id);

    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onabort = () => { db.close(); reject(tx.error); };
    delRequest.onerror = () => reject(delRequest.error);
  });
}

export async function deleteMultipleStructuresFromStorage(ids) {
  if (!ids || ids.length === 0) return true;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STRUCTURES_STORE, 'readwrite');
    const store = tx.objectStore(STRUCTURES_STORE);
    ids.forEach((id) => store.delete(id));

    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onabort = () => { db.close(); reject(tx.error); };
    tx.onerror = () => reject(tx.error);
  });
}

