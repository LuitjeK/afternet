"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, register, type FormState } from "@/server/authActions";

function Frame({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="brand" style={{ padding: "0 0 22px" }}><b>AFTERNET</b><span>first contact</span></div>
        <section className="panel" style={{ padding: 22 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>{title}</h1>
          <p className="muted" style={{ margin: "6px 0 6px" }}>{sub}</p>
          {children}
        </section>
      </div>
    </main>
  );
}

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(login, undefined);
  return (
    <Frame title="Reconnect" sub="The universe kept moving while you were away.">
      <form action={action}>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required className="field" />
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="field" />
        {state?.error && <p className="err" role="alert">{state.error}</p>}
        <button className="btn primary" style={{ width: "100%", marginTop: 18 }} disabled={pending}>{pending ? "Connecting…" : "Enter AFTERNET"}</button>
      </form>
      <p className="muted" style={{ fontSize: 14, marginTop: 16 }}>Have an invite code? <Link className="teal" href="/register">Create your alias</Link></p>
    </Frame>
  );
}

export function RegisterForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(register, undefined);
  return (
    <Frame title="Choose your alias" sub="Nobody here needs your real name. Your alias is how the universe will remember you.">
      <form action={action}>
        <label htmlFor="code">Invite code</label>
        <input id="code" name="code" required className="field mono" autoComplete="off" />
        <label htmlFor="alias">Alias</label>
        <input id="alias" name="alias" required minLength={3} maxLength={16} pattern="[A-Za-z0-9_\-]{3,16}" className="field mono" autoComplete="nickname" />
        <label htmlFor="email">Email <span style={{ fontSize: 12 }}>(only for logging in, never shown)</span></label>
        <input id="email" name="email" type="email" autoComplete="email" required className="field" />
        <label htmlFor="password">Password <span style={{ fontSize: 12 }}>(at least 10 characters)</span></label>
        <input id="password" name="password" type="password" minLength={10} autoComplete="new-password" required className="field" />
        {state?.error && <p className="err" role="alert">{state.error}</p>}
        <button className="btn primary" style={{ width: "100%", marginTop: 18 }} disabled={pending}>{pending ? "Assigning a planet…" : "Enter the universe"}</button>
      </form>
      <p className="muted" style={{ fontSize: 14, marginTop: 16 }}>Already have an alias? <Link className="teal" href="/login">Log in</Link></p>
    </Frame>
  );
}
