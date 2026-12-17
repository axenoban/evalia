// Medio de pago de cada cobro. Fue obligatorio del 15-12-2026 al 17-12-2026 y ahora es opcional (UX-2, D1);
// los cobros sin medio quedan «sin dato» y los comprobantes del cliente cuentan como QR/transferencia.
export const PAYMENT_METHOD_OPTIONS=[['cash','Efectivo'],['qr','QR'],['transfer','Transferencia']];
const LABELS={cash:'Efectivo',qr:'QR',transfer:'Transferencia',unknown:'Sin dato'};

// Igual que evalia_security.payment_method_of en la base.
export function paymentMethodOf(payment){
 if(payment?.method&&LABELS[payment.method])return payment.method;
 return payment?.origin==='client'?'qr':'unknown';
}
export function paymentMethodLabel(value){
 const key=typeof value==='string'?value:paymentMethodOf(value);
 if(typeof value!=='string'&&key==='qr'&&!value?.method)return 'QR / transferencia (cliente)';
 return LABELS[key]||LABELS.unknown;
}
