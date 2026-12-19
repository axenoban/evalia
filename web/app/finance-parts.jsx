'use client';
// Piezas compartidas de Finanzas (costos, cortes y mes): margen con la meta, indicadores y avance de venta.
// La barra usa la serie ciruela; el ámbar solo acompaña a la etiqueta «Bajo la meta». El texto nunca usa el color.
import {COST_TARGET_MARGIN} from '../lib/cost-sheet.js';
import {CUT_READY_PERCENT} from '../lib/finance-period.js';
import {formatBs} from '../lib/domain.js';

export const META=COST_TARGET_MARGIN;
export const pct=v=>v===null||v===undefined||!Number.isFinite(v)?'—':v.toFixed(1).replace('.',',')+' %';
export const money=cents=>cents===null||cents===undefined?'—':formatBs(BigInt(cents));
// Costo por prenda desde el costo por docena (se redondea al centavo solo para mostrarlo).
export const unitCost=dozenCents=>dozenCents===null||dozenCents===undefined?'—':formatBs(BigInt(Math.round(Number(dozenCents)/12)));

export function MarginBar({margin}){
 const width=v=>Math.max(0,Math.min(100,v/50*100));
 return <div className="ev-fin-bar" role="img" aria-label={'Margen '+pct(margin)+', meta '+META+' %'}>
  <i className={margin<META?'is-low':''} style={{width:width(margin)+'%'}}/><s style={{left:width(META)+'%'}}/>
 </div>;
}
export function MarginStatus({margin,empty='Sin ficha'}){
 if(margin===null||margin===undefined)return <span className="ev-fin-badge is-none">{empty}</span>;
 return margin<META?<span className="ev-fin-badge is-low">▼ Bajo la meta</span>:<span className="ev-fin-badge is-ok">✓ En la meta</span>;
}
// Avance de venta de un corte, con la marca del 90 % («Listo para cerrar», solo aviso).
export function SoldProgress({percent,sold,total}){
 const width=Math.max(0,Math.min(100,Number(percent)||0));
 return <div className="ev-fin-prog" role="img" aria-label={sold+' de '+total+' vendidas, '+Math.floor(width)+' %. Aviso de listo para cerrar en '+CUT_READY_PERCENT+' %'}>
  <i style={{width:width+'%'}}/><s style={{left:CUT_READY_PERCENT+'%'}}/>
 </div>;
}
// Indicadores: [[etiqueta, valor, nota opcional]].
export function Kpis({items,label}){
 return <dl className="ev-fin-kpis" aria-label={label}>{items.filter(Boolean).map(([name,value,note])=><div key={name}><dt>{name}</dt><dd><b>{value}</b>{note&&<small>{note}</small>}</dd></div>)}</dl>;
}
