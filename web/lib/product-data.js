import {thumbPathFor} from './photo-optimize.js';
import {searchKey} from './search-text.js';
// Lotes de 100 en paralelo (pocos: uno por cada 100 modelos); el orden del resultado se conserva.
const batchesOf=(items,size=100)=>Array.from({length:Math.ceil(items.length/size)},(_,i)=>items.slice(i*size,i*size+size));
export async function loadStockBatches(db,models){
 const batches=await Promise.all(batchesOf(models.map(m=>m.id)).map(async ids=>{
  const {data,error}=await db.rpc('get_evalia_stock_batch',{p_ids:ids});
  if(error)throw Error('Inventario: '+error.message);
  return ids.map(id=>{if(!data?.[id])throw Error('Inventario incompleto');return [id,data[id]];});
 }));
 return batches.flat();
}
// Firma foto completa y miniatura (thumbs/) en el mismo lote. Entrada: [id, url para tarjetas, foto completa, miniatura].
// Sin miniatura, las tarjetas usan la foto completa.
export async function loadModelPhotos(db,models){
 const photos=new Map(),originals=[...new Set(models.filter(m=>m.is_active&&m.image_path).map(m=>m.image_path))];
 const paths=[...originals,...originals.map(thumbPathFor).filter(Boolean)];
 const signed=await Promise.all(batchesOf(paths).map(batch=>db.storage.from('evalia-models').createSignedUrls(batch,3600)));
 for(const {data,error} of signed)if(!error)for(const row of data??[])if(row.path&&!row.error&&row.signedUrl)photos.set(row.path,row.signedUrl);
 return models.map(m=>{
  if(!m.is_active)return [m.id,null,null,null];
  const full=photos.get(m.image_path)??null,thumb=photos.get(thumbPathFor(m.image_path))??null;
  return [m.id,thumb??full,full,thumb];
 });
}
export const normalizeName=value=>String(value??'').trim().replace(/\s+/g,' ');
export const normalizeSize=value=>normalizeName(value).toUpperCase();
export const normalizePrice=value=>String(value??'').trim().replace(',','.');
export const productSizes=models=>[...new Set(['M','XL','2XL',...models.map(m=>normalizeSize(m.size_label)).filter(Boolean)])];
// Duplicado: mismo nombre (sin distinguir tildes ni mayúsculas: «Clasico» = «Clásico») y misma talla.
export function matchingModels(models,name,size,exclude){
 const key=searchKey(name);
 return models.filter(m=>m.is_active&&m.id!==exclude&&searchKey(m.name)===key&&normalizeSize(m.size_label)===normalizeSize(size));
}
// Nombres «Modelo base · detalle» (decisión del propietario, 13-12-2026): variantes de un clásico con otro brillo,
// diseño, color o precio se distinguen por el detalle, no por «2». La talla es un campo aparte: no va en el nombre.
export const NAME_SEPARATOR=' · ';
const SIZE_SUFFIX=/(?:\s+|^)(?:talla\s+)?(?:xs|s|m|l|xl|2xl|xxl|3xl)\.?$/i;
export function stripSizeSuffix(value){
 const text=normalizeName(value);
 const stripped=text.replace(SIZE_SUFFIX,'').trim();
 return stripped||text;
}
export function splitModelName(name){
 const text=normalizeName(name),at=text.indexOf('·');
 if(at<0)return {base:text,detail:''};
 return {base:normalizeName(text.slice(0,at)),detail:normalizeName(text.slice(at+1))};
}
export function composeModelName(base,detail){
 const b=stripSizeSuffix(String(base??'').replace(/·/g,' '));
 const rawDetail=normalizeName(String(detail??'').replace(/·/g,' '));
 // Un detalle que solo es la talla («M», «2XL») no distingue nada: se omite.
 const d=rawDetail.replace(SIZE_SUFFIX,'').trim();
 if(!b)return '';
 return d?b+NAME_SEPARATOR+d:b;
}
// Modelos base más usados para elegir con un toque: la parte antes de «·» o, en nombres antiguos, la primera palabra.
export function baseNameOptions(models,limit=8){
 const counts=new Map();
 for(const m of models){
  if(!m.is_active)continue;
  const {base,detail}=splitModelName(m.name);
  const candidate=detail?base:stripSizeSuffix(base).split(' ')[0];
  const key=searchKey(candidate);
  if(!key||key.length<3)continue;
  const entry=counts.get(key)??{label:candidate,count:0,accented:false};
  entry.count++;
  // Preferir la forma con tildes y mayúscula inicial («Clásico» sobre «clasico»).
  const accented=candidate!==candidate.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  if(accented&&!entry.accented){entry.label=candidate;entry.accented=true;}
  counts.set(key,entry);
 }
 return [...counts.values()].sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'es'))
  .slice(0,limit).map(e=>e.label.charAt(0).toLocaleUpperCase('es')+e.label.slice(1));
}
// Renombrar nombres antiguos a «Modelo base · detalle» (decisión del propietario, 14-12-2026). Solo sugiere:
// el propietario revisa y guarda cada uno. El modelo base es el inicio de nombre más largo que comparte con otros
// modelos («Manga princesa collar» → «Manga princesa · collar»); si el nombre entero es el inicio de otros
// («Solera lluvia» frente a «Solera lluvia mediana») queda como modelo base sin detalle. Sin familia, solo se
// corrigen talla al final, mayúscula inicial y tildes ya usadas en otros nombres.
const BASE_STOPWORDS=new Set(['con','de','del','en','y','a','el','la','los','las','sin','por','para']);
const cleanOldName=name=>stripSizeSuffix(normalizeName(name).replace(/[.\s]+$/,''));
function preferredWords(models){
 const best=new Map();
 for(const m of models)for(const word of normalizeName(m.name).replace(/·/g,' ').split(' ')){
  const key=searchKey(word);if(!key)continue;
  const accented=word!==word.normalize('NFD').replace(/[̀-ͯ]/g,'');
  if(!best.has(key)||accented&&!best.get(key).accented)best.set(key,{word,accented});
 }
 return best;
}
export function suggestModelName(model,models){
 const original=normalizeName(model?.name);
 if(!original||original.includes('·'))return null;
 const text=cleanOldName(original),words=text.split(' '),keys=words.map(searchKey);
 const others=[...new Set(models.filter(m=>m.is_active&&m.id!==model.id&&!normalizeName(m.name).includes('·'))
  .map(m=>searchKey(cleanOldName(m.name))))].filter(k=>k&&k!==keys.join(' ')).map(k=>k.split(' '));
 const shares=n=>others.some(o=>o.length>=n&&keys.slice(0,n).every((k,i)=>o[i]===k));
 let baseLength=0;
 if(words.length>1&&!shares(words.length)){
  for(let n=words.length-1;n>=1;n--){
   let end=n;while(end>0&&BASE_STOPWORDS.has(keys[end-1]))end--;
   if(end>0&&shares(end)){baseLength=end;break;}
  }
 }
 const preferred=preferredWords(models);
 const fix=(word,i)=>{const p=preferred.get(searchKey(word))?.word??word;const w=p.length===1?p:i===0?p:p.toLocaleLowerCase('es');return i===0?w.charAt(0).toLocaleUpperCase('es')+w.slice(1):w;};
 const base=(baseLength?words.slice(0,baseLength):words).map(fix).join(' ');
 const detail=baseLength?words.slice(baseLength).join(' '):'';
 const name=composeModelName(base,detail);
 if(!name||name===original)return null;
 return {base,detail,name,family:Boolean(baseLength)};
}
// Otro modelo activo con el mismo nombre (sin tildes ni mayúsculas) y la misma talla: hay que distinguirlo.
export function nameConflict(models,model,name){
 return matchingModels(models,name,model.size_label,model.id)[0]??null;
}
// Detalles ya usados con ese modelo base y talla: ayudan a elegir uno distinto.
export function usedDetails(models,base,size,exclude){
 const key=searchKey(base);
 return [...new Set(models.filter(m=>m.is_active&&m.id!==exclude&&normalizeSize(m.size_label)===normalizeSize(size))
  .map(m=>splitModelName(m.name)).filter(n=>searchKey(n.base)===key).map(n=>n.detail||'(sin detalle)'))];
}
export function stockProjection(stock,operation,value,unit){
 const units=Number(value)*(unit==='dozens'?12:1),committed=Number(stock.reserved)+Number(stock.pending_delivery);
 // Vista previa (el servidor recalcula todo con el inventario bloqueado):
 // - set_available: la cantidad son las prendas LIBRES que quedan; si bajan, la diferencia es venta física;
 //   si suben, son prendas nuevas. Las comprometidas se suman solas al stock en mano.
 // - correct_published: la cantidad son las Publicadas correctas (error de carga, no es venta).
 // Publicadas = stock en mano + vendidas (físico + entregadas); solo sube con prendas nuevas.
 const onHand=Number(stock.on_hand),sold=Number(stock.physical_sold||0)+Number(stock.delivered||0);
 const published=Number(stock.published??onHand+sold);
 const corrects=operation==='set_total'||operation==='set_available'||operation==='correct_published';
 const target=operation==='set_available'?units+committed:operation==='correct_published'?units-sold:operation==='set_total'?units:operation==='add'?onHand+units:onHand-units;
 const change=target-onHand;
 const soldAfter=operation==='physical_sale'||(operation==='set_available'&&change<0)?sold-change:sold;
 const publishedAfter=operation==='correct_published'?units:operation==='set_total'?target+sold:soldAfter+target;
 const valid=String(value).trim()!==''&&Number.isSafeInteger(Number(value))&&Number.isSafeInteger(units)&&units>=(corrects?0:1)&&Number.isSafeInteger(target)&&target>=0&&target<=2147483647&&target>=committed&&!(stock.blocked&&operation==='physical_sale');
 return {units,committed,target,available:target-committed,valid,change,sold:soldAfter,published:publishedAfter,publishedBefore:published,soldBefore:sold};
}

