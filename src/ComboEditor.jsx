import { useEffect, useState } from 'react';
import { supabase, unwrap } from './lib/supabase.js';

export function ComboEditor({ products, notify }) {
  const [rows, setRows] = useState([]);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [available, setAvailable] = useState(false);
  const refresh = async () => {
    try {
      setRows(await unwrap(supabase.from('combos_web').select('*').order('prioridad', { ascending: false })));
      setAvailable(true);
    } catch (error) { notify(error.message); }
  };
  useEffect(() => { refresh(); }, []);

  const update = async (payload, id) => {
    setBusy(true);
    try {
      const table = supabase.from('combos_web');
      await unwrap((id ? table.update(payload).eq('id', id) : table.insert(payload)).select('id').single());
      setEditing(null);
      await refresh();
      notify('Combo actualizado.');
      return true;
    } catch (error) {
      notify(error.message);
      return false;
    } finally { setBusy(false); }
  };

  const save = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const titulo = fields.get('titulo').trim();
    const producto_1 = fields.get('producto_1');
    const producto_2 = fields.get('producto_2');
    if (!titulo || !producto_1 || !producto_2 || producto_1 === producto_2) {
      return notify('Escribe un título y elige dos productos distintos.');
    }
    if (await update({ titulo, producto_1, producto_2 }, editing?.id)) form.reset();
  };
  const names = new Map(products.map(({ id, nombre }) => [id, nombre]));
  return <section className="panel" aria-labelledby="combo-editor-title">
    <h2 id="combo-editor-title">Combos de la carta</h2>
    <form className="editor" onSubmit={save} key={editing?.id || 'new-combo'}>
      <label>Nombre del combo<input name="titulo" required maxLength={80} defaultValue={editing?.titulo || ''} /></label>
      {['producto_1', 'producto_2'].map((key, index) => <label key={key}>Producto {index + 1}
        <select required name={key} defaultValue={editing?.[key] || ''}>
          <option value="">Elige un producto</option>
          {products.filter(({ activo, id }) => activo || id === editing?.[key]).map(({ id, nombre }) =>
            <option key={id} value={id}>{nombre}</option>)}
        </select>
      </label>)}
      <button className="primary-button" disabled={busy || !available}>Guardar combo</button>
      {editing && <button type="button" className="secondary-button" onClick={() => setEditing(null)}>Cancelar edición</button>}
    </form>
    {rows.length > 0 && <ul>{rows.map((row) => <li key={row.id}>
      <strong>{row.titulo}</strong> · {names.get(row.producto_1)} + {names.get(row.producto_2)} · {row.activo ? 'Activo' : 'Archivado'}{' '}
      <button type="button" className="table-action" disabled={busy} onClick={() => setEditing(row)}>Editar</button>{' '}
      <button type="button" className="table-action" disabled={busy} onClick={() => update({ activo: !row.activo }, row.id)}>
        {row.activo ? 'Archivar' : 'Activar'}
      </button>
    </li>)}</ul>}
  </section>;
}
