import assert from "node:assert/strict";
import test from "node:test";
import { mercadoConfig } from "../src/studio-mercado.ts";
import { qaFixture } from "./support/mercado.ts";

test("C27 · clona Pago WebView en DEMO y sincroniza importes, referencia y textos", () => {
	const qa = qaFixture();
	const before = structuredClone(qa);
	const result = mercadoConfig(qa);
	const original = qa.nodes[0].configuration;
	assert.deepEqual(qa, before);
	assert.notEqual(result.nativeOutputs, original.nativeOutputs);
	assert.deepEqual(result.nativeOutputs, original.nativeOutputs);
	assert.equal(result.variable, "cinePagoNativo");
	const expected = {
		...original.nativeInput,
		title: "Cine · Pago de prueba",
		concept: "{{$context.cineConcepto}}",
		text: "{{$context.cineDetalle}}",
		metadata: "{{$context.cineReferencia}}",
		nonTaxableAmount: "{{$context.cineImporte}}",
		phoneNumber: "1202" + "5550146",
		caption: "Solo prueba. Respeta la hora de vencimiento del apartado.",
		buttonText: "Simular pago",
	};
	assert.deepEqual(result.nativeInput, expected);
	for (const [key, value] of Object.entries(expected)) {
		assert.deepEqual((result.input as Record<string, unknown>)[key], {
			...original.input[key],
			value,
		});
	}
	assert.equal(result.paymentPhonePrefilled, false);
	assert.doesNotMatch(JSON.stringify(result), /QA ·|\$user\.phone/);
});

test("C27 · exige QA aislado, instalación y contrato de cinco salidas sin ambigüedad", () => {
	const qa = qaFixture();
	for (const changed of [
		null,
		{ ...qa, workflowName: "Producción" },
		{ ...qa, workflowDefault: true },
		{ ...qa, workflowConfiguration: { hidden: false } },
		{ ...qa, nodes: [] },
		{ ...qa, nodes: [...qa.nodes, ...qa.nodes] },
	])
		assert.throws(() => mercadoConfig(changed));
	type Config = (typeof qa.nodes)[number]["configuration"];
	for (const change of [
		(c: Config) => {
			c.isInstalled = false;
		},
		(c: Config) => {
			c.selectedTool.name = "Otra herramienta";
		},
		(c: Config) => {
			c.userAppInstallationId = "";
		},
		(c: Config) => {
			c.app.slug = "otro";
		},
		(c: Config) => {
			c.selectedToolId = "otro";
		},
		(c: Config) => {
			c.nativeOutputs.pop();
		},
		(c: Config) => {
			const [first, second] = c.nativeOutputs;
			assert.ok(first && second);
			first.id = second.id;
		},
		(c: Config) => {
			const sent = c.nativeOutputs[2];
			assert.ok(sent);
			sent.displayName = "Pago exitoso";
		},
		(c: Config) => {
			const failed = c.nativeOutputs[3];
			assert.ok(failed);
			failed.type = "SUCCESS";
		},
		(c: Config) => {
			c.paymentChargesTaxes = true;
		},
		(c: Config) => {
			c.prefilledInputs.provider = "OTRO";
		},
		(c: Config) => {
			Object.assign(c.prefilledInputs, { environment: "PRODUCTION" });
		},
		(c: Config) => {
			Object.assign(c, { events: [{ payload: "{{$user.phone}}" }] });
		},
		(c: Config) => {
			Object.assign(c.selectedTool, { secret: "datos" });
		},
		(c: Config) => {
			c.nativeInput.mercadoPagoAccessToken =
				"{{$secret.SYNTHETIC_INVENTORY_SIGNING_KEY}}";
			Object.assign(c.input.mercadoPagoAccessToken ?? {}, {
				value: c.nativeInput.mercadoPagoAccessToken,
			});
		},
		(c: Config) => {
			Object.assign(c.input.email ?? {}, { extra: "datos" });
		},
	]) {
		const altered = qaFixture();
		change(altered.nodes[0].configuration);
		assert.throws(() => mercadoConfig(altered));
	}
});

test("C27 · rechaza datos ajenos a DEMO o valores divergentes, incluso en un único espejo", () => {
	for (const [key, value] of Object.entries({
		environment: "PRODUCTION",
		taxableAmount: "1",
		provider: "OTRO",
		currency: "USD",
		country: "EC",
		email: "persona@example.org",
		mercadoPagoAccessToken: "no-es-una-referencia",
		botType: "web",
		phoneNumber: "contacto",
		expiration_time: "60",
		iva: "2",
		desconocido: "extra",
	})) {
		for (const side of ["input", "native", "both"]) {
			const qa = qaFixture();
			const c = qa.nodes[0].configuration;
			if (side !== "native") c.input[key] = { type: "TEXT", value };
			if (side !== "input") c.nativeInput[key] = value;
			assert.throws(() => mercadoConfig(qa), `${key} ${side}`);
		}
	}
});
