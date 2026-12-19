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
import './operacion-diaria.css';
import './stock-now.css';
import './ux-refresh.css';
import './ux-3.css';
import './finanzas.css';
import EvaliaSpeedInsights from './speed-insights.jsx';

// Rendimiento (guía, punto 29): fuentes servidas desde el propio dominio, sin la cadena de peticiones a Google.
// Son fuentes variables: un archivo por familia cubre todos los grosores usados (400–900) y next/font
// genera una fuente de respaldo con métricas ajustadas para que el texto no salte al cargar.
const dmSans=DM_Sans({subsets:['latin'],display:'swap',variable:'--font-dm-sans'});
const manrope=Manrope({subsets:['latin'],display:'swap',variable:'--font-manrope'});

export const metadata={title:'EVALIA · Gestión comercial',description:'Panel operativo de catálogo, clientes y pedidos confirmados.'};
// Antes de pintar: si hay una sesión guardada de Supabase (o un enlace de recuperación), el inicio muestra
// «Verificando…»; si no, muestra el formulario de ingreso sin esperar a que cargue la aplicación.
const BOOT_SESSION="try{if(Object.keys(localStorage).some(function(k){return /^sb-.+-auth-token$/.test(k)})||/access_token|type=recovery/.test(location.hash))document.documentElement.classList.add('ev-has-session')}catch(e){}";
export default function RootLayout({children}){return <html lang="es" className={dmSans.variable+' '+manrope.variable} suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:BOOT_SESSION}}/></head><body>{children}<EvaliaSpeedInsights/></body></html>;}
