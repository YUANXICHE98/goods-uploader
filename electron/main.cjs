// 商品上架助手 · 桌面壳：内嵌静态服务器加载 dist，下载走系统保存框
const { app, BrowserWindow, session, dialog } = require("electron");
const http = require("http");
const fs = require("fs");
const path = require("path");

const DIST = path.join(__dirname, "..", "dist");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

function serveDist() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
      let file = path.normalize(path.join(DIST, urlPath === "/" ? "index.html" : urlPath));
      if (!file.startsWith(DIST)) {
        res.writeHead(403);
        res.end();
        return;
      }
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, "index.html");
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

let mainWindow = null;
let portPromise = null;

async function createWindow() {
  if (!portPromise) portPromise = serveDist();
  const { port } = await portPromise;

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1100,
    minHeight: 720,
    title: "商品上架助手",
    backgroundColor: "#f4f4f5",
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  mainWindow.loadURL(`http://127.0.0.1:${port}/`);

  // 上架包 / products.js 下载：弹系统保存框，默认进「下载」
  session.defaultSession.on("will-download", (_event, item) => {
    // 自动化验证通道：不弹框，直接存「下载」
    if (process.env.GOODS_UPLOADER_AUTO_DOWNLOAD) {
      item.setSavePath(path.join(app.getPath("downloads"), item.getFilename()));
      return;
    }
    const p = dialog.showSaveDialogSync(mainWindow, {
      title: "保存到",
      defaultPath: path.join(app.getPath("downloads"), item.getFilename()),
    });
    if (p) item.setSavePath(p);
    else item.cancel();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
