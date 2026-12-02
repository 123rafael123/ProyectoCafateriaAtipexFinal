import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { money } from './lib/format';

export function ProductDetails({ product, editing, remaining, close, add }) {
  const dialog = useRef(null);
  const options = product.extras_web || [];
  const exhausted = new Set(product.exhaustedOptions || []);
  const available = options.filter((option) => !exhausted.has(option.id));
  const blocked = remaining <= 0 || exhausted.has('');
  const groups = Map.groupBy(options.filter((option) => option.grupo), (option) => option.grupo);
  const [selected, setSelected] = useState(() => [
    ...(editing?.extras || []).filter(({ id }) => !exhausted.has(id)).map(({ id }) => id),
    ...Array.from(groups.values()).filter((group) => !group.some((option) => !exhausted.has(option.id) && editing?.extras?.some(({ id }) => id === option.id)))
      .map((group) => (group.find((option) => option.predeterminado && !exhausted.has(option.id)) || group.find((option) => !exhausted.has(option.id)))?.id),
  ]);
  const selectGroup = (group, option) => setSelected((current) => [
    ...current.filter((id) => !group.some((row) => row.id === id)), option.id,
  ]);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const sugar = available.filter(({ id }) => /^azucar(?:_[2-5])?$/.test(id))
    .sort((a, b) => Number(a.id.split('_')[1] || 1) - Number(b.id.split('_')[1] || 1));
  const sugarCount = sugar.findIndex((option) => selected.includes(option.id)) + 1;
  const extras = available.filter((extra) => selected.includes(extra.id));
  const missingGroup = Array.from(groups.values()).some((group) => !group.some((option) => extras.includes(option)));
  const precio = Number(product.precio) + extras.reduce((sum, extra) => sum + Number(extra.precio), 0);
  return <dialog ref={dialog} className="product-details" aria-labelledby="product-details-title" onCancel={close}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div className="product-details__body">
      {product.imagen_url && <img src={product.imagen_url} alt={product.nombre} />}
      <div className="product-details__content">
        <button className="icon-button product-details__close" aria-label="Cerrar ficha" onClick={close}><X /></button>
        <span className="eyebrow">{product.categoria}</span>
        <h2 id="product-details-title">{product.nombre}</h2>
        {product.descripcion && <p>{product.descripcion}</p>}
        {Array.from(groups, ([name, group]) => {
          const chosen = group.find((option) => selected.includes(option.id) && !exhausted.has(option.id));
          if (!chosen) return <p key={name}>{name} · Sin opciones disponibles</p>;
          const variants = Map.groupBy(group.filter((option) => !exhausted.has(option.id)), (option) => option.variante || option.nombre);
          const variant = chosen.variante || chosen.nombre;
          const quantities = [...variants.get(variant)].sort((a, b) => a.unidades - b.unidades);
          const index = quantities.indexOf(chosen);
          return <fieldset className="product-option-group" key={name} disabled={blocked}>
            <legend>{name}</legend>
            <select aria-label={name} value={variant} onChange={(event) => {
              const choices = variants.get(event.target.value);
              selectGroup(group, choices.find((option) => option.unidades === chosen.unidades) || choices[0]);
            }}>
              {Array.from(variants, ([label, choices]) => <option key={label} value={label}>
                {label}{choices.length === 1 && Number(choices[0].precio) > 0 ? ' +' + money(choices[0].precio) : ''}
              </option>)}
            </select>
            {quantities.length > 1 && <div className="sugar-picker">
              <span>{chosen.unidades} {name === 'Shots extra' ? 'shots' : 'porciones'}</span>
              <button type="button" aria-label={'Reducir cantidad de ' + variant} disabled={index < 1} onClick={() => selectGroup(group, quantities[index - 1])}>−</button>
              <button type="button" aria-label={'Aumentar cantidad de ' + variant} disabled={index >= quantities.length - 1} onClick={() => selectGroup(group, quantities[index + 1])}>+</button>
              <strong aria-live="polite">+{money(chosen.precio)}</strong>
            </div>}
          </fieldset>;
        })}
        {options.some((option) => !option.grupo) && <fieldset disabled={blocked}><legend>Extras opcionales</legend>
          {!!sugar.length && <div className="sugar-picker">
            <span>Azúcar extra · {sugarCount} {sugarCount === 1 ? 'porción' : 'porciones'}</span>
            <button type="button" aria-label="Quitar una porción de azúcar" disabled={!sugarCount}
              onClick={() => setSelected((ids) => [...ids.filter((id) => !sugar.some((extra) => extra.id === id)), ...sugar.slice(sugarCount - 2, sugarCount - 1).filter(() => sugarCount > 1).map(({ id }) => id)])}>−</button>
            <button type="button" aria-label="Agregar una porción de azúcar" disabled={sugarCount >= sugar.length}
              onClick={() => setSelected((ids) => [...ids.filter((id) => !sugar.some((extra) => extra.id === id)), sugar[sugarCount].id])}>+</button>
            <strong aria-live="polite">+{money(sugar[sugarCount - 1]?.precio)}</strong>
          </div>}
          {options.filter((extra) => !extra.grupo && !sugar.includes(extra) && !exhausted.has(extra.id)).map((extra) => <label key={extra.id}>
            <input type="checkbox" checked={selected.includes(extra.id)} onChange={(event) => {
              const checked = event.target.checked;
              setSelected((current) => checked ? [...current, extra.id] : current.filter((id) => id !== extra.id));
            }} />
            <span>{extra.nombre}</span><b>+{money(extra.precio)}</b>
          </label>)}
        </fieldset>}
        <button className="primary-button wide" disabled={blocked || missingGroup}
          onClick={() => add({ ...product, precio, extras, lineId: JSON.stringify([product.id, extras.map((extra) => extra.id).sort()]) })}>
          {blocked || missingGroup ? 'Sin unidades disponibles' : `${editing ? "Guardar cambios" : "Agregar al pedido"} · ${money(precio * (editing?.cantidad || 1))}`}
        </button>
      </div>
    </div>
  </dialog>;
}
