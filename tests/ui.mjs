import { execFile } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, resolve, sep } from "node:path";
import { promisify } from "node:util";

const require = createRequire(import.meta.url);
const run = promisify(execFile);
const args = process.argv.slice(2);
const suite = args.find(arg => !arg.startsWith("--")) ?? "carga";
if (!["carga", "acceso", "flows"].includes(suite)) throw Error("Prueba desconocida");
const mobile = args.includes("--mobile");
const mock = suite !== "flows";
const root = resolve(".kumo-test");
const host = "127.0.0.1";
const port = 4187;
const origin = `http://${host}:${port}`;
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2",
};

// El servidor vive en este proceso. Reservar primero el puerto impide que una
// segunda ejecución cierre la sesión de la primera o elija otro puerto.
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, origin).pathname);
    const file = resolve(root, "." + (path === "/" ? "/index.html" : path));
    if (!file.startsWith(root + sep)) return res.writeHead(403).end();
    const bytes = await readFile(file);
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" }).end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});

const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) {
  process.on(signal, () => stop.abort());
}

const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1", NO_UPDATE_NOTIFIER: "1" };
async function cli(command, ...params) {
  const closing = command === "close";
  if (!closing) stop.signal.throwIfAborted();
  const { stdout } = await run(process.execPath, [
    require.resolve("@playwright/cli/playwright-cli.js"), "-s=kumo-ui", command, ...params,
  ], {
    windowsHide: true, env, timeout: closing ? 12000 : 90000,
    // Dejar que open registre la sesión antes de cerrarla si llega Ctrl+C.
    signal: command === "run-code" ? stop.signal : undefined,
  });
  if (stdout.includes("### Error")) throw Error(stdout);
  return stdout;
}

async function main() {
  server.listen(port, host);
  await once(server, "listening");
  try {
    await cli("close");
    stop.signal.throwIfAborted();
    console.log("KUMO · Compilando la tienda de prueba");
    await run(process.execPath, [require.resolve("next/dist/bin/next"), "build"], {
      windowsHide: true, timeout: 180000,
      env: {
        ...env, KUMO_UI_TEST: "1",
        NEXT_PUBLIC_SUPABASE_URL: mock ? "https://kumo-test.invalid" : "",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: mock ? "sb_publishable_simulacion_local" : "",
      },
    });
    try {
      await cli("open", origin + "/404.html", "--browser=msedge", "--idle-timeout=30000",
        ...(mobile ? ["--mobile"] : []));
      console.log(`KUMO · ${suite} en ${mobile ? "móvil" : "escritorio"}`);
      if (!mobile) await cli("resize", "1440", "900");
      console.log(await cli("run-code", "--filename=tests/" + suite + ".js"));
    } finally {
      await cli("close");
    }
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
}

try {
  await main();
  stop.signal.throwIfAborted();
} catch (error) {
  if (stop.signal.aborted) console.error("KUMO · Prueba interrumpida");
  else if (error.code === "EADDRINUSE") console.error(`El puerto ${port} está ocupado. Se canceló la prueba.`);
  else console.error(error.stdout || error.stderr || error.message);
  process.exitCode = stop.signal.aborted ? 130 : 1;
}
