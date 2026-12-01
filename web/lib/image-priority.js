// Rendimiento (guía, punto 15): las fotos que se ven al abrir la página cargan de inmediato y las dos
// primeras con prioridad alta (son el contenido principal, LCP); el resto espera a que el usuario baje.
// En celular la grilla muestra 2 columnas, así que las 4 primeras quedan visibles sin desplazarse.
export const EAGER_PHOTOS=4,PRIORITY_PHOTOS=2;
export function photoLoading(index){
 return index<EAGER_PHOTOS
  ?{loading:'eager',fetchPriority:index<PRIORITY_PHOTOS?'high':'auto',decoding:'async'}
  :{loading:'lazy',fetchPriority:'low',decoding:'async'};
}
