// Costos por talla (19-12-2026): espejo EXACTO de evalia_security.size_dozen_cost_cents para mostrar el resultado
// mientras se escribe. El servidor vuelve a calcular y guarda; este archivo nunca decide el costo guardado.
// Todo en centavos con BigInt y una sola división final redondeada (mitad hacia arriba, como round() de PostgreSQL).
//   prenda = metros por color ÷ prendas por color × precio por metro útil
//          + Σ por prenda + Σ por docena ÷ 12 + Σ por corte ÷ (colores × prendas por color)
//   docena = 12 × prenda
export const COST_TARGET_MARGIN=35;
export const ITEM_PER=Object.freeze([['prenda','por prenda'],['docena','por docena'],['corte','por corte']]);
export const MAX_SHEET_ITEMS=30;
const DECIMAL=/^\d{1,9}(?:[.,]\d{1,2})?$/;

// «18,5» → 1850n (centésimos). Sirve para montos en Bs y para metros (centímetros). null si no es válido.
export function parseHundredths(text){
 const value=String(text??'').trim().replace(/\s/g,'');
 if(!DECIMAL.test(value))return null;
 const [whole,fraction='']=value.replace(',','.').split('.');
 return BigInt(whole)*100n+BigInt((fraction+'00').slice(0,2));
}
export function parseCount(text,min=1,max=1000){
 const value=String(text??'').trim();
 if(!/^\d{1,4}$/.test(value))return null;
 const n=Number(value);
 return n>=min&&n<=max?n:null;
}
const roundDiv=(n,d)=>(2n*n+d)/(2n*d);// n ≥ 0, d > 0
// Centésimos → texto «7» / «6,5» / «6,25» para volver a mostrar lo guardado.
export function hundredthsText(value){
 const n=BigInt(value),whole=n/100n,fraction=n%100n;
 return fraction?String(whole)+','+String(fraction).padStart(2,'0').replace(/0$/,''):String(whole);
}
// Metros de la base (numeric con hasta 2 decimales, llega como número o texto) → centímetros enteros.
export const metersToCm=value=>parseHundredths(String(value??'').replace('.',','));

