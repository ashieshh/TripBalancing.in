import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf("window.addEventListener('error'");
assert.notEqual(start, -1, "startup error handler must exist");
const end = html.indexOf("</script>", start);
const handler = html.slice(start, end);

assert.ok(handler.includes("document.createElement('strong')"));
assert.ok(handler.includes("document.createTextNode"));
assert.ok(handler.includes("errBox.replaceChildren("));
assert.ok(!handler.includes("innerHTML"), "untrusted startup error text must never be parsed as HTML");
assert.ok(handler.includes("addEventListener('click'"), "reload action must not use inline JavaScript");
console.log("Startup error DOM safety checks passed.");
