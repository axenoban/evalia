// Speed Insights: nunca se envían rutas con enlaces personales (/c/, /p/) ni parámetros de la dirección.
export function sanitizeVitalsUrl(url){
 try{
  const u=new URL(url);
  if(/^\/(c|p)\//.test(u.pathname))return null;
  u.search='';u.hash='';
  return u.toString();
 }catch{return null;}
}
