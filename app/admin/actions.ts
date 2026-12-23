"use server";

import { redirect } from "next/navigation";
import { signIn, signOut } from "../../lib/admin";

export async function enter(_previous: string | null, data: FormData) {
  if (!(await signIn(data.get("key")))) return "Chave inválida.";
  redirect("/");
}

export async function leave() {
  await signOut();
  redirect("/");
}
