import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { createServer as createViteServer } from "vite";
import { emptyState, type JourneyState } from "../domain/types.ts";

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT) || 8787;
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const dbPath = process.env.HUMAN_HUD_DB || join(root, "data", "human-hud.sqlite");

if (HOST !== "127.0.0.1" && HOST !== "localhost" && HOST !== "::1") {
  throw new Error("Local refuses non-loopback binds");
}

mkdirSync(dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec("CREATE TABLE IF NOT EXISTS store (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL)");

function load(): JourneyState {
  const row = db.prepare("SELECT json FROM store WHERE id = 1").get() as { json: string } | undefined;
  if (!row) return emptyState();
  try {
    return JSON.parse(row.json) as JourneyState;
  } catch {
    return emptyState();
  }
}

function save(state: JourneyState) {
  db.prepare("INSERT INTO store (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json").run(
    JSON.stringify(state),
  );
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const vite = await createViteServer({
  root: join(root, "src/client"),
  server: { middlewareMode: true, host: HOST, allowedHosts: ["localhost", "127.0.0.1"] },
  appType: "spa",
  plugins: [
    {
      name: "local-deploy",
      transformIndexHtml(html) {
        return html.replace('data-deploy="demo"', 'data-deploy="local"');
      },
    },
  ],
});

const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const host = req.headers.host ?? "";
  const hostname = host.split(":")[0];
  if (hostname !== "127.0.0.1" && hostname !== "localhost") {
    res.statusCode = 403;
    res.end("Local accepts this machine only");
    return;
  }
  const url = req.url ?? "/";
  if (url === "/api/state" && req.method === "GET") {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(load()));
    return;
  }
  if (url === "/api/state" && req.method === "PUT") {
    try {
      const body = JSON.parse(await readBody(req)) as JourneyState;
      save(body);
      res.statusCode = 204;
      res.end();
    } catch {
      res.statusCode = 400;
      res.end("bad state");
    }
    return;
  }
  vite.middlewares(req, res, () => {
    res.statusCode = 404;
    res.end("not found");
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Human HUD Local http://${HOST}:${PORT}`);
  console.log(`SQLite ${dbPath}`);
});
