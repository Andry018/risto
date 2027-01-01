import { memo } from 'react';
import { disegnaPizza, type Pezzo } from '../../lib/pizzaDisegno';

function Forma({ p: { forma, c, c2 } }: { p: Pezzo }) {
  switch (forma) {
    case 'macchia': return <><path d="M-13-3C-13-11-4-12 2-11S14-7 13 1 6 12-1 11-13 6-13-3Z" fill={c2} /><path d="M-11-4C-11-10-3-11 2-10S12-6 11 0 5 9-1 8.5-11 4-11-4Z" fill={c} /></>;
    case 'disco': return <><circle r="8.5" fill={c} /><circle r="6.3" cx="-.5" cy="-.6" fill={c2} /></>;
    case 'anello': return <><circle r="4.8" fill="none" stroke={c} strokeWidth="3.8" /><path d="M-4.6-2.6A5.3 5.3 0 0 1-.5-5.4" fill="none" stroke={c2} strokeWidth="1.3" strokeLinecap="round" /></>;
    case 'fetta': return <><path d="M-14-2C-9-10-4-3 1-8S13-7 14-1 7 3 3 7-6 4-10 7-17 4-14-2Z" fill={c} /><path d="M-11 0C-7-5-3 1 2-4S9-4 11-1" fill="none" stroke={c2} strokeWidth="2.4" strokeLinecap="round" /></>;
    case 'foglia': return <><path d="M-13 1C-8-7-4-3-2-7 2-5 5-7 7-4 10-3 12-1 14 0 11 2 9 4 6 3 4 7 0 4-3 6-6 3-10 4-13 1Z" fill={c} /><path d="M-12 1 10 0" stroke={c2} strokeWidth="1.3" strokeLinecap="round" /></>;
    case 'fungo': return <><path d="M-10 1C-11-8-4-11 0-11S11-8 10 1C7 3 4 2 3 2L4 10C2 12-2 12-4 10L-3 2C-4 2-7 3-10 1Z" fill={c} /><path d="M-7.5-.5C-7.5-6-3-8.5 0-8.500S7.5-6 7.5-.5L1.6 0 2 8.500H-2L-1.6 0Z" fill={c2} /></>;
    case 'bastoncino': return <><rect x="-10" y="-2.6" width="20" height="5.2" rx="2" fill={c2} /><rect x="-10" y="-2.6" width="20" height="3.2" rx="1.6" fill={c} /></>;
    case 'briciole': return <><circle cx="-4" cy="2" r="4" fill={c} /><circle cx="4" cy="3.5" r="3.2" fill={c} /><circle cx="1" cy="-4" r="3.7" fill={c} /><circle cx=".3" cy="-5" r="1.7" fill={c2} /><circle cx="-5" cy="1" r="1.6" fill={c2} /></>;
    case 'arco': return <><path d="M-9 4A9.5 9.5 0 0 1 9 4" fill="none" stroke={c} strokeWidth="2.4" strokeLinecap="round" /><path d="M-5 5A5.5 5.5 0 0 1 5 5" fill="none" stroke={c2} strokeWidth="2.2" strokeLinecap="round" /></>;
    case 'scaglia': return <><path d="M-10 2-5-6 6-5 11 1 3 6Z" fill={c2} /><path d="M-9 1-4.5-6 6-5 9 0 2 3.500Z" fill={c} /></>;
    case 'ciuffo': return <><path d="M-2 0H3L2 10H-2Z" fill={c2} /><circle cx="-5" cy="-1" r="5" fill={c} /><circle cx="5" cy="-1" r="5" fill={c} /><circle cy="-6" r="5.6" fill={c} /><circle cx="-1.5" cy="-7" r="1.8" fill={c2} /></>;
    case 'spicchio': return <><path d="M-10 5C-9-7 9-7 10 5 5 9-5 9-10 5Z" fill={c} /><path d="M-6 4C-5-3 5-3 6 4" fill={c2} /></>;
    case 'filetto': return <><path d="M-14 0C-7-6 6-5 14-1 7 4-7 5-14 0Z" fill={c} /><path d="M-10 0C-4-2 4-2 9-1" stroke={c2} strokeWidth="1.4" fill="none" strokeLinecap="round" /></>;
  }
}

/** Bruciature del cornicione, sempre agli stessi angoli */
const BRUCIATURE = [[12, 7, 4], [47, 5, 3], [88, 9, 4.5], [131, 4, 3], [163, 7, 4], [205, 6, 3.5], [246, 9, 4], [290, 5, 3], [328, 7, 4.5]];

/** La pizza disegnata con i suoi ingredienti. È un'illustrazione: il nome e gli ingredienti scritti restano accanto. */
export const PizzaDisegnata = memo(function PizzaDisegnata({ nome, ingredienti, className }: { nome: string; ingredienti: string[]; className?: string }) {
  const { base, pezzi } = disegnaPizza(nome, ingredienti);
  return (
    <svg viewBox="-102 -102 204 208" aria-hidden className={className}>
      <ellipse cx="3" cy="8" rx="97" ry="96" fill="#000" opacity=".2" />
      <path d="M0-98C28-99 54-90 72-69S99-26 97 4 86 58 64 76 22 98-6 97-60 88-78 62-99 20-97-8-84-61-62-77-26-97 0-98Z" fill="#c67f35" />
      <path d="M0-96C27-97 52-88 70-67S95-26 94 1 82 54 61 71 21 92-6 91-58 83-75 58-95 18-94-9-82-60-60-75-26-95 0-96Z" fill="#e5a957" />
      {BRUCIATURE.map(([a, rx, ry]) => <ellipse key={a} transform={`rotate(${a}) translate(88 0) rotate(90)`} rx={rx} ry={ry} fill="#8a4a1c" opacity=".55" />)}
      <circle r="81" fill="#a8602a" opacity=".45" />
      <circle r="79" fill={base} />
      {pezzi.map((p, i) => <g key={i} transform={`translate(${p.x} ${p.y}) rotate(${p.giro}) scale(${p.scala})`}><Forma p={p} /></g>)}
    </svg>
  );
});

