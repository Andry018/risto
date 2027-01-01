import { describe, it, expect } from 'vitest';
import { cercaPerNome } from '../cerca';

const VOCI = ['Parmigiana ', 'Parmigiano', 'Mozzarella', 'COCA COLA VETRO', 'Orecchiette ragù bianco', 'Spaghetti alle vongole', 'Seppia alla griglia', 'Orata alla griglia', 'Pasta al pesto', 'Tè freddo', 'VINO ROSSO 1/2 LT'].map(nome => ({ nome }));
const cerca = (t: string) => cercaPerNome(VOCI, t).trovate.map(v => v.nome.trim());

describe('cercaPerNome', () => {
  it('senza testo restituisce tutto', () => { expect(cerca('  ')).toHaveLength(VOCI.length); });
  it('se il testo c\'è davvero non aggiunge somiglianti', () => {
    expect(cerca('parmigiano')).toEqual(['Parmigiano']);
    expect(cercaPerNome(VOCI, 'parmig')).toMatchObject({ simili: false, trovate: [VOCI[0], VOCI[1]] });
  });
  it('una parola non finita porta anche quella a una lettera di distanza', () => {
    const menu = ['Parmigianosa', 'Pasta al pesto', 'Parmigiana'].map(nome => ({ nome }));
    expect(cercaPerNome(menu, 'parmigiano').trovate.map(v => v.nome)).toEqual(['Parmigianosa', 'Parmigiana']);
    expect(cercaPerNome(menu, 'parmigano').trovate.map(v => v.nome)).toEqual(['Parmigianosa', 'Parmigiana']);
  });
  it('accenti, parole in altro ordine e spazi mancanti', () => {
    expect(cerca('ragu orecchiette')).toEqual(['Orecchiette ragù bianco']);
    expect(cerca('cocacola')).toEqual(['COCA COLA VETRO']);
    expect(cerca('te')).toContain('Tè freddo');
  });
  it.each([
    ['parmigano', 'Parmigiano'], ['pramigiano', 'Parmigiano'], ['mozarela', 'Mozzarella'], ['mozza', 'Mozzarella'], ['spageti', 'Spaghetti alle vongole'],
    ['orechiete', 'Orecchiette ragù bianco'], ['cocacolla', 'COCA COLA VETRO'], ['orta griglia', 'Orata alla griglia'], ['vongle', 'Spaghetti alle vongole'],
  ])('%s trova %s', (scritto, nome) => { expect(cerca(scritto)[0]).toBe(nome); });
  it('avvisa quando sono solo somiglianti', () => { expect(cercaPerNome(VOCI, 'mozarela').simili).toBe(true); });
  it('non inventa: parole corte o senza senso non trovano niente', () => {
    expect(cerca('xyz')).toEqual([]);
    expect(cerca('hamburger')).toEqual([]);
  });
});