export function equivalentProduct(model,{name,size,price,colorIds,photo}){
 if(!model||photo)return false;
 const oldPrice=Number(normalizePrice(model.price_dozen_bs)),newPrice=Number(normalizePrice(price));
 return normalizeName(model.name)===normalizeName(name)&&normalizeSize(model.size_label)===normalizeSize(size)&&Number.isFinite(newPrice)&&oldPrice===newPrice&&JSON.stringify([...new Set(model.colorIds??[])].sort())===JSON.stringify([...new Set(colorIds)].sort());
}

// Quick choices use recorded commercial values; no hard-coded selling prices.
export const QUICK_DOZENS=Object.freeze([1,2,3,4,5,6,7,8]);
// Máximo de botones de precio: el actual, luego la misma talla y después el resto.
// Cualquier otro importe sigue disponible con la opción de escritura libre.
export const PRICE_OPTION_LIMIT=6;
export function productPriceOptions(models,size,current){
 const same=models.filter(m=>normalizeSize(m.size_label)===normalizeSize(size));
 const values=[current,...same.map(m=>m.price_dozen_bs),...models.map(m=>m.price_dozen_bs)];
 const result=new Set();
 for(const value of values){const raw=normalizePrice(value);if(!/^\d+(?:\.\d{1,2})?$/.test(raw))continue;const n=Number(raw);if(Number.isFinite(n)&&n>0&&n<=9999999999.99)result.add(String(n));if(result.size>=PRICE_OPTION_LIMIT)break;}
 return [...result];
}

// Only the real pending balance is suggested; never infer or record a payment.
export function paymentAmountOptions(balance){
 const raw=normalizePrice(balance);
 if(!/^\d+(?:\.\d{1,2})?$/.test(raw))return [];
 const [whole,frac='']=raw.split('.');
 const cents=BigInt(whole)*100n+BigInt((frac+'00').slice(0,2));
 if(cents<=0n||cents>999999999999n)return [];
 const value=String(cents/100n)+'.'+String(cents%100n).padStart(2,'0');
 return [{value,label:'Saldo: '+value.replace('.',',')+' Bs'}];
}
