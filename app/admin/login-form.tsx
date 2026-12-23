"use client";

import { useActionState } from "react";
import { enter } from "./actions";

export function LoginForm() {
  const [error, submit, pending] = useActionState(enter, null);
  return (
    <form action={submit} className="mt-5 grid gap-3">
      <label className="grid gap-1 text-sm font-bold">
        Chave de acesso
        <input type="password" name="key" autoComplete="current-password" maxLength={512}
          required className="rounded-md border border-neutral-700 bg-black px-3 py-2 text-white" />
      </label>
      {error && <p role="alert" className="text-red-300">{error}</p>}
      <button type="submit" className="button primary justify-self-start" disabled={pending}>{pending ? "Entrando…" : "Entrar"}</button>
    </form>
  );
}
