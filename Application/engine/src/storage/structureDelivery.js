import { saveStructureToStorage } from './worldStorage.js';

export async function deliverStructure(result, name, coinExportId = null) {
  const blob = new Blob([result.bytes],{type:'application/octet-stream'});
  let librarySaved = false, downloadsSaved = false;
  const errors = [];
  try {
    await saveStructureToStorage({
      id:`struct_${crypto.randomUUID()}`,name,fileName:result.fileName,
      sizeBytes:result.sizeBytes,sizeFormatted:`${(result.sizeBytes/1024).toFixed(1)} KB`,
      totalBlocks:result.totalBlocks,dimensions:result.dimensions,origin:result.origin,
      dateExported:Date.now(),blob,coinExportId
    });
    librarySaved = true;
  } catch (error) { errors.push(`Library: ${error.message}`); }
  const bridge = window.AndroidNative || window.AndroidBridge;
  if (bridge?.saveStructureFile) {
    try {
      let binary = '';
      for (let i=0;i<result.bytes.length;i+=8192) binary += String.fromCharCode(...result.bytes.subarray(i,i+8192));
      downloadsSaved = !!await bridge.saveStructureFile(result.fileName,btoa(binary),coinExportId);
      if (downloadsSaved) librarySaved = true;
      else {
        errors.push('Android could not save the download.');
        if (bridge.getExportedStructuresList) librarySaved ||= JSON.parse(await bridge.getExportedStructuresList() || '[]').some(file=>file.fileName===result.fileName);
      }
    } catch (error) { errors.push(`Downloads: ${error.message}`); }
  } else {
    try {
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = result.fileName;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),5000);
      // Browsers report the request, not whether the user kept the downloaded file.
      downloadsSaved = true;
    } catch (error) { errors.push(`Download request: ${error.message}`); }
  }
  return {librarySaved,downloadsSaved,native:!!bridge?.saveStructureFile,errors};
}