// Costo por docena en centavos (BigInt) o null si faltan datos.
export function dozenCostCents({meterCm,units,colors,items=[],priceCents}){
 if(meterCm===null||meterCm===undefined||!units||!colors||priceCents===null||priceCents===undefined)return null;
 const cm=BigInt(meterCm),u=BigInt(units),c=BigInt(colors),p=BigInt(priceCents);
 if(cm<=0n||u<=0n||c<=0n||p<=0n)return null;
 let perUnit=0n,perDozen=0n,perCut=0n;
 for(const item of items){
  const amount=BigInt(item.amount_cents);
  if(item.per==='prenda')perUnit+=amount;else if(item.per==='docena')perDozen+=amount;else if(item.per==='corte')perCut+=amount;else return null;
 }
 const numerator=12n*cm*p*c+1200n*u*c*perUnit+100n*u*c*perDozen+1200n*perCut;
 return roundDiv(numerator,100n*u*c);
}
// Precio por metro útil en centavos: lo pagado ÷ metros útiles (etiqueta − rollos × pérdida, o lo medido).
export function fabricPrice({rolls,labelCm,paidCents,lossCm=null,measuredCm=null}){
 if(!rolls||labelCm===null||paidCents===null||!(paidCents>0n)||!(labelCm>0n))return null;
 const usefulCm=measuredCm!==null&&measuredCm!==undefined?measuredCm:lossCm===null||lossCm===undefined?null:labelCm-BigInt(rolls)*lossCm;
 if(usefulCm===null||usefulCm<=0n)return {usefulCm,priceCents:null};
 return {usefulCm,priceCents:roundDiv(paidCents*100n,usefulCm)};
}
// Margen bruto sobre el precio de venta, en por ciento (número para mostrar).
export function marginPercent(priceCents,costCents){
 if(priceCents===null||costCents===null||!(BigInt(priceCents)>0n))return null;
 const price=BigInt(priceCents);
 return Number((price-BigInt(costCents))*10000n/price)/100;
}
// Precio mínimo por docena para alcanzar la meta de margen (redondeado hacia arriba al centavo).
export function targetPriceCents(costCents,target=COST_TARGET_MARGIN){
 if(costCents===null)return null;
 const keep=BigInt(100-target);
 return (BigInt(costCents)*100n+keep-1n)/keep;
}
// Borrador de la pantalla (textos) → ficha validada para el servidor, o errores por campo.
export function sheetFromDraft(draft){
 const errors={};
 const meterCm=parseHundredths(draft.meters);
 if(meterCm===null||meterCm<=0n||meterCm>100000n)errors.meters='Metros por color: número mayor que 0, hasta 2 decimales.';
 const units=parseCount(draft.units,1,1000);if(units===null)errors.units='Prendas por color: número entero desde 1.';
 const colors=parseCount(draft.colors,1,100);if(colors===null)errors.colors='Colores en el corte: entero de 1 a 100.';
 const models=parseCount(draft.models,1,100);if(models===null)errors.models='Modelos en el corte: entero de 1 a 100.';
 const items=[];
 if(draft.items.length>MAX_SHEET_ITEMS)errors.items='Máximo '+MAX_SHEET_ITEMS+' costos por ficha.';
 draft.items.forEach((item,index)=>{
  const name=String(item.name??'').trim(),amount=parseHundredths(item.amount);
  if(!name||name.length>60)errors['name'+index]='Escribe el concepto (hasta 60 letras).';
  if(amount===null||amount>100000000n)errors['amount'+index]='Monto en Bs con hasta 2 decimales.';
  if(!ITEM_PER.some(([per])=>per===item.per))errors['per'+index]='Elige cómo se paga.';
  items.push({name,amount_cents:amount,per:item.per});
 });
 if(Object.keys(errors).length)return {errors,sheet:null};
 return {errors,sheet:{meterCm,units,colors,models,items}};
}
// Ficha validada → cuerpo de save_evalia_size_cost_sheet (números JSON exactos; montos ≤ 1 000 000 Bs).
export function sheetPayload(sheet){
 return {meters_per_color:Number(sheet.meterCm)/100,units_per_color:sheet.units,colors:sheet.colors,models_in_cut:sheet.models,
  items:sheet.items.map(item=>({name:item.name,amount_cents:Number(item.amount_cents),per:item.per}))};
}
// Ficha guardada (desde get_evalia_cost_overview) → borrador editable.
export function draftFromSheet(sheet){
 return {meters:hundredthsText(metersToCm(sheet.meters_per_color)),units:String(sheet.units_per_color),colors:String(sheet.colors),
  models:String(sheet.models_in_cut),items:(sheet.items??[]).map(item=>({name:item.name,amount:hundredthsText(item.amount_cents),per:item.per}))};
}
export const EMPTY_SHEET_DRAFT=Object.freeze({meters:'',units:'',colors:'',models:'',items:[]});
// Desglose por prenda para explicar la cuenta (solo para mostrar; el total exacto sale de dozenCostCents).
export function unitBreakdown(sheet,priceCents){
 const cutUnits=sheet.units*sheet.colors;
 return {
  cutUnits,perModel:cutUnits/sheet.models,
  fabric:Number(sheet.meterCm)*Number(priceCents)/(100*sheet.units),
  items:sheet.items.map(item=>({...item,perUnit:item.per==='prenda'?Number(item.amount_cents):item.per==='docena'?Number(item.amount_cents)/12:Number(item.amount_cents)/cutUnits}))
 };
}
// Tallas del catálogo con sus precios por docena (para la lista de Costos). Precio principal = el más común.
export function sizeCatalog(models){
 const bySize=new Map();
 for(const model of models??[]){
  if(!model.is_active)continue;
  const size=String(model.size_label??'').trim();if(!size)continue;
  const entry=bySize.get(size)??{size,count:0,prices:new Map()};
  entry.count++;
  const cents=String(model.price_dozen_bs??'');
  entry.prices.set(cents,(entry.prices.get(cents)??0)+1);
  bySize.set(size,entry);
 }
 const order=['S','M','L','XL','2XL','3XL'];
 return [...bySize.values()].map(entry=>{
  const prices=[...entry.prices.entries()].sort((a,b)=>b[1]-a[1]||Number(a[0])-Number(b[0]));
  return {size:entry.size,count:entry.count,price:prices[0]?.[0]??null,others:prices.slice(1).map(([price,count])=>({price,count}))};
 }).sort((a,b)=>{const ia=order.indexOf(a.size),ib=order.indexOf(b.size);return (ia<0?99:ia)-(ib<0?99:ib)||a.size.localeCompare(b.size,'es');});
}
