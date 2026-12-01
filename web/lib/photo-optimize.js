// Rendimiento (guía, punto 02): fotos livianas para clientes en celular, sin servicios de pago.
// - Al subir: la foto se redimensiona en el navegador (lado mayor ≤ 1600 px, WebP) y se crea una miniatura
//   (≤ 600 px) en thumbs/. Catálogo, portal y tarjetas usan la miniatura; la foto completa queda para ampliar.
// - Sin miniatura (fotos anteriores o falla al crearla) se usa la original: nunca se rompe la vista.
export const PHOTO_MAX=1600,THUMB_MAX=600,PHOTO_QUALITY=0.82,THUMB_QUALITY=0.78;
const MODEL_PATH=/^models\/([A-Za-z0-9_-]+)\.(jpg|jpeg|png|webp)$/;

export function fitWithin(width,height,max){
 const w=Number(width),h=Number(height);
 if(!(w>0&&h>0))return null;
 const scale=Math.min(1,max/Math.max(w,h));
 return {width:Math.max(1,Math.round(w*scale)),height:Math.max(1,Math.round(h*scale))};
}
// models/<id>-<hash>.<ext> → thumbs/<id>-<hash>.webp (convención: no requiere columnas nuevas).
export function thumbPathFor(path){
 const m=MODEL_PATH.exec(String(path??''));
 return m?'thumbs/'+m[1]+'.webp':null;
}

async function encode(source,max,quality){
 const bitmap=await createImageBitmap(source,{imageOrientation:'from-image'});
 try{
  const size=fitWithin(bitmap.width,bitmap.height,max);
  if(!size)throw Error('Imagen sin dimensiones');
  const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;
  const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(bitmap,0,0,size.width,size.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));
  if(!blob||blob.type!=='image/webp')throw Error('El navegador no generó WebP');
  return {blob,size,original:{width:bitmap.width,height:bitmap.height}};
 }finally{bitmap.close?.();}
}
// Devuelve la foto optimizada como File WebP; si no conviene (ya es pequeña y liviana) o el navegador
// no puede procesarla, devuelve el archivo original sin cambios.
export async function optimizePhoto(file){
 try{
  const {blob,original}=await encode(file,PHOTO_MAX,PHOTO_QUALITY);
  const resized=Math.max(original.width,original.height)>PHOTO_MAX;
  if(!resized&&blob.size>=file.size)return file;
  return new File([blob],String(file.name||'foto').replace(/\.[^.]+$/,'')+'.webp',{type:'image/webp'});
 }catch{return file;}
}
export async function makeThumbnail(source){
 const {blob}=await encode(source,THUMB_MAX,THUMB_QUALITY);
 return blob;
}
