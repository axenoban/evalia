'use client';
import {SpeedInsights} from '@vercel/speed-insights/next';
import {sanitizeVitalsUrl} from '../lib/vitals-url.js';
// Métricas reales de velocidad (Vercel Speed Insights). Desactivado salvo NEXT_PUBLIC_EVALIA_SPEED_INSIGHTS=1:
// el propietario decide activarlo en Vercel. Nunca se envían rutas con enlaces personales ni parámetros.
export default function EvaliaSpeedInsights(){
 if(process.env.NEXT_PUBLIC_EVALIA_SPEED_INSIGHTS!=='1')return null;
 return <SpeedInsights beforeSend={event=>{const url=sanitizeVitalsUrl(event.url);return url?{...event,url}:null;}}/>;
}
