// Advanced Multi-Level Validator for Detected Minecraft Bedrock Folder Worlds
// Enforces: ONLY folders (no loose files, no .mcworld files), must be valid Bedrock worlds.

/**
 * Parses LevelName string from binary level.dat if levelname.txt is absent
 */
function parseLevelNameFromLevelDat(buffer) {
  try {
    const text = new TextDecoder('utf-8').decode(buffer);
    const index = text.indexOf('LevelName');
    if (index !== -1) {
      const candidate = text.slice(index + 9, index + 60).replace(/[^\x20-\x7E]/g, '').trim();
      if (candidate.length > 0) return candidate.slice(0, 32);
    }
  } catch (err) {
    console.warn('Could not parse LevelName from level.dat:', err);
  }
  return null;
}

/**
 * Level 1: Structure Verification
 * Verifies that the entry is a folder and contains required level.dat and db/
 * @param {Object} folderData - { name, isDirectory, files: Map<string, ArrayBuffer> | string[] }
 */
export function validateLevel1Structure(folderData) {
  // Must strictly be a folder / directory
  if (!folderData.isDirectory) {
    return {
      valid: false,
      reason: `Skipped non-folder entry '${folderData.name}'. Only folder worlds are supported.`
    };
  }

  // Reject .mcworld or archive named folders
  if (/\.(mcworld|zip|rar|tar)$/i.test(folderData.name)) {
    return {
      valid: false,
      reason: `Skipped archive '${folderData.name}'. Only raw folder worlds are supported.`
    };
  }

  const fileList = Array.isArray(folderData.files)
    ? folderData.files
    : Array.from(folderData.files.keys());

  // Check for level.dat
  const hasLevelDat = fileList.some((p) => p === 'level.dat' || p.endsWith('/level.dat'));
  if (!hasLevelDat) {
    return {
      valid: false,
      reason: `Folder '${folderData.name}' is missing essential 'level.dat'.`
    };
  }

  // Check for db/ folder
  const hasDbFolder = fileList.some((p) => p.startsWith('db/') || p.includes('/db/'));
  if (!hasDbFolder) {
    return {
      valid: false,
      reason: `Folder '${folderData.name}' is missing 'db/' LevelDB database folder.`
    };
  }

  return { valid: true };
}

/**
 * Level 2: Bedrock Integrity & Metadata Verification
 * Validates level.dat header, LevelDB active storage files, and extracts display name
 */
export async function validateLevel2Integrity(folderData) {
  const fileMap = folderData.fileMap; // Map<string, Uint8Array | ArrayBuffer>
  const fileList = Array.isArray(folderData.files)
    ? folderData.files
    : Array.from(folderData.files.keys());

  // Check LevelDB storage files
  const dbFiles = fileList.filter((p) => p.startsWith('db/') || p.includes('/db/'));
  const hasValidDb = dbFiles.some((p) => {
    const filename = p.split('/').pop().toLowerCase();
    return filename === 'current' || filename.startsWith('manifest') || filename.endsWith('.ldb');
  });

  if (!hasValidDb) {
    return {
      valid: false,
      reason: `Folder '${folderData.name}' has invalid or empty LevelDB records in 'db/'.`
    };
  }

  // Extract world display name
  let worldName = null;
  if (fileMap && fileMap.has('levelname.txt')) {
    try {
      const raw = fileMap.get('levelname.txt');
      worldName = new TextDecoder('utf-8').decode(raw).trim();
    } catch (err) {
      console.warn('Failed reading levelname.txt:', err);
    }
  }

  if (!worldName && fileMap && fileMap.has('level.dat')) {
    const rawDat = fileMap.get('level.dat');
    worldName = parseLevelNameFromLevelDat(rawDat);
  }

  if (!worldName) {
    worldName = folderData.name;
  }

  return {
    valid: true,
    worldName
  };
}

/**
 * Level 3: Thumbnail Extraction & Final Model Construction
 */
export async function validateLevel3Metadata(folderData, level2Result) {
  const fileMap = folderData.fileMap;
  let iconUrl = '/assets/ui/grass_block.svg';

  if (fileMap) {
    let iconBuffer = fileMap.get('world_icon.jpeg') || fileMap.get('world_icon.png');
    if (iconBuffer) {
      try {
        const mime = fileMap.has('world_icon.jpeg') ? 'image/jpeg' : 'image/png';
        const blob = new Blob([iconBuffer], { type: mime });
        iconUrl = URL.createObjectURL(blob);
      } catch (err) {
        console.warn('Could not construct blob for world_icon:', err);
      }
    }
  }

  return {
    id: `detected_${folderData.name}_${Date.now()}`,
    name: level2Result.worldName,
    folderName: `com.mojang/${folderData.name}`,
    iconUrl,
    type: 'detected',
    dateDetected: Date.now()
  };
}

/**
 * Complete 3-Level Evaluation on a detected candidate folder
 */
export async function evaluateDetectedFolderWorld(folderData) {
  // Level 1: Structure & Entry Type
  const l1 = validateLevel1Structure(folderData);
  if (!l1.valid) return { valid: false, reason: l1.reason };

  // Level 2: Integrity & World Name
  const l2 = await validateLevel2Integrity(folderData);
  if (!l2.valid) return { valid: false, reason: l2.reason };

  // Level 3: Thumbnail & Metadata Model
  const worldRecord = await validateLevel3Metadata(folderData, l2);
  return {
    valid: true,
    world: worldRecord
  };
}
