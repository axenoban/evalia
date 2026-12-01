import {getServiceDb,signCatalogPhotos} from '../../lib/server-private.js';
import {BrandMark} from '../brand.jsx';
import CatalogGrid from './catalog-grid.jsx';
import CatalogCta from './catalog-cta.jsx';
import LinkRequestForm from './link-request-form.jsx';
import './storefront.css';

// Paquete 3 (guía, puntos 20/01): el catálogo es igual para todos, así que se guarda en la CDN y se regenera
// como máximo cada 60 s (decisión del propietario: «Disponible/Agotado» puede tardar hasta 1 minuto).
// El pedido del cliente siempre valida el stock real al confirmar. Las fotos se firman por 1 h.
export const revalidate=60;
export const runtime='nodejs';
export const metadata={title:'Catálogo · EVALIA',description:'Catálogo mayorista de EVALIA: modelos, tallas, colores y precios por docena.'};

// Número de WhatsApp de la tienda (opcional, configurable en Vercel): solo dígitos con código de país.
function storeWhatsApp(){const n=String(process.env.NEXT_PUBLIC_EVALIA_WHATSAPP||'').replace(/\D/g,'');return n.length>=8&&n.length<=15?n:null;}

export default async function PublicCatalog(){
 let items=[],failed=false;
 try{
  const db=getServiceDb();
  const {data,error}=await db.rpc('get_evalia_public_catalog');
  if(error)throw error;
  items=await signCatalogPhotos(db,data||[]);
 }catch(e){
  // En funcionamiento, un error al regenerar conserva la última versión buena en la CDN (no se cachea un
  // «no disponible»). Durante el build (p. ej. una vista previa sin clave de servidor) se muestra el aviso.
  if(process.env.NEXT_PHASE!=='phase-production-build')throw e;
  failed=true;
 }
 return <main className="ev-store"><div className="ev-store-wrap">
  <header className="ev-store-head">
   <div className="ev-store-brand"><BrandMark/><div><b>EVALIA</b><small>DESTACA EN CADA DETALLE</small></div></div>
   <CatalogCta whatsapp={storeWhatsApp()}/>
  </header>
  <section className="ev-store-intro">
   <h1>Catálogo mayorista</h1>
   <p>Precios por docena. Pedido mínimo por modelo: una docena surtida o media docena (6 colores distintos). Para pedir necesitas tu enlace personal, que EVALIA envía por WhatsApp a clientes registrados.</p>
   <LinkRequestForm/>
  </section>
  {failed?<p className="ev-store-empty">El catálogo no está disponible en este momento. Intenta nuevamente en unos minutos.</p>:<CatalogGrid items={items}/>}
 </div></main>;
}
