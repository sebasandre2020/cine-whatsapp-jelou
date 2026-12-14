import assert from "node:assert/strict";
import test from "node:test";
import { buildAgentStudio } from "../src/studio-agent.ts";
import { verifyStudioAgent } from "../src/verify-studio-agent.ts";

const origin = "1.22";
const graph = buildAgentStudio({
	origin,
	url: "https://cine-reservas-demo.example.invalid",
});
function fixture() {
	const nodes = structuredClone([
		...graph.nodes,
		{ id: "START", title: "Start", type: "START", configuration: {} },
	]).map((n) => ({ ...n, state: true }));
	const config = (key: string) => {
		const node = nodes.find((n) => n.id === key);
		assert.ok(node);
		return node.configuration;
	};
	const rule = config("route").conditions as { id: string }[];
	assert.ok(rule[0]);
	rule[0].id = "query";
	const edges = graph.edges.map(({ sourceId, branch, targetId }) => {
		let type = branch;
		let sourceHandle = `success-${sourceId}`;
		if (branch === "failed") sourceHandle = `source-error-${sourceId}`;
		else if (sourceId === "START") sourceHandle = "start-START";
		else if (sourceId === "turn" || sourceId === "agent") {
			type = "default";
			sourceHandle = branch === "success" ? sourceId : `${branch}:${sourceId}`;
		} else if (sourceId === "route") {
			type = branch === "default" ? "default" : "success";
			sourceHandle =
				type === "default"
					? "source-error-default-condition:route"
					: "success-query";
		}
		return {
			sourceId,
			targetId,
			type,
			v5_type: type,
			configuration: { sourceHandle },
			state: true,
		};
	});
	return {
		config,
		workflow: {
			nodes,
			edges,
			workflowName: "Cine WhatsApp Demo V2",
			workflowDefault: false,
			workflowConfiguration: { hidden: true },
		},
	};
}

test("C26 · el verificador identifica desvíos incluso con los mismos nodos", () => {
	const { workflow } = fixture();
	verifyStudioAgent(workflow, origin);
	const change = workflow.edges.find(
		(e) => e.sourceId === "agent" && e.targetId === "validate",
	);
	assert.ok(change);
	change.targetId = "respond";
	assert.throws(() => verifyStudioAgent(workflow, origin));
});

test("C26 · los conectores identifican la condición y la expiración efectivas", () => {
	for (const id of ["route", "agent"]) {
		const { workflow } = fixture();
		const edge = workflow.edges.find(
			(e) => e.sourceId === id && e.type === "default",
		);
		assert.ok(edge);
		edge.configuration.sourceHandle = "expire:otro";
		assert.throws(() => verifyStudioAgent(workflow, origin));
	}
});

test("C25 · el verificador rechaza herramientas, memoria, instrucciones o código alterados", () => {
	for (const change of [
		{ connections: { tools: ["test"], mcp: [], datum: [] } },
		{ settings: { messageHistory: { enabled: true } } },
		{ instructions: "otra" },
		{ startCommand: "{{$message.text}}" },
	]) {
		const { workflow, config } = fixture();
		Object.assign(config("agent"), change);
		assert.throws(() => verifyStudioAgent(workflow, origin));
	}
	const { workflow, config } = fixture();
	config("validate").content += "\nthrow Error()";
	assert.throws(() => verifyStudioAgent(workflow, origin));
});
