import { useCallback, useEffect, useState } from 'react';
import { Image, Linking, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { dateTime, money, orderStatus } from '../src/lib/format';
import { db, getProfile, read, watchAuth } from './api';
import OrderBuilder from './OrderBuilder';
import { Button, Field, Loading, Message, colors, s } from './ui';

const roles = { comprador: 'Cliente', mesero: 'Mesero', delivery: 'Delivery' };
const queues = { comprador: 'mobile_mis_pedidos', mesero: 'web_pedidos_mesero', delivery: 'web_pedidos_delivery' };
const logo = require('../public/assets/atipax-logo.png');

function Login() {
  const [register, setRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function submit() {
    setError(''); setNotice('');
    if (!email.trim() || !password || (register && name.trim().length < 2)) return setError('Completa los datos de tu cuenta.');
    if (register && password.length < 8) return setError('Usa una contraseña de al menos 8 caracteres.');
    setBusy(true);
    try {
      const credentials = { email: email.trim(), password };
      if (register) {
        const result = await read(db.auth.signUp({ ...credentials, options: { data: { nombre: name.trim() } } }));
        if (!result.session) {
          setRegister(false); setPassword('');
          setNotice('Confirma tu correo y después inicia sesión aquí.');
        }
      } else await read(db.auth.signInWithPassword(credentials));
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { flexGrow: 1, justifyContent: 'center' }]}>
    <Image source={logo} resizeMode="contain" style={{ width: 82, height: 82, alignSelf: 'center' }} />
    <Text style={[s.title, { textAlign: 'center' }]}>Atipax Café</Text>
    <View style={s.card}>
      <Text style={s.h2}>{register ? 'Tu cuenta de cliente' : 'Inicia sesión'}</Text>
      {register && <Field label="Tu nombre" value={name} onChangeText={setName} autoComplete="name" maxLength={80} />}
      <Field label="Correo" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
      <Field label="Contraseña" value={password} onChangeText={setPassword} secureTextEntry autoComplete={register ? 'new-password' : 'current-password'} />
      {!!error && <Message error>{error}</Message>}
      {!!notice && <Message>{notice}</Message>}
      <Button title={busy ? 'Un momento…' : register ? 'Crear cuenta' : 'Entrar'} disabled={busy} onPress={submit} />
      <Button title={register ? 'Ya tengo cuenta' : 'Crear cuenta de cliente'} disabled={busy} soft onPress={() => { setRegister(!register); setNotice(''); setError(''); }} />
      {!register && <Message>Meseros y repartidores entran con la cuenta que les crea el administrador.</Message>}
    </View>
  </ScrollView>;
}

function OrderCard({ role, order, onChange }) {
  const [items, setItems] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const delivery = role === 'delivery';
  const waiter = role === 'mesero';
  const next = waiter && order.estado === 'listo' && (order.origen !== 'kiosco' || order.pagado_en) ? 'entregado'
    : delivery && order.estado === 'listo' ? 'en_camino'
      : delivery && order.estado === 'en_camino' ? 'entregado' : null;
  async function act(task) {
    setBusy(true); setError('');
    try { await task(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  const contact = (url) => act(() => Linking.openURL(url));
  return <View style={s.card}>
    <View style={s.between}><Text style={[s.h2, { flex: 1 }]}>{waiter && order.mesa_numero ? 'Mesa ' + order.mesa_numero : '#' + order.codigo}</Text>
      <Text style={[s.muted, { color: colors.blue, backgroundColor: colors.pale, padding: 7, borderRadius: 10 }]}>{orderStatus[order.estado] || order.estado}</Text></View>
    <Text style={s.muted}>{waiter ? '#' + order.codigo + ' · ' : ''}{dateTime(order.created_at)}</Text>
    {role === 'comprador' && <Text style={s.body}>{order.tipo_entrega === 'delivery' ? 'A domicilio' : 'Para recoger'}</Text>}
    {!!order.cliente_nombre && <Text style={s.body}>{order.cliente_nombre}</Text>}
    {!!order.direccion_entrega && <Text style={s.body}>{order.direccion_entrega}</Text>}
    {!!order.notas && <Message>{order.notas}</Message>}
    <Text style={s.price}>{money(order.total)}</Text>
    {waiter && <Button title={expanded ? 'Ocultar comanda' : 'Ver comanda'} soft disabled={busy} onPress={() => {
      if (expanded) return setExpanded(false);
      act(async () => {
        if (!items) setItems(await read(db.rpc('web_items_pedido_mesero', { p_pedido: order.id })));
        setExpanded(true);
      });
    }} />}
    {(role === 'comprador' ? order.items : expanded ? items : [])?.map((item, index) =>
      <Text key={item.id || index} style={s.body}>{item.cantidad} × {item.nombre}
        {item.extras_web?.length ? '\n' + item.extras_web.map(({ nombre }) => nombre).join(' · ') : ''}</Text>)}
    {delivery && order.estado !== 'entregado' && <View style={s.row}>
      {!!order.cliente_telefono && <Button title="Llamar" soft disabled={busy} onPress={() => contact('tel:' + order.cliente_telefono.replace(/[^+0-9]/g, ''))} />}
      {!!order.direccion_entrega && <Button title="Abrir mapa" soft disabled={busy} onPress={() => contact('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(order.direccion_entrega))} />}
    </View>}
    {!!next && <View style={s.row}>
      <Button title={confirm ? 'Confirmar entrega' : next === 'en_camino' ? 'Salir a entregar' : waiter ? 'Marcar servido' : 'Marcar entregado'}
        disabled={busy} onPress={() => {
          if (next === 'entregado' && !confirm) return setConfirm(true);
          act(async () => {
            await read(db.rpc(waiter ? 'web_avanzar_pedido_mesero' : 'web_avanzar_pedido_delivery', { p_pedido: order.id, p_estado: next }));
            setConfirm(false); onChange();
          });
        }} />
      {confirm && <Button title="Cancelar" soft disabled={busy} onPress={() => setConfirm(false)} />}
    </View>}
    {!!error && <Message error>{error}</Message>}
  </View>;
}

function Orders({ role, receipt }) {
  const [orders, setOrders] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState(false);
  const load = useCallback(async (manual = false, active = () => true) => {
    if (manual) setRefreshing(true);
    try {
      const rows = await read(db.rpc(queues[role]));
      if (active()) { setOrders(rows); setError(''); }
    } catch (failure) { if (active()) setError(failure.message); }
    finally { if (manual && active()) setRefreshing(false); }
  }, [role]);

  useEffect(() => {
    let alive = true;
    const current = () => alive;
    load(false, current);
    const timer = setInterval(() => load(false, current), role === 'comprador' ? 12000 : 5000);
    return () => { alive = false; clearInterval(timer); };
  }, [load, role]);

  const visible = orders?.filter(({ estado }) => (estado === 'entregado' || estado === 'cancelado') === history);
  return <ScrollView contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}>
    {!!receipt && <View style={[s.card, { backgroundColor: colors.pale }]}><Text style={s.h2}>Pedido #{receipt.code} recibido</Text><Text style={s.body}>{money(receipt.total)}</Text></View>}
    <View style={s.row}>
      <Button title="En curso" soft={history} selected={!history} onPress={() => setHistory(false)} />
      <Button title="Historial" soft={!history} selected={history} onPress={() => setHistory(true)} />
    </View>
    {!!error && <Message error>{error}</Message>}
    {!orders && !error && <Loading />}
    {visible?.length === 0 && <View style={s.card}><Message>{history ? 'Todavía no hay pedidos finalizados.' : 'No tienes pedidos en curso.'}</Message></View>}
    {visible?.map((order) => <OrderCard key={order.id} role={role} order={order} onChange={() => load(true)} />)}
  </ScrollView>;
}

function Workspace({ profile, onSignOut }) {
  const role = profile.rol;
  const [page, setPage] = useState(role === 'comprador' ? 'menu' : 'orders');
  const [receipt, setReceipt] = useState(null);
  return <>
    <View style={[s.between, { backgroundColor: colors.white, paddingHorizontal: 18, paddingVertical: 10 }]}>
      <View style={{ flex: 1 }}><Text style={s.h2}>{role === 'delivery' ? 'Mis entregas' : role === 'mesero' ? 'Salón Atipax' : 'Atipax Café'}</Text>
        <Text style={s.muted} numberOfLines={1}>{profile.nombre} · {roles[role]}</Text></View>
      <Button title="Salir" soft onPress={onSignOut} />
    </View>
    {role !== 'delivery' && <View style={[s.row, { padding: 12, paddingHorizontal: 18 }]}>
      <Button title={role === 'mesero' ? 'Nueva comanda' : 'Carta'} soft={page !== 'menu'} selected={page === 'menu'} onPress={() => setPage('menu')} />
      <Button title={role === 'mesero' ? 'Pedidos de mesa' : 'Mis pedidos'} soft={page !== 'orders'} selected={page === 'orders'} onPress={() => setPage('orders')} />
    </View>}
    {role !== 'delivery' && <View style={{ flex: 1, display: page === 'menu' ? 'flex' : 'none' }}>
      <OrderBuilder waiter={role === 'mesero'} onCreated={(order) => { setReceipt(order); setPage('orders'); }} />
    </View>}
    {page === 'orders' && <Orders role={role} receipt={receipt} />}
  </>;
}

function AppView() {
  const [session, setSession] = useState(undefined);
  const [profile, setProfile] = useState(undefined);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const user = session?.user;

  useEffect(() => {
    const stopRefresh = watchAuth();
    const { data } = db.auth.onAuthStateChange((_event, value) => setSession(value));
    return () => { stopRefresh(); data.subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    let alive = true;
    setProfile(undefined); setError('');
    if (user) getProfile(user).then((value) => { if (alive) setProfile({ value, userId: user.id }); })
      .catch((failure) => { if (alive) setError(failure.message); });
    return () => { alive = false; };
  }, [user?.id, attempt]);

  async function signOut() {
    try { await read(db.auth.signOut({ scope: 'local' })); }
    catch (failure) { setError(failure.message); }
  }
  const current = profile?.userId === user?.id ? profile?.value : undefined;

  return <SafeAreaView style={s.root}><StatusBar style="dark" />
    {session === undefined ? <View style={s.content}><Loading /></View> : !user ? <Login /> : error ? <View style={s.content}>
      <Message error>{error}</Message><Button title="Reintentar" onPress={() => setAttempt((n) => n + 1)} />
      <Button title="Salir" soft onPress={signOut} />
    </View> : current === undefined ? <View style={s.content}><Loading /></View>
      : current?.activo && roles[current.rol] ? <Workspace key={user.id} profile={current} onSignOut={signOut} />
        : <View style={s.content}><Text style={s.title}>Cuenta sin acceso móvil</Text>
          <Message>Si eres parte del equipo, pide al administrador que revise el rol de tu cuenta.</Message>
          <Button title="Salir" onPress={signOut} /></View>}
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><AppView /></SafeAreaProvider>;
}