function coloreBevanda(nome: string): string {
  const colori: [RegExp, string][] = [
    [/cola|chinotto|pepsi/i, '#4a1d12'], [/fanta|aranciata|aperol|spritz/i, '#f2811d'], [/sprite|gassosa|tonica|lemon|limonata/i, '#dcebd2'],
    [/t(h)?[eèé]\b.*pesca|pesca/i, '#d98a3d'], [/\bt(h)?[eèé]\b/i, '#c9822b'], [/acqua/i, '#a9d8ea'],
    [/ross[oa]|aglianico|primitivo|piedirosso|taurasi/i, '#7d1630'], [/rosat/i, '#ec9a93'], [/bianc|falanghina|fiano|greco|prosecco/i, '#ecd983'],
  ];
  return colori.find(([re]) => re.test(nome))?.[1] ?? '#e9a825';
}

/** Un bicchiere (o una bottiglia) del colore della bevanda. */
export function BicchiereDisegnato({ gruppo, nome, className }: { gruppo: string; nome: string; className?: string }) {
  const c = coloreBevanda(gruppo.startsWith('Birr') && !/ross/i.test(nome) ? 'birra' : nome);
  const bollicine = /frizzante|cola|fanta|sprite|birra|prosecco/i.test(`${nome} ${gruppo.startsWith('Birr') ? 'birra' : ''}`);
  let disegno;
  if (gruppo.startsWith('Vini')) disegno = <>
    <path d="M17 6H47C50 24 46 38 32 38S14 24 17 6Z" fill="#fff" opacity=".75" /><path d="M16 17H48C48 29 43 35.5 32 35.500S16 29 16 17Z" fill={c} /><path d="M30.5 38H33.500V54C39 54.5 43 56 43 58H21C21 56 25 54.5 30.5 54Z" fill="#fff" opacity=".9" />
  </>;
  else if (gruppo === 'Birra alla spina') disegno = <>
    <path d="M45 24H53C57 24 58 27 58 31V42C58 47 55 49 51 49H45V44H50C52 44 53 43 53 41V32C53 30 52 29 50 29H45Z" fill="#fff" opacity=".9" /><path d="M13 16H46V54C46 57 44 58 42 58H17C15 58 13 57 13 54Z" fill={c} /><path d="M20 26V50M29.5 26V50M39 26V50" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".35" /><path d="M10 15C10 9 16 8 18 9 20 4 28 3 31 7 35 3 42 5 43 9 48 8 51 12 49 16 48 20 44 20 42 19 40 23 36 23 34 20 30 23 26 22 24 20 20 22 11 21 10 15Z" fill="#fffdf5" />
  </>;
  else if (gruppo === 'Acqua' || gruppo === 'Birre in bottiglia') disegno = <>
    <path d="M27 9H37V19C37 24 44 26 44 34V55C44 57 42.5 58 41 58H23C21.5 58 20 57 20 55V34C20 26 27 24 27 19Z" fill={gruppo === 'Acqua' ? c : /ross/i.test(nome) ? '#5b2414' : '#6b3d16'} /><rect x="26" y="4" width="12" height="6" rx="2" fill={gruppo === 'Acqua' ? '#2f7fa3' : '#f4e7c5'} /><rect x="20" y="35" width="24" height="13" fill="#fff" opacity=".92" /><path d="M25 41.500H39" stroke={gruppo === 'Acqua' ? '#2f7fa3' : '#b5301f'} strokeWidth="3" strokeLinecap="round" /><path d="M24 33C24 29 29 27 30 23" stroke="#fff" strokeWidth="2" strokeLinecap="round" fill="none" opacity=".5" />
  </>;
  else disegno = <>
    <path d="M38 20 43 3 51 1" stroke="#b5301f" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /><path d="M14 12H50L46 55C46 57 44 58 42 58H22C20 58 18 57 18 55Z" fill="#fff" opacity=".75" /><path d="M15.5 20H48.500L45 53C45 55 43.5 56 42 56H22C20.5 56 19 55 19 53Z" fill={c} /><g fill="#fff" opacity=".4"><rect x="21" y="22" width="11" height="11" rx="2.5" transform="rotate(-9 26 27)" /><rect x="33" y="25" width="10" height="10" rx="2.5" transform="rotate(13 38 30)" /></g>
  </>;
  return (
    <svg viewBox="0 0 64 62" aria-hidden className={className}>
      {disegno}
      {bollicine && <g fill="#fff" opacity=".65"><circle cx="27" cy={gruppo === 'Birre in bottiglia' ? 53 : 29} r="1.4" /><circle cx="35" cy={gruppo === 'Birre in bottiglia' ? 54 : gruppo.startsWith('Vini') ? 25 : 42} r="1.7" />{!gruppo.startsWith('Vini') && <circle cx="30" cy="51" r="1.5" />}</g>}
    </svg>
  );
}
