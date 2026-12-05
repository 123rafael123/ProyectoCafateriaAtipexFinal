import { useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { SafeAreaView } from 'react-native-safe-area-context';
import { adjustCart, cartLimit, cartTotal, money, normalizeCart } from '../src/lib/format';
import { configuredProduct, initialProductExtras, productOptionGroups } from '../src/lib/productOptions';
import { catalogPhoto } from '../src/lib/catalogPhotos';
import { db, getCatalog, read } from './api';
import { localPhotos } from './photos';
import { Button, Field, Loading, Message, colors, s } from './ui';

function photoOf(product) {
  const path = catalogPhoto(product);
  if (path?.startsWith('https://')) return { uri: path };
  return localPhotos[path];
}

function ProductPhoto({ product, height }) {
  const source = photoOf(product);
  return source ? <Image source={source} resizeMode="cover" style={{ height, width: '100%', borderRadius: 14 }} />
    : <View style={{ height, borderRadius: 14, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={s.muted}>{product.categoria || 'Atipax'}</Text></View>;
}

function ProductOptions({ product, remaining, onClose, onAdd }) {
  const [selected, setSelected] = useState(() => initialProductExtras(product).map(({ id }) => id));
  const unavailable = new Set(product.exhaustedOptions || []);
  const available = (product.extras_web || []).filter(({ id }) => !unavailable.has(id));
  const groups = [...productOptionGroups(product)];
  const extras = available.filter(({ id }) => selected.includes(id));
  const item = configuredProduct(product, extras);
  const valid = groups.every(([, options]) => options.some(({ id }) => selected.includes(id) && !unavailable.has(id)));
  const sugar = available.filter(({ id, grupo }) => !grupo && /^azucar(?:_[2-5])?$/.test(id));
  const optional = available.filter((option) => !option.grupo && !sugar.includes(option));
  function selectOne(options, id) {
    setSelected((current) => [...current.filter((value) => !options.some((option) => option.id === value)), ...(id ? [id] : [])]);
  }
  function choice(option, action) {
    return <Button key={option.id} title={option.nombre + (Number(option.precio) ? ' +' + money(option.precio) : '')}
      selected={selected.includes(option.id)} soft={!selected.includes(option.id)} onPress={action} />;
  }
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={s.root}>
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.between}><Text style={[s.h2, { flex: 1 }]}>{product.nombre}</Text><Button title="Cerrar" soft onPress={onClose} /></View>
        <ProductPhoto product={product} height={220} />
        {!!product.descripcion && <Text style={s.body}>{product.descripcion}</Text>}
        {groups.map(([group, options]) => <View style={s.card} key={group}><Text style={s.h2}>{options[0].variante && options[0].seccion ? options[0].seccion + ' · ' + options[0].variante : group}</Text>
          <View style={s.row}>{options.filter(({ id }) => !unavailable.has(id)).map((option) => choice(option, () => selectOne(options, option.id)))}</View>
          {!options.some(({ id }) => !unavailable.has(id)) && <Message>Opciones agotadas</Message>}</View>)}
        {!!sugar.length && <View style={s.card}><Text style={s.h2}>Azúcar extra</Text><View style={s.row}>
          <Button title="Sin extra" soft={sugar.some(({ id }) => selected.includes(id))} onPress={() => selectOne(sugar)} />
          {sugar.map((option) => choice(option, () => selectOne(sugar, option.id)))}</View></View>}
        {!!optional.length && <View style={s.card}><Text style={s.h2}>Extras opcionales</Text><View style={s.row}>
          {optional.map((option) => choice(option, () => setSelected((current) => current.includes(option.id)
            ? current.filter((id) => id !== option.id) : [...current, option.id])))}</View></View>}
        <Button title={'Agregar · ' + money(item.precio)} disabled={!valid || remaining <= 0} onPress={() => onAdd(item)} />
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

export default function OrderBuilder({ waiter, onCreated }) {
  const [catalog, setCatalog] = useState(null);
  const [tables, setTables] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [product, setProduct] = useState(null);
  const [cart, setCart] = useState([]);
  const [review, setReview] = useState(false);
  const [table, setTable] = useState(null);
  const [kind, setKind] = useState('recoger');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const pending = useRef(null);
  const lock = useRef(false);

  useEffect(() => {
    let alive = true;
    setError('');
    Promise.all([getCatalog(), waiter ? read(db.from('mesas_web').select('numero,capacidad').eq('activa', true).order('numero')) : []])
      .then(([products, availableTables]) => { if (alive) { setCatalog(products); setTables(availableTables); } })
      .catch((failure) => { if (alive) setError(failure.message); });
    return () => { alive = false; };
  }, [attempt, waiter]);

  function updateCart(item, count) {
    if (lock.current) return;
    pending.current = null;
    setCart((current) => adjustCart(current, item, count));
  }

  async function submit() {
    if (lock.current || !cart.length) return;
    setError('');
    if (waiter && !table) return setError('Elige una mesa activa.');
    if (!waiter && !/^\d{6,15}$/.test(phone.replace(/\D/g, ''))) return setError('Ingresa un teléfono válido.');
    if (!waiter && kind === 'delivery' && address.trim().length < 8) return setError('Ingresa la dirección completa.');
    const items = normalizeCart(cart);
    const payload = waiter ? { p_mesa: table, p_notas: notes.trim(), p_items: items }
      : { p_entrega: kind, p_telefono: phone.trim(), p_direccion: address.trim(), p_notas: notes.trim(), p_items: items };
    const signature = JSON.stringify(payload);
    if (pending.current?.signature !== signature) pending.current = { signature, id: randomUUID() };
    lock.current = true;
    setSending(true);
    try {
      const result = await read(db.rpc(waiter ? 'web_crear_pedido_mesero' : 'mobile_crear_pedido', { ...payload, p_solicitud: pending.current.id }));
      if (!result?.code) throw new Error('No recibimos el código. Puedes reintentar.');
      pending.current = null;
      setCart([]); setReview(false); setNotes(''); setTable(null);
      setAttempt((current) => current + 1);
      onCreated(result);
    } catch (failure) { setError(failure.message); }
    finally { lock.current = false; setSending(false); }
  }

  const remaining = (item) => cartLimit(item) - cart.filter(({ id }) => id === item.id).reduce((sum, row) => sum + row.cantidad, 0);
  const total = money(cartTotal(cart));
  if (!catalog) return <View style={s.content}>{error ? <><Message error>{error}</Message>
    <Button title="Reintentar" onPress={() => setAttempt((current) => current + 1)} /></> : <Loading />}</View>;

  const categories = [...new Set(catalog.map(({ categoria }) => categoria).filter(Boolean))];
  const visible = catalog.filter((item) => (!category || item.categoria === category) && item.nombre.toLowerCase().includes(query.trim().toLowerCase()));
  return <View style={{ flex: 1 }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      {review ? <>
        <View style={s.between}><Text style={s.h2}>Tu pedido</Text><Button title="Volver a la carta" soft disabled={sending} onPress={() => setReview(false)} /></View>
        {!cart.length && <Message>Tu pedido está vacío.</Message>}
        {cart.map((item) => <View style={s.card} key={item.lineId}><Text style={s.h2}>{item.nombre}</Text>
          {!!item.extras.length && <Message>{item.extras.map(({ nombre }) => nombre).join(' · ')}</Message>}
          <View style={s.between}><View style={s.row}><Button title="−" label={'Quitar ' + item.nombre} soft disabled={sending} onPress={() => updateCart(item, -1)} />
            <Text style={s.body}>{item.cantidad}</Text><Button title="+" label={'Añadir ' + item.nombre} soft disabled={sending || remaining(item) <= 0} onPress={() => updateCart(item, 1)} /></View>
            <Text style={s.price}>{money(item.precio * item.cantidad)}</Text></View></View>)}
        <View style={s.card}>{waiter ? <><Text style={s.h2}>Mesa</Text><View style={s.row}>
          {tables.map(({ numero }) => <Button key={numero} title={'Mesa ' + numero} selected={numero === table} soft={numero !== table} disabled={sending} onPress={() => setTable(numero)} />)}
          {!tables.length && <Message>No hay mesas activas.</Message>}</View></> : <>
          <Text style={s.h2}>¿Cómo lo quieres recibir?</Text>
          <View style={s.row}>{[['recoger', 'Recoger en tienda'], ['delivery', 'A domicilio']].map(([value, title]) =>
            <Button key={value} title={title} selected={value === kind} soft={value !== kind} disabled={sending} onPress={() => setKind(value)} />)}</View>
          <Field label="Teléfono de contacto" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={24} editable={!sending} />
          {kind === 'delivery' && <Field label="Dirección y referencia" value={address} onChangeText={setAddress} maxLength={250} editable={!sending} />}
          <Message>{kind === 'delivery' ? 'Pago al recibir' : 'Pago en caja al recoger'}</Message></>}
          <Field label="Notas (opcional)" value={notes} onChangeText={setNotes} maxLength={250} editable={!sending} />
        </View>
        {!!error && <Message error>{error}</Message>}
        <Button title={sending ? 'Enviando…' : 'Confirmar · ' + total} disabled={sending || !cart.length} onPress={submit} />
      </> : <>
        {!waiter && <View style={{ backgroundColor: colors.navy, borderRadius: 22, overflow: 'hidden' }}>
          <Image source={require('../public/assets/kiosco-cafe.jpg')} style={{ width: '100%', height: 145 }} resizeMode="cover" />
          <View style={{ padding: 16, gap: 5 }}><Text style={{ color: colors.white, fontSize: 23, fontWeight: '800' }}>Un antojo de Atipax</Text>
            <Text style={{ color: colors.pale, fontSize: 15 }}>Pide para recoger o recibir en casa.</Text></View></View>}
        <Field label="Buscar en la carta" value={query} onChangeText={setQuery} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {['', ...categories].map((item) => <Button key={item} title={item || 'Todo'} selected={item === category} soft={item !== category} onPress={() => setCategory(item)} />)}
        </ScrollView>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {visible.map((item) => <Pressable key={item.id} accessibilityRole="button"
            style={[s.card, { width: '48%', flexGrow: 1, padding: 8 }]} onPress={() => setProduct(item)}>
            <ProductPhoto product={item} height={117} />
            <Text style={[s.h2, { fontSize: 16, minHeight: 44 }]} numberOfLines={2}>{item.nombre}</Text>
            <Text style={s.price}>{remaining(item) > 0 ? money(item.precio) : 'Agotado'}</Text>
          </Pressable>)}
        </View>
        {!visible.length && <Message>No encontramos productos.</Message>}
      </>}
    </ScrollView>
    {!review && !!cart.length && <View style={{ padding: 14, backgroundColor: colors.white }}><Button
      title={'Ver carrito · ' + cart.reduce((sum, item) => sum + item.cantidad, 0) + ' · ' + total} onPress={() => { setError(''); setReview(true); }} /></View>}
    {product && <ProductOptions product={product} remaining={remaining(product)} onClose={() => setProduct(null)}
      onAdd={(item) => { updateCart(item, 1); setProduct(null); }} />}
  </View>;
}
