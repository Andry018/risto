import type { Order, OrderCarrelloItem } from '../../types/entities';

interface ProductStat {
  name: string;
  count: number;
  revenue: number;
}

interface CategoryStat {
  name: string;
  revenue: number;
  count: number;
}

interface HourStat {
  hour: number;
  count: number;
  revenue: number;
}

export interface WeekComparison {
  thisWeek: { revenue: number; count: number };
  lastWeek: { revenue: number; count: number };
}

/** I numeri del report: contano solo gli ordini completati. Gli ordini salvati non hanno la categoria:
 *  si prende dal menu, `categorie` = nome del piatto → categoria. */
export function calcola(orders: Order[], categorie: ReadonlyMap<string, string> = new Map()) {
  const completed = orders.filter(o => o.status === 'COMPLETATO');
  const totalRevenue = completed.reduce((sum, o) => sum + o.totale, 0);
  const totalOrders = completed.length;
  const avgOrder = totalOrders > 0 ? totalRevenue / totalOrders : 0;

  const productMap = new Map<string, { count: number; revenue: number }>();
  const categoryMap = new Map<string, { count: number; revenue: number }>();

  completed.forEach(order => {
    (order.carrello || []).forEach((item: OrderCarrelloItem) => {
      const existing = productMap.get(item.nome) || { count: 0, revenue: 0 };
      existing.count += item.quantity;
      existing.revenue += (item.prezzo_unitario ?? 0) * item.quantity;
      productMap.set(item.nome, existing);

      const cat = item.categoria || categorie.get(item.nome) || 'Altro';
      const catExisting = categoryMap.get(cat) || { count: 0, revenue: 0 };
      catExisting.count += item.quantity;
      catExisting.revenue += (item.prezzo_unitario ?? 0) * item.quantity;
      categoryMap.set(cat, catExisting);
    });
  });

  const topProducts: ProductStat[] = Array.from(productMap.entries())
    .map(([name, data]) => ({ name, ...data }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10);

  const categoryStats: CategoryStat[] = Array.from(categoryMap.entries())
    .map(([name, data]) => ({ name, ...data }))
    .sort((a, b) => b.revenue - a.revenue);

  const pendingCount = orders.filter(o => o.status === 'IN_ATTESA').length;

  const hourMap = new Map<number, { count: number; revenue: number }>();
  completed.forEach(order => {
    const hour = new Date(order.created_at).getHours();
    const existing = hourMap.get(hour) || { count: 0, revenue: 0 };
    existing.count += 1;
    existing.revenue += order.totale;
    hourMap.set(hour, existing);
  });
  const hourlyStats: HourStat[] = Array.from(hourMap.entries())
    .map(([hour, data]) => ({ hour, ...data }))
    .sort((a, b) => a.hour - b.hour);

  return { totalRevenue, totalOrders, avgOrder, topProducts, categoryStats, pendingCount, hourlyStats };
}

export type Statistiche = ReturnType<typeof calcola>;
