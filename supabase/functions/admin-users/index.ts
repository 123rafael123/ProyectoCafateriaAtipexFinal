import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status: number) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return json({ error: "Autenticación requerida" }, 401);
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: { user } } = await caller.auth.getUser(token);
    if (!user) return json({ error: "Sesión inválida" }, 401);

    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: role, error: roleError } = await caller.rpc("web_rol");
    if (roleError || role !== "admin") return json({ error: "Se requiere un administrador activo" }, 403);
    const redirectTo = Deno.env.get("ATIPAX_INVITE_REDIRECT");
    if (!redirectTo) return json({ error: "Configura el enlace de activación de Atipax antes de invitar al equipo." }, 503);

    const body = await req.json().catch(() => null);
    const nombre = String(body?.nombre || "").trim();
    const email = String(body?.email || "").trim().toLowerCase();
    const rol = body?.rol;
    if (!nombre || nombre.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !["admin", "vendedor", "mesero", "delivery"].includes(rol)) {
      return json({ error: "Completa un nombre, un correo y un rol válidos." }, 400);
    }

    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo, data: { nombre } });
    if (error || !data.user) return json({ error: error?.message || "No se pudo enviar la invitación" }, 400);
    const userId = data.user.id;
    const { error: provisionError } = await admin.rpc("web_registrar_invitacion", {
      p_actor: user.id, p_usuario: userId, p_nombre: nombre, p_email: email, p_rol: rol,
    });
    if (provisionError) {
      const { error: cleanupError } = await admin.auth.admin.deleteUser(userId);
      if (cleanupError) console.error("No se pudo revertir el alta", userId, cleanupError.message);
      return json({ error: "La invitación no pudo habilitarse. Revisa la configuración y vuelve a intentarlo." }, 500);
    }
    return json({ user: { id: userId, email, nombre, rol } }, 201);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Error inesperado");
    return json({ error: "No se pudo procesar la invitación." }, 500);
  }
});
