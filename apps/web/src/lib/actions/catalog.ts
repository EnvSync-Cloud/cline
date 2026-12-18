"use server";

import { searchCatalog } from "@cline/db";
import { actorId } from "../action-context";

export async function searchCatalogAction(query: string) {
  await actorId();
  return searchCatalog(query);
}
