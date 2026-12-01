import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SEGMENTS,segmentInfo,segmentCounts,daysLabel,alertItems} from '../web/lib/customer-insights.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const page=read('web/app/page.jsx');
const section=name=>{const i=page.indexOf('function '+name+'(');return page.slice(i,page.indexOf('\nfunction ',i+10));};

test('R2b: el cliente informa su pago desde su enlace; la base valida pedido, comprobante y límite',()=>{
 const sql=read('supabase/migrations/20261201120000_r2b_pago_cliente.sql');
 assert.match(sql,/create function public\.client_evalia_customer_payment\(p_token_hash text,p_order_id uuid,p_amount numeric,p_receipt_path text,p_request_id uuid\)/);
 assert.match(sql,/security definer set search_path=''/);
 assert.match(sql,/where id=p_order_id and customer_id=v_customer\.id for update/);
 assert.match(sql,/v_order\.status<>'active' or v_order\.archived_at is not null/);
 assert.match(sql,/split_part\(p_receipt_path,'\/',2\)<>v_order\.id::text/);
 assert.match(sql,/bucket_id='evalia-receipts' and name=p_receipt_path/);
 assert.match(sql,/if v_count>=5 then raise exception .* using errcode='54000'/);
 assert.match(sql,/revoke all on function public\.client_evalia_customer_payment\(text,uuid,numeric,text,uuid\) from public,anon,authenticated,service_role;\ngrant execute on function public\.client_evalia_customer_payment\(text,uuid,numeric,text,uuid\) to service_role;/);
 assert.match(sql,/'reported',\(select coalesce\(sum\(r\.amount_bs\),0\) from public\.payment_reports r where r\.order_id=o\.id and r\.status in \('pending','observed'\)\)\)/);
 const route=read('web/app/api/cliente-pago-enlace/route.js');
 assert.match(route,/origin!==new URL\(request\.url\)\.origin\)return reply\(\{error:'Solicitud de origen no permitido\.'\},403\)/);
 assert.match(route,/\(access\.session\.orders\|\|\[\]\)\.find\(o=>o\.id===orderId&&o\.status==='active'\)/);
 assert.match(route,/receipt\.type!==inspected\.mime/);
 // Un corte no borra el comprobante: el reintento con la misma solicitud no duplica el aviso.
 assert.ok(route.indexOf('if(isTransient(error))')<route.indexOf(".remove([path])"),'el comprobante se conserva tras un corte');
 const form=read('web/app/cliente/ClientPaymentForm.jsx');
 assert.match(form,/fetch\('\/api\/cliente-pago-enlace'/);
 assert.match(read('web/app/cliente/page.jsx'),/<ClientPaymentForm/);
});

