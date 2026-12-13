// E3-05/06 y E3-09/10: presentación del perfil de clientes y de las alertas (lógica pura, sin red).
// Las reglas viven en la base (get_evalia_customer_insights / get_evalia_alerts); aquí solo se nombran y ordenan.
export const SEGMENTS=[
 ['frecuente','⭐ Frecuente','3 o más pedidos y el último hace 30 días o menos'],
 ['activo','Activo','Pidió en los últimos 45 días'],
 ['nuevo','Nuevo','Un solo pedido, en los últimos 45 días'],
 ['en_riesgo','⚠ En riesgo','Su último pedido fue hace 46 a 90 días'],
 ['inactivo','Inactivo','Más de 90 días sin pedir'],
 ['sin_compras','Sin compras','Registrado, todavía sin pedidos']
];
const SEGMENT_MAP=new Map(SEGMENTS.map(([key,label,detail])=>[key,{key,label,detail}]));
export function segmentInfo(key){return SEGMENT_MAP.get(key)||null;}

export function segmentCounts(insights){
 const counts=Object.fromEntries(SEGMENTS.map(([key])=>[key,0]));
 if(insights)for(const row of insights.values())if(row.segment in counts)counts[row.segment]++;
 return counts;
}

export function daysLabel(days){
 if(days===null||days===undefined)return 'Sin pedidos';
 if(days<=0)return 'Pidió hoy';
 if(days===1)return 'Pidió ayer';
 return 'Último pedido hace '+days+' días';
}

// Convierte la respuesta de get_evalia_alerts en avisos accionables, de mayor a menor urgencia.
// Cada aviso indica la sección del panel que lo resuelve; los de administración se ocultan al vendedor.
export function alertItems(alerts,{canManage=true}={}){
 if(!alerts)return [];
 const items=[];
 const overdue=alerts.overdue||{};
 if(Number(overdue.count)>0)items.push({key:'overdue',tone:'error',tab:'orders',
  title:overdue.count+' pedido(s) con saldo vencido',
  detail:'Más de 7 días con saldo pendiente: Bs '+new Intl.NumberFormat('es-BO',{maximumFractionDigits:2}).format(Number(overdue.amount)||0)+'.',
  orders:Array.isArray(overdue.items)?overdue.items:[],
  fingerprint:Array.isArray(overdue.ids)?overdue.ids.join(','):'n'+overdue.count});
 if(canManage&&Number(alerts.payments_to_review)>0)items.push({key:'payments',tone:'warning',tab:'payments',
  title:alerts.payments_to_review+' pago(s) por verificar',detail:'Comprobantes informados que esperan tu revisión.',fingerprint:'n'+alerts.payments_to_review});
 if(Number(alerts.unprepared)>0)items.push({key:'unprepared',tone:'warning',tab:'orders',
  title:alerts.unprepared+' pedido(s) sin preparar',detail:'Activos desde hace más de 3 días y aún sin marcar como preparados.',fingerprint:'n'+alerts.unprepared});
 if(canManage&&Number(alerts.link_requests)>0)items.push({key:'links',tone:'info',tab:'customers',
  title:alerts.link_requests+' solicitud(es) de enlace',detail:'Clientes que pidieron su enlace personal escribiendo su número.',fingerprint:'n'+alerts.link_requests});
 const low=Array.isArray(alerts.low_stock)?alerts.low_stock:[];
 if(low.length)items.push({key:'low',tone:'warning',tab:canManage?'catalog':'home',
  title:low.length+' modelo(s) con menos de una docena libre',
  detail:low.slice(0,4).map(m=>m.name+(m.size?' '+m.size:'')+' ('+m.available+')').join(' · ')+(low.length>4?' …':''),
  fingerprint:low.map(m=>m.model_id).sort().join(',')});
 const out=Array.isArray(alerts.out_of_stock_models)?alerts.out_of_stock_models:[];
 if(Number(alerts.out_of_stock)>0)items.push({key:'out',tone:'info',tab:canManage?'catalog':'home',
  // Desde el 13-12-2026 SQL solo informa los modelos que se agotaron en las últimas 24 horas.
  title:alerts.out_of_stock+' modelo(s) se agotaron hoy',
  detail:out.length?out.slice(0,5).map(m=>m.name+(m.size?' '+m.size:'')).join(' · ')+(out.length>5?' …':'')+'. Se agotaron en las últimas 24 h; después dejan de avisarse.':'Se agotaron en las últimas 24 h.',
  fingerprint:out.length?out.map(m=>m.model_id).sort().join(','):'n'+alerts.out_of_stock});
 if(Number(alerts.customers_at_risk)>0)items.push({key:'risk',tone:'info',tab:'customers',
  title:alerts.customers_at_risk+' cliente(s) en riesgo',detail:'Su último pedido fue hace 46 a 90 días: buen momento para escribirles.',fingerprint:'n'+alerts.customers_at_risk});
 return items;
}

// «Atendido»: un aviso se oculta mientras no aparezca algo nuevo. Huellas de lista (ids): se oculta si los actuales
// están contenidos en los atendidos. Huellas de cantidad («n3»): se oculta si la cantidad no aumentó. Cuando el aviso
// mejora se guarda la huella reducida (shrink) para que un modelo repuesto que vuelve a agotarse avise otra vez; si el
// aviso desaparece, la marca se borra (stale).
function covered(current,dismissed){
 if(current===dismissed)return true;
 if(/^n\d+$/.test(current)&&/^n\d+$/.test(dismissed))return Number(current.slice(1))<=Number(dismissed.slice(1));
 if(/^n\d+$/.test(current)||/^n\d+$/.test(dismissed))return false;
 const done=new Set(dismissed.split(','));
 return current.split(',').every(id=>done.has(id));
}
export function splitDismissed(items,dismissals){
 const map=dismissals instanceof Map?dismissals:new Map();
 const visible=[],hidden=[],shrink=[];
 for(const item of items){
  const prior=map.get(item.key);
  if(prior!==undefined&&covered(item.fingerprint,prior)){hidden.push(item);if(prior!==item.fingerprint)shrink.push([item.key,item.fingerprint]);}
  else visible.push(item);
 }
 const keys=new Set(items.map(i=>i.key));
 const stale=[...map.keys()].filter(key=>!keys.has(key));
 return {visible,hidden,stale,shrink};
}
