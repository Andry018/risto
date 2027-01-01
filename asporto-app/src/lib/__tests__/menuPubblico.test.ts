import { describe, expect, it } from 'vitest';
import type { Product } from '../../types/entities';
import { cercaNelMenu, categorieDelMenu, sezioniDelMenu, gruppiDellaCategoria, nomeTavolo } from '../menuPubblico';

const piatto = (nome: string, categoria: string, sottocategoria?: string, ingredienti: string[] = []) =>
  ({ id: nome, nome, categoria, sottocategoria, ingredienti, prezzo: 5, disponibile: true }) as Product;
const nomi = (gruppi: { nome: string }[]) => gruppi.map(g => g.nome);

describe('menu dei clienti', () => {
  const prodotti = [
    piatto('COPERTO', 'Servizio'), piatto('Aggiunta', 'EXTRA'),
    piatto('Cola', 'Bevande', 'Bibite'), piatto('Cicoria', 'Contorni'), piatto('Margherita', 'Pizze Rosse', undefined, ['Mozzarella']),
    piatto('Carbonara', 'Primi'), piatto('Panettone', 'Natale'),
  ];

  it('mette le categorie in ordine, quelle sconosciute in fondo, senza coperto ed extra', () => {
    expect(nomi(categorieDelMenu(prodotti))).toEqual(['Primi', 'Contorni', 'Pizze Rosse', 'Bevande', 'Natale']);
  });

  it('cerca per nome, ingrediente e categoria, mai fra le righe della cassa', () => {
    expect(categorieDelMenu(prodotti, ' mozza ')[0].piatti[0].nome).toBe('Margherita');
    expect(nomi(categorieDelMenu(prodotti, 'contorni'))).toEqual(['Contorni']);
    expect(categorieDelMenu(prodotti, 'coperto')).toEqual([]);
  });

  it('mostra tutti i vini della casa, comunque siano scritti', () => {
    const bevande = [
      piatto('Vino Rosso 1 lt', 'Bevande', 'Vini della Casa'), piatto('VINO BIANCO 1/2 LT', 'Bevande', 'Vini della Casa'),
      piatto('Vino della casa rosato', 'Bevande', 'Vini della Casa'), piatto('Birra Rossa', 'Bevande', 'Birra in Vetro'), piatto('Ghiaccio', 'Bevande', ''),
    ];
    const gruppi = gruppiDellaCategoria(bevande);
    expect(gruppi.flatMap(g => g.piatti)).toHaveLength(bevande.length);
    expect(gruppi.find(g => g.nome === 'Vini della Casa, rossi')?.piatti.map(p => p.nome)).toEqual(['Vino Rosso 1 lt']);
    expect(nomi(gruppi).at(-1)).toBe('Altro');
  });

  it('senza gruppi resta un elenco solo', () => {
    expect(nomi(gruppiDellaCategoria([piatto('Carbonara', 'Primi', '')]))).toEqual(['']);
  });

  it('la ricerca perdona gli errori di battitura, ma non mostra le righe della cassa', () => {
    expect(cercaNelMenu(prodotti, 'margerita')[0].piatti[0].nome).toBe('Margherita');
    expect(cercaNelMenu(prodotti, 'coperta')).toEqual([]);
  });

  it('ogni categoria finisce in una sezione, anche quelle nuove', () => {
    const s = sezioniDelMenu(prodotti);
    expect([nomi(s.pizze), nomi(s.bibite), nomi(s.cucina), nomi(s.altro)]).toEqual([['Pizze Rosse'], ['Bevande'], ['Primi', 'Contorni'], ['Natale']]);
  });

  it('non ripete la parola Tavolo presa dal QR', () => {
    expect([nomeTavolo('6'), nomeTavolo('Tavolo 6A')]).toEqual(['Tavolo 6', 'Tavolo 6A']);
  });
});
