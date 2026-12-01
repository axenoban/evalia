import {DM_Sans,Manrope} from 'next/font/google';
import './globals.css';
import './dashboard.css';
import './product-registration.css';
import './booking.css';
import './orders.css';
import './toasts.css';
import './brand.css';
import './record-list-controls.css';
import './product-catalog.css';
import './confirmation-dialog.css';
import './owner-stats.css';
import './visual-symmetry.css';

// Rendimiento (guía, punto 29): fuentes servidas desde el propio dominio, sin la cadena de peticiones a Google.
// Son fuentes variables: un archivo por familia cubre todos los grosores usados (400–900) y next/font
// genera una fuente de respaldo con métricas ajustadas para que el texto no salte al cargar.
const dmSans=DM_Sans({subsets:['latin'],display:'swap',variable:'--font-dm-sans'});
const manrope=Manrope({subsets:['latin'],display:'swap',variable:'--font-manrope'});

export const metadata={title:'EVALIA · Gestión comercial',description:'Panel operativo de catálogo, clientes y pedidos confirmados.'};
export default function RootLayout({children}){return <html lang="es" className={dmSans.variable+' '+manrope.variable}><body>{children}</body></html>;}
