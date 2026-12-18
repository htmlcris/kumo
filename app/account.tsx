"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { Eye, EyeOff, LayoutDashboard, LogOut } from "lucide-react";
import { supabase } from "./supabase";

export function useAccount() {
  const [user, setUser] = useState<User | null>(null);
  const [admin, setAdmin] = useState(false);
  const [roleError, setRoleError] = useState(false);
  const version = useRef(0);
  const currentId = useRef<string | undefined>(undefined);

  const verify = useCallback(async () => {
    if (!supabase || !currentId.current) return false;
    const check = ++version.current;
    const { data, error } = await supabase.rpc("kumo_es_admin");
    if (check !== version.current) return false;
    const allowed = !error && data === true;
    setAdmin(allowed);
    setRoleError(!!error);
    return allowed;
  }, []);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user ?? null;
      if (currentId.current !== next?.id) {
        currentId.current = next?.id;
        version.current++;
        setAdmin(false);
        setRoleError(false);
      }
      setUser(next);
    });
    return () => {
      version.current++;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const refresh = () => { if (!document.hidden) void verify(); };
    refresh();
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [user, verify]);
  return { user, admin, verify, roleError };
}

export function Account({ account, openAdmin, close }: {
  account: ReturnType<typeof useAccount>; openAdmin: () => void; close: () => void;
}) {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await supabase.auth.signInWithPassword({
        email: String(form.get("email")).trim(), password: String(form.get("password")),
      });
      if (result.error) setError(result.error.status === 400
        ? "Revisa tu correo y contraseña e inténtalo de nuevo."
        : "No se pudo iniciar sesión. Inténtalo de nuevo en unos minutos.");
    } catch {
      setError("No se pudo conectar. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (!supabase) return;
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      close();
    } catch {
      setError("No se pudo cerrar la sesión. Vuelve a intentarlo.");
    } finally {
      setBusy(false);
    }
  }

  if (account.user) return (
    <div className="account-info">
      <p>{account.user.email}</p>
      {account.roleError && <p role="alert">No se pudo consultar tu rol. <button className="retry" onClick={account.verify}>Reintentar</button></p>}
      {account.admin && <>
        <p className="access-level">Administrador</p>
        <button className="btn" disabled={busy} onClick={openAdmin}><LayoutDashboard /> Panel de control</button>
      </>}
      <button className="sign-out" disabled={busy} onClick={logout}><LogOut /> Cerrar sesión</button>
      {error && <p role="alert">{error}</p>}
    </div>
  );

  return (
    <form className="editor" onSubmit={login}>
      <label>Correo electrónico
        <input type="email" name="email" autoComplete="username" required autoFocus />
      </label>
      <label>Contraseña
        <span className="secret">
          <input type={show ? "text" : "password"} name="password" autoComplete="current-password" required />
          <button className="icon" type="button" aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setShow(!show)}>
            {show ? <EyeOff /> : <Eye />}
          </button>
        </span>
      </label>
      {!supabase && <p role="status">El inicio de sesión aún no está disponible.</p>}
      {error && <p role="alert">{error}</p>}
      <button className="btn" disabled={!supabase || busy}>{busy ? "Iniciando sesión…" : "Iniciar sesión"}</button>
    </form>
  );
}
