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
  orders:Array.isArray(overdue.items)?overdue.items:[]});
 if(canManage&&Number(alerts.payments_to_review)>0)items.push({key:'payments',tone:'warning',tab:'payments',
  title:alerts.payments_to_review+' pago(s) por verificar',detail:'Comprobantes informados que esperan tu revisión.'});
 if(Number(alerts.unprepared)>0)items.push({key:'unprepared',tone:'warning',tab:'orders',
  title:alerts.unprepared+' pedido(s) sin preparar',detail:'Activos desde hace más de 3 días y aún sin marcar como preparados.'});
 if(canManage&&Number(alerts.link_requests)>0)items.push({key:'links',tone:'info',tab:'customers',
  title:alerts.link_requests+' solicitud(es) de enlace',detail:'Clientes que pidieron su enlace personal escribiendo su número.'});
 const low=Array.isArray(alerts.low_stock)?alerts.low_stock:[];
 if(low.length)items.push({key:'low',tone:'warning',tab:canManage?'catalog':'home',
  title:low.length+' modelo(s) con menos de una docena libre',
  detail:low.slice(0,4).map(m=>m.name+(m.size?' '+m.size:'')+' ('+m.available+')').join(' · ')+(low.length>4?' …':'')});
 if(Number(alerts.out_of_stock)>0)items.push({key:'out',tone:'info',tab:canManage?'catalog':'home',
  title:alerts.out_of_stock+' modelo(s) agotado(s)',detail:'Sin prendas disponibles para nuevos pedidos.'});
 if(Number(alerts.customers_at_risk)>0)items.push({key:'risk',tone:'info',tab:'customers',
  title:alerts.customers_at_risk+' cliente(s) en riesgo',detail:'Su último pedido fue hace 46 a 90 días: buen momento para escribirles.'});
 return items;
}
