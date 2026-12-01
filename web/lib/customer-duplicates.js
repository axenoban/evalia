// Comparación conservadora: solo se equipara prefijo boliviano si queda un teléfono de 8 dígitos.
export function normalizedWhatsApp(value){
 const digits=String(value??'').replace(/[^0-9]/g,'');
 if(digits.length===13&&digits.startsWith('00591'))return digits.slice(5);
 if(digits.length===11&&digits.startsWith('591'))return digits.slice(3);
 return digits;
}
export function matchingCustomers(customers,phone,excludeId=null){
 const key=normalizedWhatsApp(phone);
 if(!key)return [];
 return customers.filter(c=>c.id!==excludeId&&normalizedWhatsApp(c.whatsapp)===key);
}
// Número para mostrar: los celulares bolivianos (8 dígitos que empiezan en 6 o 7) se ven siempre con +591,
// estén guardados con o sin código de país. Otros números se muestran tal cual, con «+».
export function displayWhatsApp(value){
 const key=normalizedWhatsApp(value);
 if(/^[67]\d{7}$/.test(key))return '+591 '+key;
 return key?'+'+key:String(value??'');
}
// Fichas que comparten el mismo número (con o sin +591): ids repetidos para avisar posibles duplicados.
export function duplicatePhoneIds(customers){
 const groups=new Map();
 for(const c of customers){const key=normalizedWhatsApp(c.whatsapp);if(!key)continue;groups.set(key,[...(groups.get(key)||[]),c.id]);}
 return new Set([...groups.values()].filter(ids=>ids.length>1).flat());
}
