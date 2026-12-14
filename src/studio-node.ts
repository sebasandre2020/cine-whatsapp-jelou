import { cineDemo } from "./cine-demo.ts";

declare const $message: { get(key: "text"): unknown };
declare const $memory: {
	getJson(key: string, fallback: object): unknown;
	setJson(key: string, value: unknown, seconds: number): void;
};
declare const $context: { set(key: string, text: string): void };

const key = "cineDemoV1";
const text = $message.get("text");
const result = cineDemo(
	typeof text === "string" ? text : "",
	$memory.getJson(key, {}),
	Date.now(),
);
$memory.setJson(key, result.state, 3600);
$context.set("cineDemoTexto", result.text);
