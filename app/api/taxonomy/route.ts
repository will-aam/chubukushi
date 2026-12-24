import { denyUnauthorizedMutation } from "../../../lib/admin";
import { changeTaxonomy } from "../../../lib/taxonomy";
import { InputError } from "../../../lib/study-input";

export async function POST(request: Request) {
  const denied = await denyUnauthorizedMutation(request);
  if (denied) return denied;
  try {
    const data = await request.json().catch(() => null);
    const action = data?.action;
    const category = typeof data?.category === "string" ? data.category.trim() : "";
    const subcategory = typeof data?.subcategory === "string" ? data.subcategory.trim() : "";
    const nextName = typeof data?.nextName === "string" ? data.nextName.trim() : "";
    if (!category || category.length > 40 || subcategory.length > 60
      || !["add","rename","delete"].includes(action)
      || (action === "rename" && (!nextName || nextName.length > (subcategory ? 60 : 40)))) {
      throw new InputError("Informe um nome válido para a categoria ou subcategoria.");
    }
    return Response.json(await changeTaxonomy({ action, entry: { category, subcategory }, nextName }));
  } catch (error) {
    if (error instanceof InputError) return Response.json({ message: error.message }, { status: 400 });
    return Response.json({ message: "Não foi possível atualizar a organização." }, { status: 500 });
  }
}
