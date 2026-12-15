// Código del panel administrativo para las pruebas de contrato de interfaz.
// El panel se dividió en módulos por sección (antes era un solo web/app/page.jsx). Las pruebas leen todos los
// módulos juntos, en el orden en que estaban dentro del archivo original, para que cada búsqueda por componente
// («function Orders(», etc.) siga encontrando el mismo código. Si se agrega un módulo del panel, se suma aquí.
import {readFileSync} from 'node:fs';
export const WORKSPACE_MODULES=[
 'web/app/ui-common.jsx',
 'web/app/stock-now.jsx',
 'web/app/dashboard-panel.jsx',
 'web/app/day-summary.jsx',
 'web/app/catalog-rename.jsx',
 'web/app/catalog-panel.jsx',
 'web/app/stock-tools.jsx',
 'web/app/catalog-share.jsx',
 'web/app/clients-panel.jsx',
 'web/app/order-parts.jsx',
 'web/app/booking-panel.jsx',
 'web/app/payments-panel.jsx',
 'web/app/order-board-panel.jsx',
 'web/app/orders-panel.jsx',
 'web/app/global-search.jsx',
 'web/app/page.jsx'
];
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
export function workspaceSource(){return WORKSPACE_MODULES.map(read).join('\n');}
// Código exacto de un componente: desde «function Nombre(» hasta la siguiente declaración de nivel superior
// (otra función, la lista de exportaciones o el inicio del módulo siguiente). Falla si el componente no existe.
const BOUNDARIES=['\nfunction ','\nexport ','\nconst ',"\n'use client'"];
export function componentSource(name,source=workspaceSource()){
 const start=source.indexOf('function '+name+'(');
 if(start<0)throw Error('No existe el componente '+name);
 const ends=BOUNDARIES.map(b=>source.indexOf(b,start+10)).filter(i=>i>start);
 return source.slice(start,ends.length?Math.min(...ends):source.length);
}
// Varios componentes contiguos del archivo original, en el mismo orden.
export function componentsSource(...names){const source=workspaceSource();return names.map(n=>componentSource(n,source)).join('\n');}
