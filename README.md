# 商品上架助手（goods-uploader）

给它一文件夹图片，拖一拖、填一填，就变成能接入任何商城的商品列表代码。

## 功能

- 选图片文件夹，或直接把电脑里的图拖进页面
- 拖拽分组：哪几张图是一个商品；首图 = 封面，可排序
- 每个商品：品名、介绍 + 多个型号（尺寸 / 颜色 / 款式，各带价格）
- 自动缓存：图片与填写内容存本机 IndexedDB，刷新不丢；「清空重来」开新一批
- 导出：通用 `products.js` / `products.json`（每个型号一条商品）+ 按型号重命名的图片包
- 导入：`products.js` / `products.json` / 上架包 zip 可再导入，编辑后重新导出

## 网页版

```bash
npm install
npm run dev        # 开发预览
npm run build      # 构建到 dist/
```

## 桌面软件（Mac）

```bash
npm run desktop    # 开发模式启动桌面窗口
npm run pack:mac   # 打包：release/ 下生成 .app 与 .dmg
```

- 桌面壳：`electron/main.cjs`，内嵌静态服务器加载 `dist/`，下载弹系统保存框（默认「下载」目录）
- 自动化验证可设环境变量 `GOODS_UPLOADER_AUTO_DOWNLOAD=1`，下载不弹框直接存「下载」

## 技术

React + TypeScript + Vite + Tailwind + shadcn/ui · @dnd-kit（拖拽）· JSZip（打包）· idb（缓存）· Electron（桌面壳）
