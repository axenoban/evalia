// Monograma vectorizado a partir de la referencia circular aportada por EVALIA.
export const EVALIA_MONOGRAM_PATH="M138 138H257L267 169C246 148 224 140 185 140C176 140 173 147 173 159V232H211C223 232 232 226 238 215V251C229 240 222 234 206 234H173V303C173 315 176 322 184 322H210C233 320 254 307 273 288L265 310L303 398L361 252C368 239 356 234 350 233V232H391V233C376 237 370 247 363 263L295 436L247 324H138V323C148 319 151 312 151 304V159C151 148 147 142 138 139Z M297 200C300 224 306 231 331 234C306 237 300 244 297 267C294 244 288 237 263 234C288 231 294 224 297 200Z";
export const EVALIA_MONOGRAM_COLOR="#451E3B";
export function BrandMark({className='brand-icon',variant='color'}){
 return <svg className={className} viewBox="0 0 512 512" aria-hidden="true" focusable="false">
  <circle cx="256" cy="256" r="245" fill={variant==='black'?'#000':EVALIA_MONOGRAM_COLOR}/>
  <path d={EVALIA_MONOGRAM_PATH} fill="#fff"/>
 </svg>;
}
const icons={
 home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 catalog:'M12 3 3 7.5 12 12 21 7.5 12 3Z M3 7.5V17L12 21 21 17V7.5 M12 12v9',
 booking:'M12 5v14 M5 12h14',
 orders:'M7 3h10l3 4v14H4V7z M4 7h16 M8 12h8 M8 16h5',
 payments:'M3 6h18v12H3z M3 10h18 M7 15h4',
 customers:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M4 21v-2a8 8 0 0 1 16 0v2',
 security:'M12 3 4 6v6c0 4 3 7 8 9 5-2 8-5 8-9V6z M9 12l2 2 4-4',
 pending:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M12 7v5l3 2',
 stats:'M4 20V10 M10 20V4 M16 20v-7 M22 20H2',
 more:'M4.5 12a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0Z M10.5 12a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0Z M16.5 12a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0Z',
 // Iconos de línea para encabezados, filtros y acciones (UX-1, 17-12-2026): reemplazan emojis decorativos.
 filter:'M3 5h18 M6 12h12 M10 19h4',
 close:'M6 6l12 12 M18 6 6 18',
 refresh:'M20 11a8 8 0 1 0-2.3 5.7 M20 4v7h-7',
 logout:'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3 M10 17l-5-5 5-5 M5 12h11',
 check:'M5 12.5l4.5 4.5L19 7.5',
 chevron:'M9 6l6 6-6 6',
 calendar:'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
 rows:'M4 6h16 M4 12h16 M4 18h16',
 status:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
 size:'M3 12V4h8l10 10-8 8z M7 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0Z',
 arrival:'M12 3v10 M8 9l4 4 4-4 M4 15v5h16v-5',
 store:'M4 9l1.5-5h13L20 9 M4 9h16v11H4z M10 20v-5h4v5',
 bell:'M6 16v-5a6 6 0 1 1 12 0v5l2 2H4z M10 21a2 2 0 0 0 4 0',
 receipt:'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6',
 clipboard:'M9 3h6v3H9z M7 4.5H5V21h14V4.5h-2 M9 13l2 2 4-4',
 truck:'M3 6h11v10H3z M14 10h4l3 3v3h-7 M5 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z M15 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
 link:'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
 inbox:'M4 13l2-8h12l2 8 M4 13v6h16v-6 M4 13h5l1 2h4l1-2h5',
 count:'M5 3h14v18H5z M8 7h8 M8 12h2 M12 12h2 M8 16h2 M12 16h2 M16 12v4',
 // Finanzas y accesos (19-12-2026).
 finance:'M3 7h15a3 3 0 0 1 3 3v9H3z M3 7l12-4v4 M16 13h2',
 key:'M14.5 4a5 5 0 1 1-4.6 7H8v3H5v3H3v-5l6.9-6.9A5 5 0 0 1 14.5 4Z M15 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0Z'
};
const legacy={'▧':'catalog','▤':'orders','⌑':'pending','▣':'payments','♧':'catalog'};
export function UiIcon({name,className=''}){
 return <svg className={'ev-ui-icon'+(className?' '+className:'')} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={icons[legacy[name]||name]||icons.home}/></svg>;
}
