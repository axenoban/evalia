// Corte y socios (19-12-2026, reglas aprobadas por el propietario). El SERVIDOR calcula y guarda; aquí se repiten sus
// cuentas solo para mostrar la vista previa mientras se escribe (centavos enteros con BigInt, divisiones hacia abajo).
import {parseHundredths} from './cost-sheet.js';

// Desde 90 % vendido el corte se marca «Listo para cerrar»: es solo un aviso; el propietario cierra cuando decide.
export const CUT_READY_PERCENT=90;
export const PAYOUT_PERCENT=40;
export const PAYOUT_PERCENT_HIGH=50;
const MONTHS=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const WEEKDAYS=['dom','lun','mar','mié','jue','vie','sáb'];
const MAX_CENTS=10000000000n;// igual que el límite de los cierres del día y los gastos

const toBig=value=>{try{return value===null||value===undefined?null:BigInt(value);}catch{return null;}};
const isoDay=iso=>typeof iso==='string'&&/^\d{4}-\d{2}-\d{2}/.test(iso)?iso.slice(0,10):null;

// «19-dic», «19-dic-2026» o «sáb 19-dic» para fechas del día (AAAA-MM-DD) sin pasar por la zona horaria del navegador.
export function dayLabel(iso,{year=false,weekday=false}={}){
 const day=isoDay(iso);if(!day)return '—';
 const [y,m,d]=day.split('-').map(Number);
 const text=d+'-'+MONTHS[m-1]+(year?'-'+y:'');
 return weekday?WEEKDAYS[new Date(Date.UTC(y,m-1,d)).getUTCDay()]+' '+text:text;
}
// Día de Bolivia (AAAA-MM-DD) de un momento guardado por el servidor.
export function boliviaDayOf(timestamp){
 const date=timestamp?new Date(timestamp):null;
 if(!date||Number.isNaN(date.getTime()))return null;
 return new Intl.DateTimeFormat('en-CA',{timeZone:'America/La_Paz',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
export function addDays(iso,days){
 const day=isoDay(iso);if(!day)return null;
 const [y,m,d]=day.split('-').map(Number);
 return new Date(Date.UTC(y,m-1,d+days)).toISOString().slice(0,10);
}
export function periodLabel(start,end){
 const a=isoDay(start),b=isoDay(end);if(!a||!b)return '—';
 return a.slice(0,7)===b.slice(0,7)?Number(a.slice(8))+' al '+dayLabel(b,{year:true}):dayLabel(a)+' al '+dayLabel(b,{year:true});
}

// Dinero escrito por la persona: «170», «170,50» o «0». Devuelve centavos (BigInt) o null si no sirve.
export function parseMoney(text,{allowZero=true}={}){
 const cents=parseHundredths(text);
 if(cents===null||cents>MAX_CENTS)return null;
 if(!allowZero&&cents<=0n)return null;
 return cents;
}

// Gasto compartido: cada socio 25 % (hacia abajo), Evalia el resto. Igual que evalia_security.partner_share_cents.
export function sharedSplit(amountCents){
 const amount=toBig(amountCents)??0n,each=amount/4n;
 return {evalia:amount-2n*each,each};
}

// Pago a socios con el dinero disponible: lo debido hasta (disponible − reserva), en proporción y hacia abajo. Lo que no
// se paga queda pendiente (negativo = el socio debe a Evalia). Igual que evalia_security.partner_payout.
export function payoutPlan(due,cashCents,reserveCents){
 const owed=due.map(v=>{const n=toBig(v)??0n;return n>0n?n:0n;});
 const positive=owed[0]+owed[1];
 const free=(toBig(cashCents)??0n)-(toBig(reserveCents)??0n);
 const cap=free>0n?free:0n;
 const pay=positive<cap?positive:cap;
 const paid=pay===positive?owed:owed.map(v=>v*pay/positive);
 return {paid,total:paid[0]+paid[1],free:cap,carry:due.map((v,i)=>(toBig(v)??0n)-paid[i]),short:positive-pay};
}

// Reserva después del cierre y porcentaje del mes siguiente (50 % cuando la reserva llega a la meta). Igual que
// close_evalia_period.
export function closePreview({keepCents,cashCents,reserveCents,goalCents,paidCents}){
 const keep=toBig(keepCents)??0n,cash=toBig(cashCents)??0n,reserve=toBig(reserveCents)??0n,goal=toBig(goalCents)??0n,paid=toBig(paidCents)??0n;
 const grown=reserve+(keep>0n?keep:0n),left=cash-paid;
 const after=grown<left?grown:left;
 return {reserveAfter:after,nextPercent:goal>0n&&after>=goal?PAYOUT_PERCENT_HIGH:PAYOUT_PERCENT,goalPercent:goal>0n?Math.min(100,Number(after*1000n/goal)/10):0};
}

// Margen de un corte con lo que tiene costo: ganancia ÷ ventas, con un decimal.
export function cutMargin(revenueKnownCents,costCents){
 const revenue=toBig(revenueKnownCents),cost=toBig(costCents);
 if(revenue===null||cost===null||revenue<=0n)return null;
 return Number((revenue-cost)*1000n/revenue)/10;
}
export const CUT_STATUS=Object.freeze({open:'Abierto',ready:'Listo para cerrar',soldout:'Agotado',closed:'Cerrado'});
// Orden de la lista: primero los listos para cerrar (90 %), luego abiertos, agotados y cerrados; dentro, el más nuevo primero.
export function sortCuts(cuts){
 const rank={ready:0,open:1,soldout:2,closed:3};
 return [...(cuts??[])].sort((a,b)=>(rank[a.status]??9)-(rank[b.status]??9)||b.number-a.number);
}

// Fechas que se ofrecen en el cierre del día: hoy y ayer, si no son anteriores a la mínima permitida.
export function fairDateChoices(today,minDate){
 const yesterday=addDays(today,-1);
 return [[today,'Hoy · '+dayLabel(today,{weekday:true})],[yesterday,'Ayer · '+dayLabel(yesterday,{weekday:true})]]
  .filter(([day])=>day&&(!minDate||day>=minDate));
}

// Mensaje claro para los errores del servidor que la persona puede resolver.
export function financeError(error,fallback){
 if(error?.code==='42501')return 'Tu cuenta no tiene este acceso. Pide al propietario que revise tus accesos.';
 return error?.message||fallback;
}

// Replica settle_payroll. La caja es el saldo real después de los anticipos.
export function salaryPreview(plan,cash,reserve){
 const free=BigInt(cash)-BigInt(reserve);
 const due=plan.partners.map(p=>BigInt(p.salary_due_cents));
 const salary=payoutPlan(due,cash,reserve);
 const left=free-due.reduce((s,d)=>s+(d>0n?d:0n),0n);
 const base=BigInt(plan.base_cents);
 const surplus=left<base?left:base;
 const share=(surplus>0n?surplus:0n)*BigInt(plan.percent)/200n;
 const balances=due.map(d=>(d<0n?d:0n)+share);
 const paid=balances.map((b,i)=>salary.paid[i]+(b>0n?b:0n));
 const gross=plan.partners.reduce((s,p,i)=>s+BigInt(p.salary_cents)-(due[i]>0n?due[i]-salary.paid[i]:0n)+share,0n);
 return {paid,total:paid[0]+paid[1],free,share,salaries:salary.paid,short:salary.short,
  carry:balances.map(b=>b<0n?b:0n),keep:BigInt(plan.confirmed_cents)-BigInt(plan.loan_cents)-gross};
}

// Referencia de ventas físicas. El importe real se escribe y confirma por separado.
export function fairReference(data,correcting=false){
 const own=correcting?data.last:data.pending;
 const other=correcting?{units:own?.others_units,list_cents:own?.others_list_cents}:data.others;
 const units=Number(own?.units??0),otherUnits=Number(other?.units??0);
 const list=Number(own?.list_cents??0),otherList=Number(other?.list_cents??0);
 return {units,otherUnits,list,otherList,totalUnits:units+otherUnits,totalList:list+otherList};
}
