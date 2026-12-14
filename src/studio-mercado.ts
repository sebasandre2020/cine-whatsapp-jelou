import { isDeepStrictEqual } from "node:util";

type Bag = Record<string, unknown>;

function check(ok: unknown, field: string): asserts ok {
	if (!ok)
		throw new Error(`Plantilla de Mercado Pago incompatible en ${field}.`);
}

function record(x: unknown): Bag {
	check(x && typeof x === "object" && !Array.isArray(x), "estructura");
	return x as Bag;
}

function only(data: Bag, names: string[]) {
	check(
		Object.keys(data).every((k) => names.includes(k)),
		"atributos no previstos",
	);
}

const identifier = (v: unknown) =>
	typeof v === "string" && /^[a-zA-Z0-9_-]+$/.test(v);

// No heredar eventos de seguimiento ni conexiones adicionales de una plantilla modificada.
const permitted = new Set([
	"app",
	"input",
	"toolType",
	"isInstalled",
	"nativeInput",
	"hiddenFields",
	"selectedTool",
	"isValidConfig",
	"nativeOutputs",
	"nativeVersion",
	"nativeEntityId",
	"selectedToolId",
	"fromIntegration",
	"prefilledInputs",
	"nativeEntityType",
	"nativeIntegrationId",
	"paymentChargesTaxes",
	"paymentDefaultsSeeded",
	"paymentPhonePrefilled",
	"paymentSetupCompleted",
	"userAppInstallationId",
	"variable",
]);

function validateOutputs(outputs: unknown) {
	const expected = [
		"Pago exitoso",
		"Pago pendiente",
		"Mensaje de pago enviado",
		"Pago fallido",
		"Error",
	];
	check(
		Array.isArray(outputs) && outputs.length === expected.length,
		"salidas",
	);
	const ids = new Set<string>();
	for (const [position, displayName] of expected.entries()) {
		const output = record(outputs[position]);
		only(output, ["id", "type", "position", "displayName"]);
		check(
			output.position === position &&
				output.displayName === displayName &&
				output.type === (position < 3 ? "SUCCESS" : "FAILED") &&
				typeof output.id === "string" &&
				identifier(output.id) &&
				!ids.has(output.id),
			"salidas",
		);
		ids.add(output.id);
	}
}

const prefilled = {
	provider: "MERCADOPAGO",
	botId: "{{$bot.id}}",
	botNumber: "{{$bot.phoneNumber}}",
	iva: "1",
	expiration_time: "30",
};

const fixed = {
	...prefilled,
	environment: "DEMO",
	country: "PE",
	currency: "PEN",
	botType: "whatsapp",
	personalizacion: "Si",
	taxableAmount: "0",
};

const dynamic = {
	nonTaxableAmount: "{{$context.cineImporte}}",
	concept: "{{$context.cineConcepto}}",
	metadata: "{{$context.cineReferencia}}",
	text: "{{$context.cineDetalle}}",
	title: "Cine · Pago de prueba",
	buttonText: "Simular pago",
	caption: "Solo prueba. Respeta la hora de vencimiento del apartado.",
	// Número ficticio reservado de NANP. No transmitir el contacto del chat.
	phoneNumber: "1202" + "5550146",
};

// Mantener los identificadores y referencias de la instalación solo en la copia privada.
export function mercadoConfig(qa: unknown): Record<string, unknown> {
	const flow = record(qa);
	check(
		flow.workflowName === "Cine WhatsApp QA" &&
			flow.workflowDefault === false &&
			record(flow.workflowConfiguration).hidden === true &&
			Array.isArray(flow.nodes),
		"flujo de prueba",
	);
	const nodes = flow.nodes.map(record).filter((node) => node.type === "MCP");
	check(
		nodes.length === 1 && nodes[0]?.title === "Mercado Pago",
		"nodo nativo",
	);
	const config = structuredClone(record(nodes[0].configuration));
	check(
		Object.keys(config).every((name) => permitted.has(name)),
		"opciones",
	);
	const tool = record(config.selectedTool);
	only(tool, ["name", "toolType", "nativeEntityId", "nativeEntityType", "id"]);
	only(record(config.app), ["id", "name", "slug", "appId", "iconUrl"]);
	check(
		record(config.app).slug === "mercado-pago" &&
			config.toolType === "native" &&
			tool.name === "Pago WebView" &&
			tool.toolType === "native" &&
			tool.nativeEntityType === "TOOL" &&
			config.nativeEntityType === "TOOL" &&
			typeof config.nativeEntityId === "number" &&
			config.nativeEntityId > 0 &&
			Number.isSafeInteger(config.nativeEntityId) &&
			tool.nativeEntityId === config.nativeEntityId &&
			identifier(config.selectedToolId) &&
			tool.id === config.selectedToolId &&
			typeof config.nativeVersion === "string" &&
			/^\d+$/.test(config.nativeVersion) &&
			identifier(config.nativeIntegrationId) &&
			identifier(config.userAppInstallationId) &&
			config.fromIntegration === true &&
			config.isInstalled === true &&
			config.isValidConfig === true &&
			config.paymentSetupCompleted === true &&
			config.paymentChargesTaxes === false &&
			isDeepStrictEqual(config.prefilledInputs, prefilled),
		"instalación",
	);
	validateOutputs(config.nativeOutputs);
	const fields = record(config.input);
	const native = record(config.nativeInput);
	const keys = [
		...Object.keys(fixed),
		...Object.keys(dynamic),
		"email",
		"mercadoPagoAccessToken",
	];
	check(
		Object.keys(native).length === keys.length &&
			Object.keys(fields).length === keys.length,
		"campos",
	);
	for (const name of keys) {
		const field = record(fields[name]);
		only(field, ["type", "value"]);
		check(
			typeof native[name] === "string" && field.value === native[name],
			"espejos",
		);
	}
	for (const [key, value] of Object.entries(fixed))
		check(native[key] === value, key);
	check(
		native.phoneNumber === "{{$user.phone}}" &&
			typeof native.email === "string" &&
			/^test_user_\d+@testuser\.com$/.test(native.email) &&
			typeof native.mercadoPagoAccessToken === "string" &&
			/^\{\{\$secret\.MERCADO_PAGO_[A-Za-z0-9_]+\}\}$/.test(
				native.mercadoPagoAccessToken,
			),
		"datos de prueba",
	);
	for (const [name, value] of Object.entries(dynamic)) {
		native[name] = value;
		record(fields[name]).value = value;
	}
	config.paymentPhonePrefilled = false;
	config.variable = "cinePagoNativo";
	return config;
}
