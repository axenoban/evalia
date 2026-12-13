// Preparación por grupo de tallas (decisión del propietario, 13-12-2026): M y XL/2XL los preparan personas
// distintas. Debe coincidir con evalia_security.size_group en SQL: XL, 2XL y XXL forman el grupo «XL»;
// cualquier otra talla es su propio grupo. El pedido queda preparado cuando todos sus grupos lo están (SQL).
const XL_GROUP=new Set(['XL','2XL','XXL']);
export function sizeGroup(label){
 const size=String(label??'').trim().toUpperCase();
 if(!size)return 'SIN TALLA';
 return XL_GROUP.has(size)?'XL':size;
}
const ORDER=['M','XL'];
const rank=group=>{const i=ORDER.indexOf(group);return i<0?ORDER.length:i;};
// [{group,label}] en orden M, XL y luego el resto; label muestra las tallas reales del pedido («XL · 2XL»).
export function preparationGroups(order){
 const sizes=new Map();
 for(const line of order?.lines??[]){
  const size=String(line.size_label_snapshot??'').trim().toUpperCase(),group=sizeGroup(size);
  if(!sizes.has(group))sizes.set(group,new Set());
  if(size)sizes.get(group).add(size);
 }
 return [...sizes.entries()].sort(([a],[b])=>rank(a)-rank(b)||a.localeCompare(b))
  .map(([group,set])=>({group,label:[...set].sort((a,b)=>a.length-b.length||a.localeCompare(b)).join(' · ')||group}));
}
export function isGroupPrepared(order,group){
 const groups=order?.prepared_groups;
 if(groups&&typeof groups==='object'&&Object.keys(groups).length)return Object.hasOwn(groups,group);
 return Boolean(order?.prepared_at);
}
export function preparedSince(order,group){
 const at=order?.prepared_groups?.[group]?.at;
 return at||null;
}
