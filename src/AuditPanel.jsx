import React, { useEffect, useState } from 'react';
import { supabase, unwrap } from './lib/supabase.js';
import { dateTime } from './lib/format.js';

const pageSize = 25;
const sources = { pedidos: 'Pedidos', productos: 'Productos e inventario', ventas: 'Ventas',
  mesas_web: 'Mesas', perfiles_web: 'Equipo', promociones_web: 'Promociones', opiniones_web: 'Opiniones', sesion: 'Sesiones' };

export function AuditPanel({ staff }) {
  const [filters, setFilters] = useState({ entity: '', actor: '', action: '' });
  const [page, setPage] = useState(0);
  const [revision, refresh] = useState(0);
  const [result, setResult] = useState({});

  useEffect(() => {
    let active = true;
    setResult({ loading: true });
    let query = supabase.from('auditoria_web').select('id,creado_en,actor_id,accion,entidad,entidad_id,detalle');
    if (filters.entity) query = query.eq('entidad', filters.entity);
    if (filters.actor) query = query.eq('actor_id', filters.actor);
    if (filters.action) query = query.ilike('accion', `%${filters.action.replace(/[%_\\]/g, '\\$&')}%`);
    unwrap(query.order('creado_en', { ascending: false }).order('id', { ascending: false })
      .range(page * pageSize, (page + 1) * pageSize))
      .then((rows) => { if (active) setResult({ rows }); })
      .catch((error) => { if (active) setResult({ error: error.message }); });
    return () => { active = false; };
  }, [filters, page, revision]);

  const apply = (event) => {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    setPage(0);
    setFilters({ entity: input.get('entity'), actor: input.get('actor'), action: input.get('action').trim() });
  };

  return <section className="panel">
    <h2>Registro de auditoría</h2>
    <form className="editor" onSubmit={apply}>
      <label>Área<select name="entity"><option value="">Todas</option>{Object.entries(sources).map(([id, label]) =>
        <option key={id} value={id}>{label}</option>)}</select></label>
      <label>Usuario<select name="actor"><option value="">Todos</option>{staff.map((person) =>
        <option key={person.user_id} value={person.user_id}>{person.nombre || person.user_id}</option>)}</select></label>
      <label>Buscar acción<input name="action" maxLength={80} placeholder="Ej. cambio_stock" /></label>
      <button className="primary-button">Filtrar</button>
    </form>
    {result.loading && <p role="status">Cargando auditoría…</p>}
    {result.error && <p role="alert">{result.error} <button onClick={() => refresh(revision + 1)}>Reintentar</button></p>}
    {result.rows?.length === 0 && <p>No hay eventos con estos filtros.</p>}
    {!!result.rows?.length && <div className="table-wrap"><table>
      <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Área</th><th>Detalle</th></tr></thead>
      <tbody>{result.rows.slice(0, pageSize).map((row) => <tr key={row.id}>
        <td>{dateTime(row.creado_en)}</td>
        <td>{row.actor_id ? staff.find((person) => person.user_id === row.actor_id)?.nombre || row.actor_id : 'Sin usuario registrado'}</td>
        <td>{row.accion.replaceAll('_', ' ')}</td><td>{sources[row.entidad] || row.entidad}</td>
        <td><details><summary>Ver evento #{row.id}</summary>
          {row.entidad_id && <p>Referencia: {row.entidad_id}</p>}
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: '32rem' }}>
            {JSON.stringify(row.detalle, null, 2)}
          </pre>
        </details></td>
      </tr>)}</tbody>
    </table></div>}
    <div className="chips">
      <button disabled={!page || result.loading} onClick={() => setPage(page - 1)}>Anterior</button>
      <span>Página {page + 1}</span>
      <button disabled={(result.rows?.length || 0) <= pageSize} onClick={() => setPage(page + 1)}>Siguiente</button>
      <button onClick={() => refresh(revision + 1)}>Actualizar auditoría</button>
    </div>
  </section>;
}
