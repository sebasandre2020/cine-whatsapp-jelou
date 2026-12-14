if (
	typeof $message === "undefined" ||
	typeof $message?.get !== "function" ||
	typeof $memory === "undefined" ||
	typeof $memory?.get !== "function" ||
	typeof $memory?.set !== "function" ||
	$message.get("type") !== "TEXT"
)
	throw new Error("QA");
const text = $message.get("text");
if (
	typeof text !== "string" ||
	text.trim().toLowerCase() !== "cine qa" ||
	$memory.get("cineQaA01", "libre") !== "libre"
)
	throw new Error("QA");
$memory.set("cineQaA01", "usado");
