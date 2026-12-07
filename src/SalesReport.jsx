import { useEffect, useState } from 'react';
import { CalendarDays, CalendarRange, ChevronDown, ChevronLeft, ChevronRight, Coffee, FlaskConical, Package, ReceiptText, Search, Wallet } from 'lucide-react';
import { SaleReceipt } from './SaleReceipt';
import { demoSales } from './lib/demoSales';
import { money } from './lib/format';
import { salesBounds, salesDay, salesTimeZone, shiftSalesDay, summarizeSales } from './lib/salesReport';
import { supabase, unwrap } from './lib/supabase';
import './sales-report.css';

const presets = [['Hoy', 1], ['Ayer', 1, -1], ['Últimos 7 días', 7], ['Últimos 30 días', 30]];
const paymentNames = { efectivo: 'Efectivo', qr: 'QR bancario', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
const dateLabel = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short', timeZone: salesTimeZone });
const dayLabel = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeZone: salesTimeZone });
const pageSize = 15;

export function SalesReport({ refresh }) {
  const [period, setPeriod] = useState(() => ({ preset: 'Hoy', from: salesDay(), to: salesDay() }));
  const [showDates, setShowDates] = useState(false);
  const [draftFrom, setDraftFrom] = useState(period.from);
  const [draftTo, setDraftTo] = useState(period.to);
  const [result, setResult] = useState(null);
  const [page, setPage] = useState(0);
  const [demo, setDemo] = useState(false);

  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    const [start, end] = salesBounds(period.from, period.to);

    async function load() {
      const sales = [];
      const batchSize = 200;
      // Fetch every page before publishing totals so they cover the entire period.
      for (let offset = 0; ; offset += batchSize) {
        const batch = await unwrap(supabase.from('ventas')
          .select('id,fecha,total,metodo_pago,venta_items_web(id,producto_id,nombre,cantidad,precio_unitario)')
          .eq('estado', 'completada').gte('fecha', start).lt('fecha', end)
          .order('fecha', { ascending: false }).order('id', { ascending: false })
          .range(offset, offset + batchSize - 1).abortSignal(controller.signal));
        sales.push(...batch);
        if (batch.length < batchSize) break;
      }
      if (!controller.signal.aborted) setResult({ period, refresh, sales, summary: summarizeSales(sales) });
    }

    load().catch(() => {
      if (!controller.signal.aborted) setResult({ period, refresh, error: true });
    });
    return () => controller.abort();
  }, [period, refresh, demo]);

  function selectPeriod(preset, from, to) {
    setPage(0);
    setPeriod({ preset, from, to });
    setDraftFrom(from);
    setDraftTo(to);
  }

  const examples = demo ? demoSales(period.from, period.to) : null;
  const current = examples ? { sales: examples, summary: summarizeSales(examples) }
    : result?.period === period && result.refresh === refresh ? result : null;
  const summary = current?.summary;
  const pages = Math.ceil((current?.sales?.length ?? 0) / pageSize);
  const visiblePage = Math.min(page, Math.max(pages - 1, 0));
  const range = dayLabel.formatRange(new Date(period.from + 'T12:00:00-04:00'), new Date(period.to + 'T12:00:00-04:00'));

  return <div className="sales-report">
    <div className="sales-demo">
      <FlaskConical aria-hidden="true" />
      <div><strong>{demo ? 'Datos ficticios de prueba' : 'Probar el reporte'}</strong>
        <p>{demo ? 'Estas ventas son simuladas y están separadas de la caja real.' : 'Consulta ejemplos para practicar con los filtros y recibos.'}</p>
      </div>
      <button className="secondary-button" type="button" onClick={() => {
        setPage(0);
        if (demo) setResult(null);
        setDemo(!demo);
      }}>{demo ? 'Volver a ventas reales' : 'Ver ventas de prueba'}</button>
    </div>
    <section className="sales-period" aria-labelledby="sales-period-title">
      <div className="sales-heading"><CalendarRange aria-hidden="true" /><div>
        <h3 id="sales-period-title">Período de ventas</h3><p>{range} · Hora de Bolivia</p>
      </div></div>
      <div className="sales-presets" role="group" aria-label="Períodos de ventas">
        {presets.map(([label, days, offset = 0]) => <button type="button" key={label}
          aria-pressed={period.preset === label && !showDates} onClick={() => {
            const end = shiftSalesDay(salesDay(), offset);
            setShowDates(false);
            selectPeriod(label, shiftSalesDay(end, 1 - days), end);
          }}><CalendarDays aria-hidden="true" />{label}</button>)}
        <button type="button" aria-expanded={showDates} aria-controls="sales-custom-dates"
          aria-pressed={showDates || period.preset === 'Personalizado'} onClick={() => setShowDates(!showDates)}>
          <CalendarRange aria-hidden="true" /> Elegir fechas <ChevronDown aria-hidden="true" />
        </button>
      </div>
      <form id="sales-custom-dates" className="sales-date-form" hidden={!showDates} onSubmit={(event) => {
        event.preventDefault();
        selectPeriod('Personalizado', draftFrom, draftTo);
      }}>
        <label>Desde<input type="date" required value={draftFrom} onChange={(event) => setDraftFrom(event.target.value)} /></label>
        <label>Hasta<input type="date" required min={draftFrom} value={draftTo} onChange={(event) => setDraftTo(event.target.value)} /></label>
        <button className="primary-button" type="submit"><Search aria-hidden="true" /> Ver ventas</button>
      </form>
    </section>

    {!current && <p role="status">Cargando ventas del período…</p>}
    {current?.error && <p role="alert" className="alert">No pudimos cargar las ventas. Pulsa Actualizar para volver a intentar.</p>}
    {summary && <>
      <div className="sales-metrics" aria-label="Resumen de ventas">
        <article><Wallet aria-hidden="true" /><div><span>Total cobrado</span><strong>{money(summary.total)}</strong></div></article>
        <article><ReceiptText aria-hidden="true" /><div><span>Ventas cobradas</span><strong>{current.sales.length}</strong></div></article>
        <article><Package aria-hidden="true" /><div><span>Unidades registradas</span><strong>{summary.units}</strong></div></article>
      </div>
      {current.sales.length === 0 ? <div className="sales-empty"><ReceiptText aria-hidden="true" />
        <strong>No hay ventas cobradas en este período</strong><p>Elige otras fechas para consultar más ventas.</p>
      </div> : <>
        <section className="sales-report-section">
          <div className="sales-heading"><Coffee aria-hidden="true" /><h3>Productos vendidos</h3></div>
          {summary.withoutItems > 0 && <p>Hay ventas sin detalle guardado. Su importe está incluido en el total cobrado.</p>}
          {summary.products.length > 0 && <div className="table-wrap"><table>
            <thead><tr><th scope="col">Producto</th><th scope="col">Unidades</th><th scope="col">Importe</th></tr></thead>
            <tbody>{summary.products.map((product) => <tr key={product.id}>
              <th scope="row">{product.name}</th><td>{product.units}</td><td>{money(product.cents / 100)}</td>
            </tr>)}</tbody>
          </table></div>}
        </section>
        <section className="sales-report-section">
          <div className="sales-heading"><ReceiptText aria-hidden="true" /><h3>Ventas del período</h3></div>
          {current.sales.slice(visiblePage * pageSize, (visiblePage + 1) * pageSize).map((sale) => <details className="sales-sale" key={sale.id}>
            <summary><span><b>{dateLabel.format(new Date(sale.fecha))}</b><small>{paymentNames[sale.metodo_pago] || sale.metodo_pago || 'Sin método'}</small></span>
              <strong>{money(sale.total)}</strong><span className="sales-detail-label">Ver detalle</span><ChevronDown aria-hidden="true" />
            </summary>
            <div className="sales-sale-body">
              {sale.venta_items_web?.length ? <ul>{sale.venta_items_web.map((item) => <li key={item.id}>
                <span>{item.cantidad} × {item.nombre}</span><b>{money(Number(item.precio_unitario) * item.cantidad)}</b>
              </li>)}</ul> : <p>Esta venta no tiene productos guardados.</p>}
              <SaleReceipt saleId={sale.id} demoSale={demo ? sale : undefined} />
            </div>
          </details>)}
          {pages > 1 && <nav className="sales-pagination" aria-label="Páginas de ventas">
            <button className="secondary-button" type="button" disabled={!visiblePage} onClick={() => setPage(visiblePage - 1)}><ChevronLeft aria-hidden="true" /> Anterior</button>
            <span>Página {visiblePage + 1} de {pages}</span>
            <button className="secondary-button" type="button" disabled={visiblePage + 1 >= pages} onClick={() => setPage(visiblePage + 1)}>Siguiente <ChevronRight aria-hidden="true" /></button>
          </nav>}
        </section>
      </>}
    </>}
  </div>;
}
