import { describe, it, expect } from 'vitest';
import { dropdownPosition } from '../dropdownPosition';

const panel = { width: 208, height: 180 };
const phone = { width: 360, height: 640 };

describe('dropdownPosition', () => {
  it('si apre sotto il pulsante quando c\'è spazio', () => {
    expect(dropdownPosition({ top: 100, bottom: 136, right: 340 }, panel, phone)).toEqual({ top: 142, left: 132 });
  });

  it('si apre sopra per i tavoli in fondo allo schermo', () => {
    expect(dropdownPosition({ top: 560, bottom: 596, right: 340 }, panel, phone).top).toBe(374);
  });

  it('non esce a sinistra per i tavoli della prima colonna', () => {
    expect(dropdownPosition({ top: 100, bottom: 136, right: 170 }, panel, phone).left).toBe(8);
  });

  it('resta dentro lo schermo anche se non ci sta né sotto né sopra', () => {
    const { top } = dropdownPosition({ top: 100, bottom: 136, right: 340 }, panel, { width: 640, height: 240 });
    expect(top).toBe(8);
  });
});
