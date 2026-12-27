import { useEffect, useState } from 'react';
import { supabase, IS_DEMO_MODE } from '../../lib/supabase';
import { MOCK_INGREDIENTS, MOCK_PRODUCTS } from '../../lib/MockData';
import { fetchArticoli } from '../../lib/magazzino';
import type { Ingredient, MagazzinoArticolo, Product } from '../../types/entities';

/** Prodotti, ingredienti e scorte del frigo, tenuti aggiornati in tempo reale. */
export function useCatalogo() {
  const [products, setProducts] = useState<Product[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [magazzino, setMagazzino] = useState<MagazzinoArticolo[]>([]);
  const [loading, setLoading] = useState(true);

  async function fetchProducts() {
    if (IS_DEMO_MODE) {
      setProducts(MOCK_PRODUCTS);
      setLoading(false);
      return;
    }
    try {
      if (!supabase) {
        setProducts(MOCK_PRODUCTS);
        return;
      }
      const { data } = await supabase
        .from('prodotti')
        .select('*')
        .order('categoria', { ascending: true })
        .order('nome', { ascending: true });
      if (data) setProducts(data);
    } finally {
      setLoading(false);
    }
  }

  async function fetchIngredients() {
    if (IS_DEMO_MODE || !supabase) {
      setIngredients(MOCK_INGREDIENTS);
      return;
    }
    const { data } = await supabase.from('ingredienti').select('*');
    if (data) setIngredients(data);
  }

  async function fetchMagazzino() {
    if (IS_DEMO_MODE || !supabase) return;
    setMagazzino(await fetchArticoli());
  }

  useEffect(() => {
    void fetchProducts();
    void fetchIngredients();
    void fetchMagazzino();

    if (!supabase) return;
    const sb = supabase;

    const productsChannel = sb
      .channel('public:prodotti-pos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'prodotti' }, () => void fetchProducts())
      .subscribe();
    const ingredientsChannel = sb
      .channel('public:ingredienti')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ingredienti' }, () => void fetchIngredients())
      .subscribe();
    const magazzinoChannel = sb
      .channel('public:magazzino-pos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'magazzino_articoli' }, () => void fetchMagazzino())
      .subscribe();
    return () => {
      sb.removeChannel(productsChannel);
      sb.removeChannel(ingredientsChannel);
      sb.removeChannel(magazzinoChannel);
    };
  }, []);

  return { products, ingredients, magazzino, loading, fetchMagazzino };
}
