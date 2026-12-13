/** Display-only formatting for the administrator's available stock and model price.
 * Never derive availability here: SQL / loadWorkspace supply stock.available.
 */
export function formatAvailableDozens(quantity) {
  const units=Number(quantity);
  if(!Number.isSafeInteger(units)||units<0)return 'Cantidad no disponible';
  const dozens=Math.floor(units/12);
  const rest=units%12;
  if(dozens===0)return units+' '+(units===1?'unidad':'unidades');
  return dozens+' doc.'+(rest?' y '+rest+' '+(rest===1?'unidad':'unidades'):'');
}

export function formatModelDozenPrice(price) {
  if(price===null||price===undefined||String(price).trim()==='')return 'Precio no registrado';
  const amount=Number(price);
  if(!Number.isFinite(amount)||amount<=0)return 'Precio no registrado';
  return 'Bs '+new Intl.NumberFormat('es-BO',{maximumFractionDigits:2}).format(amount)+' / docena';
}

// «Nuevo»: modelo registrado o con prendas nuevas (stock.restocked_at, calculado en SQL) en los últimos 3 días
// (decisión del propietario, 13-12-2026). Un modelo antiguo que recibe stock vuelve a ser nuevo.
export const RECENT_MS=3*24*60*60*1000;
const timeOf=value=>{const t=Date.parse(value);return Number.isFinite(t)?t:0;};
export function freshnessTime(model,stock){
 return Math.max(timeOf(model?.created_at),timeOf(stock?.restocked_at));
}
export function isRecentModel(model,now=Date.now(),stock=null){
 const date=freshnessTime(model,stock);
 return date>0&&date>=now-RECENT_MS&&date<=now;
}
// Reposición: el ingreso llegó al menos una hora después de registrar el modelo (el stock inicial no cuenta).
export function isRestockedModel(model,now=Date.now(),stock=null){
 const restocked=timeOf(stock?.restocked_at);
 return restocked>0&&restocked>=now-RECENT_MS&&restocked<=now&&restocked-timeOf(model?.created_at)>60*60*1000;
}
export function recentLabel(model,now=Date.now(),stock=null){
 if(!isRecentModel(model,now,stock))return '';
 return isRestockedModel(model,now,stock)?'Stock nuevo':'Nuevo';
}
export function prioritizeModels(models,now=Date.now(),stocks=null){
 const st=m=>stocks?.[m.id]??null;
 const recent=m=>isRecentModel(m,now,st(m));
 return models.filter(m=>m.is_active).sort((a,b)=>Number(recent(b))-Number(recent(a))||freshnessTime(b,st(b))-freshnessTime(a,st(a)));
}
// Resumen: solo modelos que se pueden vender ahora (con prendas libres); los agotados se ven en Productos.
export function hasAvailableStock(model,stock){
 const available=Number(stock?.available);
 return Boolean(model?.is_active&&stock&&Number.isSafeInteger(available)&&available>0);
}

/** Count distinct active models with positive, verified free stock (not physical total). */
export function countModelsWithStock(models,stock){
 const ids=new Set();
 for(const model of models){
  const state=stock[model.id],available=Number(state?.available);
  if(model.is_active&&state&&!state.blocked&&Number.isSafeInteger(available)&&available>0)ids.add(model.id);
 }
 return ids.size;
}
