import { define, z } from "@jelou/functions";
import { Pool } from "pg";
import { identity } from "./identidad.ts";
export { identity };

type Actor = NonNullable<ReturnType<typeof identity>>;

// Solo el ensayo local inyecta una lectura. El endpoint no acepta destinos ni comandos.
export function probe(read?: (actor: Actor) => Promise<boolean>) {
  return define({
    name: "cine-compatibilidad-local",
    description:
      "Comprueba el contexto de prueba y el controlador sin exponer datos.",
    input: z.object({}).strict(),
    config: { methods: ["POST"], mcp: false, timeout: 8000 },
    async handler(_input, ctx) {
      const actor = identity(ctx);
      return {
        context: actor !== null,
        driver: typeof Pool === "function",
        available: actor && read ? await read(actor) : null,
      };
    },
  });
}

export default probe();
