"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { str } from "@/lib/form-data";

const PAGE = "/admin/statistiques";

// Compte (ou non) un joueur comme licencié du club dans les statistiques.
// « auto » rend la décision à la synchro (fiche FFR, effectif du site).
export async function choisirLicencieDuClub(formData: FormData) {
  const id = Number(str(formData, "ffr_personne_id"));
  const choix = str(formData, "notre_club");
  if (!Number.isSafeInteger(id) || !["auto", "oui", "non"].includes(choix)) {
    redirect(`${PAGE}?error=${encodeURIComponent("Choix invalide.")}`);
  }
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("licencies_ffr")
    .update({
      notre_club: choix === "auto" ? null : choix === "oui",
      updated_at: new Date().toISOString(),
    })
    .eq("ffr_personne_id", id);
  if (error) redirect(`${PAGE}?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/statistiques");
  redirect(PAGE);
}
