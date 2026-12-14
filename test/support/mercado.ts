export function qaFixture() {
	const prefilledInputs = {
		botId: "{{$bot.id}}",
		botNumber: "{{$bot.phoneNumber}}",
		provider: "MERCADOPAGO",
		iva: "1",
		expiration_time: "30",
	};
	const nativeInput: Record<string, string> = {
		...prefilledInputs,
		environment: "DEMO",
		email: "test_user_123@testuser.com",
		botType: "whatsapp",
		currency: "PEN",
		country: "PE",
		taxableAmount: "0",
		nonTaxableAmount: "40",
		personalizacion: "Si",
		mercadoPagoAccessToken: "{{$secret.MERCADO_PAGO_TEST_TOKEN}}",
		phoneNumber: "{{$user.phone}}",
		concept: "QA · película fija",
		title: "QA · título viejo",
		caption: "QA · otro texto",
		buttonText: "QA · pago",
		metadata: "QA · referencia fija",
		text: "QA · butacas fijas",
	};
	const selectedTool = {
		id: "tool-test",
		toolType: "native",
		name: "Pago WebView",
		nativeEntityType: "TOOL",
		nativeEntityId: 123,
	};
	const configuration = {
		app: { slug: "mercado-pago", name: "Mercado Pago" },
		toolType: "native",
		selectedTool,
		selectedToolId: selectedTool.id,
		nativeEntityId: selectedTool.nativeEntityId,
		nativeEntityType: selectedTool.nativeEntityType,
		nativeVersion: "1",
		nativeIntegrationId: "demo-app",
		userAppInstallationId: "demo-installation",
		isInstalled: true,
		isValidConfig: true,
		fromIntegration: true,
		paymentSetupCompleted: true,
		paymentChargesTaxes: false,
		paymentPhonePrefilled: true,
		paymentDefaultsSeeded: true,
		hiddenFields: ["mercadoPagoAccessToken"],
		prefilledInputs,
		nativeInput,
		input: Object.fromEntries(
			Object.entries(nativeInput).map(([key, value]) => [
				key,
				{ value, type: "TEXT" },
			]),
		),
		nativeOutputs: [
			"Pago exitoso",
			"Pago pendiente",
			"Mensaje de pago enviado",
			"Pago fallido",
			"Error",
		].map((displayName, position) => ({
			id: `output-${position}`,
			displayName,
			position,
			type: position < 3 ? "SUCCESS" : "FAILED",
		})),
	};
	return {
		workflowName: "Cine WhatsApp QA",
		workflowDefault: false,
		workflowConfiguration: { hidden: true },
		nodes: [{ type: "MCP", title: "Mercado Pago", configuration }] as const,
	};
}
