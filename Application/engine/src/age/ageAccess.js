export const AGE_GROUP_KEY = 'structureworld_age_group';
export const isAgeAllowed = group => group === 'teen' || group === 'adult';
let allowed = false;
let resolveReady;
export const ageReady = new Promise(resolve => { resolveReady = resolve; });
export const hasAgeAccess = () => allowed;
export function setAgeAccess(group) {
  allowed = isAgeAllowed(group);
  if (allowed) resolveReady();
  return allowed;
}
