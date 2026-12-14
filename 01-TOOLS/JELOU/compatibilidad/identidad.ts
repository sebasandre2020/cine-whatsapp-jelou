import type { Context } from "@jelou/functions";

const numeric = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

// Solo transforma un contexto ya autenticado. No verifica la procedencia de las cabeceras.
export function identity({ company, bot, user }: Context) {
  if (!numeric(company?.id) || !numeric(user?.id)) return null;
  for (const field of [bot?.channel, bot?.id]) {
    if (typeof field !== "string" || !field || /[\s\p{C}]/u.test(field)) {
      return null;
    }
  }
  const channel = JSON.stringify([company.id, bot.channel, bot.id]);
  return channel.length <= 128 ? { channel, contact: String(user.id) } : null;
}
