import { renderUnicodeCompact } from "uqr";

// Solo las referencias UUID v4 emitidas por el inventario. El comprobante
// de la demo no incluye ni la identidad del comprador ni la orden de pago.
const referenceId =
	/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export function ticketQR(reference: string): string {
	if (typeof reference !== "string" || !referenceId.test(reference)) return "";
	// Dos filas por carácter. Con espacios inseparables el chat conserva
	// cada columna, incluso en las líneas con varias celdas blancas seguidas.
	const code = renderUnicodeCompact(`DEMO-${reference}`, {
		border: 1,
		invert: true,
	}).replaceAll(" ", "\u00a0");
	return ["QR de prueba", "```", code, "```"].join("\n");
}
