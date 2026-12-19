// Accesos por usuario (19-12-2026, aprobado por el propietario con la maqueta de Finanzas).
// Espejo de evalia_security.role_permissions/normalize_permissions: el SERVIDOR decide cada acción (evalia_can);
// la interfaz solo oculta lo que el servidor rechazaría. El propietario siempre tiene todo y no se puede editar.

// [clave, nombre, descripción]. El orden es el de la maqueta aprobada y el de la plantilla del propietario.
export const ACCESS_SECTIONS=Object.freeze([
 ['resumen','Resumen','Avisos del día, stock y pedidos recientes.'],
 ['productos','Productos','Catálogo y stock. Sin costos.'],
 ['nuevo','Nuevo pedido','Registrar pedidos y clientes nuevos.'],
 ['pedidos','Pedidos','Ver, preparar e informar pagos de pedidos.'],
 ['pagos','Pagos','Ver comprobantes y el resumen del día.'],
 ['clientes','Clientes','Datos e historial de clientes.'],
 ['stats','Estadísticas','Ventas por talla, ritmo de venta y exportación.'],
 ['fin','Finanzas','Costos por talla, cortes y gastos. El mes y los socios son solo del propietario.']
].map(Object.freeze));
// [clave, nombre, descripción, grupo]. «Registrar conteo» incluye el cierre del día (dinero cobrado en la feria).
export const ACCESS_ACTIONS=Object.freeze([
 ['conteo','Registrar conteo y cierre del día','Anota cuántas prendas quedan y el dinero cobrado en la feria.','v'],
 ['aprobar','Aprobar pagos y entregas','Confirmar que el dinero llegó, cobro rápido, entregas y completar.','v'],
 ['anular','Editar y anular pedidos','Cambiar modelos o entrega de un pedido, anularlo o archivarlo.','v'],
 ['editarcli','Editar clientes y enlaces','Corregir fichas de clientes y enviar enlaces privados.','v'],
 ['editarprod','Editar productos y stock','Crear modelos, cambiar precios, fotos, colores y stock.','v'],
 ['vercostos','Ver costos y margen','Costo por docena y margen de cada talla.','c'],
 ['fichas','Editar fichas y compras de tela','Cambiar consumos, insumos y precio de la tela. Incluye «Ver costos».','c'],
 ['gastos','Registrar gastos','Anotar gastos del negocio (luz, ayudante, feria…). Los totales del mes los ve solo el propietario.','c']
].map(Object.freeze));
export const ACCESS_GROUPS=Object.freeze([['v','Pedidos, pagos y productos'],['c','Costos y gastos']]);
export const ACCESS_KEYS=Object.freeze([...ACCESS_SECTIONS,...ACCESS_ACTIONS].map(([key])=>key));
const SECTION_KEYS=new Set(ACCESS_SECTIONS.map(([key])=>key));
export const ACCESS_LABELS=Object.freeze(Object.fromEntries([...ACCESS_SECTIONS,...ACCESS_ACTIONS].map(([key,label])=>[key,label])));
export const ACCESS_TEMPLATES=Object.freeze({
 operator:Object.freeze(['resumen','productos','nuevo','pedidos','pagos','clientes','conteo','aprobar','anular','editarcli','editarprod']),
 seller:Object.freeze(['resumen','nuevo','pedidos','clientes'])
});
export const TEMPLATE_NAMES=Object.freeze({operator:'Administrador',seller:'Vendedor'});
// Cada acción incluye la sección donde se hace (igual que el servidor).
const IMPLIES=Object.freeze({conteo:['productos'],editarprod:['productos'],aprobar:['pedidos','pagos'],anular:['pedidos'],
 editarcli:['clientes'],fichas:['vercostos','fin'],vercostos:['fin'],gastos:['fin']});

export function rolePermissions(role){
 if(role==='owner')return [...ACCESS_KEYS];
 return [...(ACCESS_TEMPLATES[role]??[])];
}
// Devuelve las claves conocidas, con sus implicaciones, en el orden canónico.
export function normalizePermissions(list){
 const chosen=new Set((list??[]).filter(key=>ACCESS_KEYS.includes(key)));
 for(const key of [...chosen])for(const implied of IMPLIES[key]??[])chosen.add(implied);
 return ACCESS_KEYS.filter(key=>chosen.has(key));
}
// Encender una clave suma lo que incluye; apagarla quita también las acciones que la necesitan.
export function toggleAccess(list,key,on){
 if(on)return normalizePermissions([...(list??[]),key]);
 const removed=new Set([key]);
 let grew=true;
 while(grew){grew=false;for(const [action,implied] of Object.entries(IMPLIES))if(!removed.has(action)&&implied.some(k=>removed.has(k))){removed.add(action);grew=true;}}
 return normalizePermissions((list??[]).filter(k=>!removed.has(k)));
}
// Predeterminado de los paneles cuando no reciben permisos (pruebas y vistas antiguas): el servidor sigue validando.
export const allowAll=()=>true;
export const hasSection=list=>(list??[]).some(key=>SECTION_KEYS.has(key));
const sameSet=(a,b)=>a.length===b.length&&a.every(key=>b.includes(key));
// Plantilla que coincide exactamente con la lista (o '' si es personalizada).
export function templateOf(list){
 const normalized=normalizePermissions(list);
 return Object.keys(ACCESS_TEMPLATES).find(role=>sameSet(normalizePermissions(ACCESS_TEMPLATES[role]),normalized))??'';
}
// Acceso de la sesión: {role, owner, permissions, can(key)}. Sin datos válidos no permite nada.
export function sessionAccess(raw){
 const role=['owner','operator','seller'].includes(raw?.role)?raw.role:null;
 const permissions=role==='owner'?rolePermissions('owner'):role?normalizePermissions(Array.isArray(raw?.permissions)?raw.permissions:rolePermissions(role)):[];
 const set=new Set(permissions);
 return Object.freeze({role,owner:role==='owner',permissions,custom:Boolean(raw?.custom),can:key=>role==='owner'||set.has(key)});
}
// Lista de cambios para confirmar: [{key, on, label}] en el orden canónico.
export function accessChanges(before,after){
 const was=new Set(normalizePermissions(before)),now=new Set(normalizePermissions(after));
 return ACCESS_KEYS.filter(key=>was.has(key)!==now.has(key)).map(key=>({key,on:now.has(key),
  label:(SECTION_KEYS.has(key)?'Ve ':'')+ACCESS_LABELS[key]}));
}
// Menú del panel por permisos: [pestaña, nombre, sección que la habilita].
export const WORKSPACE_MENU=Object.freeze([
 ['home','Resumen','resumen'],
 ['catalog','Productos','productos'],
 ['booking','Nuevo pedido','nuevo'],
 ['orders','Pedidos','pedidos'],
 ['payments','Pagos','pagos'],
 ['customers','Clientes','clientes'],
 ['stats','Estadísticas','stats'],
 ['finance','Finanzas','fin'],
 ['security','Usuarios','owner']
].map(Object.freeze));
export function workspaceMenu(access){
 return WORKSPACE_MENU.filter(([,,key])=>key==='owner'?access.owner:access.can(key)).map(([id,label])=>[id,label]);
}
