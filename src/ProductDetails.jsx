import { withoutAccents } from './lib/displayText.js';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { money } from './lib/format';
import { configuredProduct, initialProductExtras, productOptionGroups } from './lib/productOptions';

const coffeeNotes = {
  Espresso: ['Intenso', 'Sin leche'],
  Capuchino: ['Cremoso', 'Espuma de leche'],
  'Cortado Atipax': ['Intenso', 'Toque de leche'],
  'Latte a tu gusto': ['Suave', 'Leche a elección'],
  'Latte de vainilla': ['Suave', 'Vainilla'],
  'Caramel macchiato': ['Caramelo', 'Con leche'],
  'Cold brew': ['Frío', 'Infusión en frío'],
};

export function ProductDetails({ product, editing, combo, remaining, companion, showCompanion, close, add }) {
  const dialog = useRef(null);
  const tastingNotes = Object.hasOwn(coffeeNotes, product.nombre) ? coffeeNotes[product.nombre] : null;
  const options = product.extras_web || [];
  const exhausted = new Set(product.exhaustedOptions || []);
  const available = options.filter((option) => !exhausted.has(option.id));
  const units = editing?.cantidad || 1;
  const blocked = remaining <= 0 || exhausted.has('');
  const groups = productOptionGroups(product);
  const [selected, setSelected] = useState(() => initialProductExtras(product, editing?.extras)
    .map(({ id }) => id));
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
  const item = configuredProduct(product, extras);
  return <dialog ref={dialog} className="product-details" aria-labelledby="product-details-title" onCancel={close}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <button type="button" className="icon-button product-details__close" aria-label="Cerrar ficha" onClick={close}><X /></button>
    <div className="product-details__body">
      {product.imagen_url && <img src={product.imagen_url} alt={withoutAccents(product.nombre)} />}
      <div className="product-details__content">
        <span className="eyebrow">{withoutAccents(product.categoria)}</span>
        <h2 id="product-details-title">{withoutAccents(product.nombre)}</h2>
        {combo && <p className="atipax-combo-step">{withoutAccents(combo.title)} · {combo.selected.length + 1} de {combo.products.length}</p>}
        {product.descripcion && <p>{withoutAccents(product.descripcion)}</p>}
        {tastingNotes && <ul className="atipax-tasting-notes" aria-label="Perfil de sabor">
          {tastingNotes.map((note) => <li key={withoutAccents(note)}>{withoutAccents(note)}</li>)}
        </ul>}
        {Array.from(Map.groupBy(Array.from(groups.values()).filter((group) => group[0].seccion), (group) => group[0].seccion), ([section, groupsInSection]) =>
          <fieldset className="product-option-group" key={withoutAccents(section)} disabled={blocked}>
            <legend>{withoutAccents(section)}</legend>
            {groupsInSection.map((group) => {
              const choices = group.filter((option) => !exhausted.has(option.id)).sort((a,b) => a.unidades-b.unidades);
              const chosen = choices.find((option) => selected.includes(option.id));
              const index = choices.indexOf(chosen);
              const label = group[0].variante;
              return <div className="sugar-picker" key={group[0].grupo}>
                <span>{withoutAccents(label)} · {chosen?.unidades ?? 0}</span>
                <button type="button" aria-label={'Quitar una porcion de ' + label} disabled={index <= 0}
                  onClick={() => selectGroup(group, choices[index - 1])}>−</button>
                <button type="button" aria-label={'Agregar una porcion de ' + label} disabled={index < 0 || index >= choices.length - 1}
                  onClick={() => selectGroup(group, choices[index + 1])}>+</button>
                <strong aria-live="polite">+{money(chosen?.precio)}</strong>
              </div>;
            })}
          </fieldset>
        )}
        {Array.from(groups, ([name, group]) => {
          if (group[0].seccion) return null;
          const chosen = group.find((option) => selected.includes(option.id) && !exhausted.has(option.id));
          if (!chosen) return <p key={withoutAccents(name)}>{withoutAccents(name)} · Sin opciones disponibles</p>;
          const variants = Map.groupBy(group.filter((option) => !exhausted.has(option.id)), (option) => option.variante || option.nombre);
          const variant = chosen.variante || chosen.nombre;
          const quantities = [...variants.get(variant)].sort((a, b) => a.unidades - b.unidades);
          const index = quantities.indexOf(chosen);
          return <fieldset className="product-option-group" key={withoutAccents(name)} disabled={blocked}>
            <legend>{withoutAccents(name)}</legend>
            <div className="product-option-tiles" role="group" aria-label={withoutAccents(name)}>
              {Array.from(variants, ([label, choices]) => {
                const next = choices.find((option) => option.unidades === chosen.unidades) || choices[0];
                return <button type="button" key={withoutAccents(label)} aria-pressed={label === variant} onClick={() => selectGroup(group, next)}>
                  {label === variant && <Check aria-hidden="true" />}<span>{withoutAccents(label)}</span>
                  {Number(next.precio) > 0 && <small>+{money(next.precio)}</small>}
                </button>;
              })}
            </div>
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
            <span>Azucar extra · {sugarCount} {sugarCount === 1 ? 'porcion' : 'porciones'}</span>
            <button type="button" aria-label="Quitar una porcion de azucar" disabled={!sugarCount}
              onClick={() => setSelected((ids) => [...ids.filter((id) => !sugar.some((extra) => extra.id === id)), ...sugar.slice(sugarCount - 2, sugarCount - 1).filter(() => sugarCount > 1).map(({ id }) => id)])}>−</button>
            <button type="button" aria-label="Agregar una porcion de azucar" disabled={sugarCount >= sugar.length}
              onClick={() => setSelected((ids) => [...ids.filter((id) => !sugar.some((extra) => extra.id === id)), sugar[sugarCount].id])}>+</button>
            <strong aria-live="polite">+{money(sugar[sugarCount - 1]?.precio)}</strong>
          </div>}
          {options.filter((extra) => !extra.grupo && !sugar.includes(extra) && !exhausted.has(extra.id)).map((extra) => <label key={extra.id}>
            <input type="checkbox" checked={selected.includes(extra.id)} onChange={(event) => {
              const checked = event.target.checked;
              setSelected((current) => checked ? [...current, extra.id] : current.filter((id) => id !== extra.id));
            }} />
            <span>{withoutAccents(extra.nombre)}</span><b>+{money(extra.precio)}</b>
          </label>)}
        </fieldset>}
        {companion && <button type="button" className="atipax-companion" aria-label={`Queda bien con ${withoutAccents(companion.nombre)}`} onClick={() => showCompanion(companion)}>
          <img src={companion.imagen_url} alt="" />
          <span><small>Queda bien con</small><strong>{withoutAccents(companion.nombre)}</strong></span>
          <ArrowRight aria-hidden="true" />
        </button>}
      </div>
    </div>
    <footer className="product-details__actions">
      <button type="button" className="primary-button wide" disabled={blocked || missingGroup} onClick={() => add(item)}>
        {blocked || missingGroup ? 'Sin unidades disponibles' : <>
          <span>{editing ? 'Guardar cambios' : 'Agregar al pedido'}</span>
          <strong aria-live="polite">{money(item.precio * units)}</strong>
        </>}
      </button>
    </footer>
  </dialog>;
}
