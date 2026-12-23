import Link from "next/link";
import { redirect } from "next/navigation";
import { adminConfigured, isAdmin } from "../../lib/admin";
import { LoginForm } from "./login-form";

export default async function AdminPage() {
  if (await isAdmin()) redirect("/");
  return (
    <main className="mx-auto w-full max-w-md px-4 pt-16">
      <Link href="/" className="text-muted hover:text-white">Voltar à biblioteca</Link>
      <section className="mt-4 rounded-xl border border-neutral-800 bg-neutral-900 p-6">
        <h1 className="text-2xl font-extrabold">Área de administração</h1>
        {adminConfigured()
          ? <LoginForm />
          : <p className="mt-4 text-muted">Configure a variável STUDY_ADMIN_KEY para habilitar o acesso de administrador.</p>}
      </section>
    </main>
  );
}
