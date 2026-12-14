import {
	copyFile,
	mkdir,
	mkdtemp,
	readFile,
	writeFile,
} from "node:fs/promises";
import { join } from "node:path";

// Lista cerrada. No empaquetar archivos de cuenta, sondas ni secretos.
export async function stageService() {
	const source = "01-TOOLS/JELOU/compatibilidad";
	await mkdir(".rsc", { recursive: true });
	const cwd = await mkdtemp(".rsc/cine-reservas-");
	await mkdir(join(cwd, "src"));
	for (const module of [
		"auth",
		"catalog",
		"contracts",
		"inventory",
		"reservations",
	]) {
		const file = `src/${module}.ts`;
		await copyFile(file, join(cwd, file));
	}
	for (const file of [
		"deno.json",
		"deno.lock",
		"package.json",
		"identidad.ts",
	]) {
		await copyFile(join(source, file), join(cwd, file));
	}
	const rebase = async (file: string) =>
		(await readFile(join(source, file), "utf8")).replaceAll(
			'"../../../src/',
			'"./src/',
		);
	await writeFile(join(cwd, "index.ts"), await rebase("servicio.ts"));
	await writeFile(
		join(cwd, "jelou.json"),
		JSON.stringify({ function: "cine-reservas-demo", entrypoint: "index.ts" }),
	);
	const test = (await rebase("prueba-servicio.ts")).replace(
		'"./servicio.ts"',
		'"./index.ts"',
	);
	return { cwd, test };
}
