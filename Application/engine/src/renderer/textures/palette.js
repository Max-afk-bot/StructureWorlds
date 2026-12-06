// Original palettes for the 32px artwork. Values are authored here, not sampled from game art.
export const DYES = {
  white:'#e4e1d6', orange:'#dc8534', magenta:'#b754ad', light_blue:'#6eb7d5',
  yellow:'#e9c64b', lime:'#86b747', pink:'#df9bac', gray:'#50565c',
  light_gray:'#a8aaa0', cyan:'#36948f', purple:'#7c4aa5', blue:'#405b9b',
  brown:'#805338', green:'#53763e', red:'#ba493e', black:'#292d34', silver:'#a8aaa0'
};

export const WOODS = {
  pale_oak:['#cfc6af','#77716a','#e2d9c5'], dark_oak:['#59452f','#302b25','#b29261'],
  acacia:['#be7950','#66685f','#dfae70'], birch:['#d4c494','#e4ddcb','#dac794'],
  jungle:['#b28761','#67503c','#d4b578'], spruce:['#826345','#493b31','#c1a071'],
  mangrove:['#975454','#59493e','#d1a476'], cherry:['#d6a8a3','#554047','#e9c1b1'],
  crimson:['#833e59','#542b3e','#bd6789'], warped:['#408d86','#395e60','#65b6a5'],
  bamboo:['#c1b36a','#8d9351','#e0ce87'], poplar:['#ad9a70','#6d7161','#dccb92'],
  oak:['#b69a68','#6c583d','#d7bc82']
};

export function rgb(hex) {
  return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
}
export function mix(a,b,t) {
  const aa=rgb(a),bb=rgb(b);
  return '#'+aa.map((v,i)=>Math.round(v+(bb[i]-v)*t).toString(16).padStart(2,'0')).join('');
}
export function palette(base) {
  return [mix(base,'#161d26',.38),mix(base,'#22272a',.16),base,mix(base,'#fff0cd',.16),mix(base,'#fff5df',.32)];
}
export function woodFor(name) {
  return Object.keys(WOODS).find(wood=>name.includes(wood)) || 'oak';
}
export function dyeFor(name,fallback='#c4b5ae') {
  return Object.keys(DYES).sort((a,b)=>b.length-a.length).find(color=>name.startsWith(color+'_')||name.includes('_'+color+'_')) || fallback;
}