test('solicitud de enlace por número: no da acceso ni revela si el número existe',()=>{
 const sql=read('supabase/migrations/20261201121000_solicitud_enlace.sql');
 assert.match(sql,/create function public\.request_evalia_customer_link\(p_whatsapp text\) returns void/);
 assert.match(sql,/coalesce\(array_length\(v_ids,1\),0\)=1/);
 assert.match(sql,/>=3 then return;/);
 assert.match(sql,/>=30 then\n  return;/);
 assert.match(sql,/create policy admin_read on public\.customer_link_requests for select to authenticated using \(\(select public\.is_evalia_admin\(\)\)\)/);
 assert.match(sql,/grant execute on function public\.request_evalia_customer_link\(text\) to service_role;/);
 assert.doesNotMatch(sql,/to anon/);
 const route=read('web/app/api/cliente-solicitud/route.js');
 assert.match(route,/if\(body\?\.website\)return reply\(\{ok:true\}\)/);
 assert.match(route,/raw\.length>512/);
 for(const call of route.match(/reply\(\{[^}]*\}/g))assert.match(call,/^reply\(\{(ok:true|error:'[^']*')\}$/,'la respuesta nunca incluye datos del cliente: '+call);
 assert.match(section('LinkRequests'),/resolveLinkRequest\(id,status\)/);
 assert.match(section('ClientPanel'),/\{canEdit&&<LinkRequests customers=\{data\.customers\}\/>\}/);
});

test('perfil, historial y alertas: solo lectura con los permisos de quien consulta',()=>{
 const sql=read('supabase/migrations/20261201122000_clientes_perfil_alertas.sql');
 for(const fn of ['get_evalia_customer_insights()','get_evalia_customer_history(p_customer_id uuid)','get_evalia_alerts()'])
  assert.ok(sql.includes('create function public.'+fn),fn);
 assert.equal((sql.match(/security invoker set search_path=''/g)||[]).length,3);
 assert.doesNotMatch(sql,/security definer/);
 assert.match(sql,/from public,anon,service_role;\ngrant execute on .* to authenticated;/);
 assert.match(sql,/when now\(\)-a\.last_order>interval '90 days' then 'inactivo'/);
 assert.match(sql,/when now\(\)-a\.last_order>interval '45 days' then 'en_riesgo'/);
 assert.match(sql,/when a\.orders>=3 and now\(\)-a\.last_order<=interval '30 days' then 'frecuente'/);
});

test('segmentos y textos de frecuencia',()=>{
 assert.deepEqual(SEGMENTS.map(s=>s[0]),['frecuente','activo','nuevo','en_riesgo','inactivo','sin_compras']);
 assert.equal(segmentInfo('en_riesgo').label,'⚠ En riesgo');
 assert.equal(segmentInfo('otro'),null);
 const counts=segmentCounts(new Map([['a',{segment:'nuevo'}],['b',{segment:'nuevo'}],['c',{segment:'frecuente'}],['d',{segment:'raro'}]]));
 assert.equal(counts.nuevo,2);assert.equal(counts.frecuente,1);assert.equal(counts.inactivo,0);
 assert.equal(segmentCounts(null).activo,0);
 assert.equal(daysLabel(null),'Sin pedidos');
 assert.equal(daysLabel(0),'Pidió hoy');
 assert.equal(daysLabel(1),'Pidió ayer');
 assert.equal(daysLabel(12),'Último pedido hace 12 días');
});

test('alertas ordenadas por urgencia y adaptadas al rol',()=>{
 const alerts={overdue:{count:2,amount:350.5,items:[{order_id:'o1',customer:'Ana',days:9,pending:200}]},payments_to_review:3,unprepared:1,
  link_requests:2,low_stock:[{name:'Blusa',size:'M',available:6}],out_of_stock:4,customers_at_risk:5};
 const all=alertItems(alerts);
 assert.deepEqual(all.map(a=>a.key),['overdue','payments','unprepared','links','low','out','risk']);
 assert.equal(all[0].tone,'error');
 assert.equal(all[0].orders.length,1);
 assert.match(all[0].detail,/Bs 350,5/);
 assert.match(all.find(a=>a.key==='low').detail,/Blusa M \(6\)/);
 const seller=alertItems(alerts,{canManage:false});
 assert.ok(!seller.some(a=>a.key==='payments'||a.key==='links'),'el vendedor no ve avisos de administración');
 assert.ok(seller.filter(a=>a.key==='low'||a.key==='out').every(a=>a.tab==='home'));
 assert.deepEqual(alertItems(null),[]);
 assert.deepEqual(alertItems({overdue:{count:0},low_stock:[]}),[]);
});

test('interfaz: alertas en el Resumen, frecuencia e historial en Clientes',()=>{
 assert.match(section('Dashboard'),/<AlertsPanel version=/);
 assert.match(section('AlertsPanel'),/if\(!visible\.length&&!hidden\.length\)return null;/);
 const clients=section('ClientPanel');
 assert.match(clients,/loadCustomerInsights\(\)/);
 assert.match(clients,/className="ev-segment-filter" role="group"/);
 assert.match(clients,/<CustomerHistory customer=\{c\} insight=\{insight\} onOpenOrder=\{onOpenOrder\}\/>/);
 assert.match(section('CustomerHistory'),/loadCustomerHistory\(customer\.id\)/);
 const api=read('web/lib/api.js');
 assert.match(api,/rpc\('get_evalia_customer_insights'\)/);
 assert.match(api,/rpc\('get_evalia_alerts'\)/);
 assert.match(api,/\['PGRST202','42883'\]\.includes\(error\?\.code\)/);
});

test('rendimiento: panel progresivo con esqueletos y Speed Insights apagado por defecto',async()=>{
 const authorize=page.slice(page.indexOf('const authorize=useCallback'),page.indexOf('useEffect(()=>{',page.indexOf('const authorize=useCallback')));
 assert.doesNotMatch(authorize,/await refresh\(\)/,'el acceso autorizado no espera la carga completa');
 assert.match(authorize,/refresh\(\)\.catch\(\(\)=>\{if\(authorizedUser\.current===identity\)setError/);
 assert.match(page,/<WorkspaceSkeleton\/>/);
 assert.doesNotMatch(page,/'Cargando productos y registros…'<\/div>/);
 assert.match(section('WorkspaceSkeleton'),/role="status"/);
 const layout=read('web/app/layout.jsx');
 assert.match(layout,/<body>\{children\}<EvaliaSpeedInsights\/><\/body>/);
 const si=read('web/app/speed-insights.jsx');
 assert.match(si,/process\.env\.NEXT_PUBLIC_EVALIA_SPEED_INSIGHTS!=='1'\)return null/);
 assert.match(read('web/package.json'),/"@vercel\/speed-insights": "2\.1\.0"/);
 assert.match(read('web/app/visual-symmetry.css'),/prefers-reduced-motion:reduce/);
});

test('Speed Insights no envía enlaces personales ni parámetros',async()=>{
 const {sanitizeVitalsUrl}=await import('../web/lib/vitals-url.js');
 assert.equal(sanitizeVitalsUrl('https://evalia-nine.vercel.app/c/abc123'),null);
 assert.equal(sanitizeVitalsUrl('https://evalia-nine.vercel.app/p/abc123'),null);
 assert.equal(sanitizeVitalsUrl('https://evalia-nine.vercel.app/catalogo?x=1#y'),'https://evalia-nine.vercel.app/catalogo');
 assert.equal(sanitizeVitalsUrl('no es url'),null);
});

test('números de Bolivia con o sin +591 se reconocen como el mismo',async()=>{
 const {displayWhatsApp,duplicatePhoneIds,matchingCustomers}=await import('../web/lib/customer-duplicates.js');
 assert.equal(displayWhatsApp('68780744'),'+591 68780744');
 assert.equal(displayWhatsApp('59168780744'),'+591 68780744');
 assert.equal(displayWhatsApp('+591 6878-0744'),'+591 68780744');
 assert.equal(displayWhatsApp('0059173439297'),'+591 73439297');
 assert.equal(displayWhatsApp('5491122334455'),'+5491122334455');
 const customers=[{id:'a',whatsapp:'59168780744'},{id:'b',whatsapp:'68780744'},{id:'c',whatsapp:'73439297'}];
 assert.deepEqual([...duplicatePhoneIds(customers)].sort(),['a','b']);
 assert.deepEqual(matchingCustomers(customers,'68780744').map(c=>c.id),['a','b']);
 assert.deepEqual(matchingCustomers(customers,'+591 73439297').map(c=>c.id),['c']);
 const links=section('LinkRequests');
 assert.match(links,/matchingCustomers\(customers,r\.whatsapp\)/);
 assert.match(links,/displayWhatsApp\(r\.whatsapp\)/);
 assert.match(section('ClientPanel'),/duplicatePhoneIds\(data\.customers\)/);
});

test('avisos atendidos: se ocultan hasta que aparezca algo nuevo',async()=>{
 const {splitDismissed}=await import('../web/lib/customer-insights.js');
 const out=ids=>({key:'out',fingerprint:ids.join(',')});
 const pay=n=>({key:'payments',fingerprint:'n'+n});
 const d=new Map([['out','a,b'],['payments','n3'],['links','n1']]);
 let r=splitDismissed([out(['a','b']),pay(3)],d);
 assert.deepEqual(r.hidden.map(i=>i.key),['out','payments']);
 assert.deepEqual(r.stale,['links'],'un aviso que ya no existe borra su marca');
 r=splitDismissed([out(['b']),pay(2)],d);
 assert.equal(r.visible.length,0,'mejorar no vuelve a mostrar');
 assert.deepEqual(r.shrink,[['out','b'],['payments','n2']]);
 r=splitDismissed([out(['a','b','c']),pay(4)],d);
 assert.deepEqual(r.visible.map(i=>i.key),['out','payments'],'otro agotado o más pagos vuelven a avisar');
 // Tras reponer «a» la marca queda en «b»: si «a» se agota de nuevo, avisa.
 r=splitDismissed([out(['a','b'])],new Map([['out','b']]));
 assert.deepEqual(r.visible.map(i=>i.key),['out']);
 assert.deepEqual(splitDismissed([out(['a'])],null).visible.length,1);
 const sql=read('supabase/migrations/20261201130000_alertas_atendidas.sql');
 assert.match(sql,/using \(user_id=\(select auth\.uid\(\)\) and \(select public\.is_evalia_staff\(\)\)\)/);
 assert.match(sql,/'out_of_stock_models',v_out/);
 assert.doesNotMatch(sql,/security definer/);
 assert.match(section('AlertsPanel'),/✓ Atendido/);
});
