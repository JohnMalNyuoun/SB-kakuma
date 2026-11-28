import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("./dist/", import.meta.url));
const contentTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".webp", "image/webp"],
  [".woff2", "font/woff2"]
]);

function sendText(response, statusCode, message) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(message);
}

const server = createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    sendText(response, 405, "Method not allowed.");
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(
      new URL(request.url ?? "/", "http://localhost").pathname
    );
  } catch {
    sendText(response, 400, "Invalid request path.");
    return;
  }

  const requestedFile = resolve(root, `.${pathname}`);
  const relativePath = relative(root, requestedFile);
  if (relativePath.startsWith("..") || isAbsolute(relativePath)) {
    sendText(response, 404, "Not found.");
    return;
  }

  let filePath = requestedFile;
  try {
    if ((await stat(filePath)).isDirectory()) {
      filePath = resolve(filePath, "index.html");
    }
  } catch {
    if (pathname.startsWith("/assets/")) {
      sendText(response, 404, "Not found.");
      return;
    }
    filePath = resolve(root, "index.html");
  }

  try {
    const body = await readFile(filePath);
    response.writeHead(200, {
      "Cache-Control": pathname.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : "no-cache",
      "Content-Type":
        contentTypes.get(extname(filePath)) ?? "application/octet-stream",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch {
    sendText(response, 500, "The web application could not serve this request.");
  }
});

const port = Number(process.env.PORT ?? "8080");
server.listen(port, "0.0.0.0");
