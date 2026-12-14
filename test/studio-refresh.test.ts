import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	mkdtempSync,
	readFileSync,
	rmdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildAgentStudio } from "../src/studio-agent.ts";
import { integrate, type StudioFile } from "../src/studio-integrate.ts";
import { refreshStudio } from "../src/studio-refresh.ts";
import { qaFixture } from "./support/mercado.ts";

const origin = "1.22";
const base = buildAgentStudio({
	origin,
	url: "https://cine-reservas-demo.example.invalid",
	native: true,
});
const v2: StudioFile = {
	workflowName: "Cine WhatsApp Demo V2",
	workflowConfiguration: { hidden: true },
	workflowDefault: false,
	nodes: [
		{ type: "START", title: "Start", id: "START", configuration: {} },
		...base.nodes,
	],
	edges: base.edges.map((e, i) => ({
		...e,
		id: String(i),
		branch:
			e.branch === "Recomendación"
				? "condition:test"
				: e.sourceId === "route" && e.branch === "default"
					? "else"
					: e.branch,
	})),
};
function config(graph: StudioFile, title: string) {
	const found = graph.nodes.find((n) => n.title === title);
	assert.ok(found);
	return found.configuration;
}
const condition = (
	config(v2, "Condicional").conditions as { id?: string }[]
)[0];
assert.ok(condition);
condition.id = "test";
const graph = integrate(v2, qaFixture(), origin);

test("C34 · la actualización solo toca contenido, instrucciones y consulta del agente", () => {
	const target = structuredClone(graph);
	target.nodes.reverse();
	target.edges.reverse();
	config(target, "AI Agent").filesConfig = { enabled: false };
	const [message] = config(target, "Sin respuesta").messages as {
		id?: string;
	}[];
	assert.ok(message);
	message.id = "mensaje-exportado";
	const stale = structuredClone(target);
	for (const n of stale.nodes) {
		if (n.type === "CODE")
			n.configuration.content = `throw Error("nunca ejecutar");\n${n.configuration.content}`;
		if (n.type === "AI_TASK") {
			n.configuration.instructions = "anterior";
			n.configuration.startCommand = "anterior";
		}
	}
	const before = structuredClone(stale);
	const next = refreshStudio(stale);
	assert.deepEqual(stale, before);
	assert.deepEqual(next, target);
	assert.deepEqual(refreshStudio(next), target);
});

test("C34 · un destino alterado se rechaza antes de generar otro archivo", () => {
	const reject = (mutate: (v2: StudioFile) => void) => {
		const unsafe = structuredClone(graph);
		mutate(unsafe);
		assert.throws(() => refreshStudio(unsafe));
	};
	reject((g) => {
		g.workflowDefault = true;
	});
	reject((g) => {
		g.workflowConfiguration.hidden = false;
	});
	reject((g) => {
		g.workflowName = "Cine WhatsApp QA";
	});
	reject((g) => {
		g.nodes.pop();
	});
	reject((g) => {
		g.edges.pop();
	});
	reject((g) => {
		const [a, b] = g.edges;
		assert.ok(a && b);
		a.id = b.id;
	});
	reject((g) => {
		const [a, b] = g.nodes;
		assert.ok(a && b);
		a.id = b.id;
	});
	reject((g) => {
		const edge = g.edges.find(
			(e) => e.sourceId === "respond" && e.branch === "success",
		);
		assert.ok(edge);
		edge.targetId = "turn";
	});
	reject((g) => {
		const edge = g.edges.find((e) => e.branch === "condition:test");
		assert.ok(edge);
		edge.branch = "condition:otro";
	});
	reject((g) => {
		const [a, b] = g.edges.filter((e) => e.branch.startsWith("output:"));
		assert.ok(a && b);
		[a.targetId, b.targetId] = [b.targetId, a.targetId];
	});
	reject((g) => {
		const [rule] = config(g, "¿Resultado verificado?").conditions as {
			terms: { value2: string }[];
		}[];
		assert.ok(rule?.terms[0]);
		rule.terms[0].value2 = "no";
	});
	reject((g) => {
		config(g, "Inventario de prueba").url = "https://otro.invalid";
	});
	reject((g) => {
		config(g, "AI Agent").connections = { tools: ["cobrar"] };
	});
	reject((g) => {
		delete config(g, "AI Agent").endFunction;
	});
	reject((g) => {
		config(g, "Preparar turno").content = "sin origen";
	});
	reject((g) => {
		const c = config(g, "Validar aprobación");
		c.content = String(c.content).replace(
			"cine-session-v2:1.22:",
			"cine-session-v2:2.22:",
		);
	});
	reject((g) => {
		const c = config(g, "Mercado Pago");
		(c.nativeInput as { environment: string }).environment = "LIVE";
		(c.input as { environment: { value: string } }).environment.value = "LIVE";
	});
});

test("C34 · la CLI acepta BOM, conserva la entrada y protege cualquier destino existente", () => {
	const dir = mkdtempSync(join(tmpdir(), "cine-refresh-"));
	const source = join(dir, "original.json");
	const out = join(dir, "nueva.json");
	const run = () =>
		spawnSync(process.execPath, ["src/studio-refresh.ts", source, out], {
			windowsHide: true,
			encoding: "utf8",
		});
	try {
		const data = `\uFEFF${JSON.stringify(graph)}`;
		writeFileSync(source, data);
		const first = run();
		assert.equal(first.status, 0, first.stderr);
		assert.equal(first.stdout, "");
		assert.deepEqual(JSON.parse(readFileSync(out, "utf8")), graph);
		assert.equal(readFileSync(source, "utf8"), data);
		writeFileSync(out, "anterior");
		assert.notEqual(run().status, 0);
		assert.equal(readFileSync(out, "utf8"), "anterior");
		writeFileSync(source, "{marcador_privado");
		const invalid = run();
		assert.notEqual(invalid.status, 0);
		assert.doesNotMatch(invalid.stderr, /marcador_privado/);
	} finally {
		rmSync(source, { force: true });
		rmSync(out, { force: true });
		rmdirSync(dir);
	}
});
