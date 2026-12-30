import JSZip from "jszip";

export interface ImgItem {
  key: string;
  file: File;
  url: string;
  name: string;
  /** 仅导入代码（未带图片文件）时为 true：只有路径记录，无图可显示、不进上架包 */
  missing?: boolean;
}

export interface Variant {
  id: string;
  model: string; // 型号 → 商品 id，如 项链-大-金色
  price: string; // 该型号价格
}

export interface Group {
  id: string;
  name: string; // 品名（系列名）
  description: string; // 介绍
  imageKeys: string[]; // 有序媒体列表（图片 + 视频），首张图片 = 封面，全型号共享
  variants: Variant[]; // 一个商品可有多个型号（尺寸 / 颜色 / 款式）
}

const VIDEO_RE = /\.(mp4|mov|webm|m4v|avi|mkv|3gp)$/i;
const IMAGE_RE = /\.(jpe?g|png|webp|gif|avif|svg|bmp|tiff?|heic|heif)$/i;

export function isVideoName(name: string): boolean {
  return VIDEO_RE.test(name);
}

/** 导入入口的文件类型判断：MIME 优先，扩展名兜底（部分视频 MIME 为空） */
export function isMediaFile(f: File): boolean {
  return f.type.startsWith("image/") || f.type.startsWith("video/") || VIDEO_RE.test(f.name) || IMAGE_RE.test(f.name);
}

export function isHeicFile(f: File): boolean {
  return /\.(heic|heif)$/i.test(f.name) || /image\/hei[cf]/i.test(f.type);
}

export function extOf(name: string, video = false): string {
  if (video) {
    const m = VIDEO_RE.exec(name);
    return m ? m[0].toLowerCase() : ".mp4";
  }
  const m = /\.(jpe?g|png|webp|gif|avif)$/i.exec(name);
  return m ? m[0].toLowerCase().replace("jpeg", "jpg") : ".jpg";
}

export function safeId(model: string): string {
  return model.trim().replace(/[\\/:*?"<>|\s]+/g, "-");
}

/** 媒体落盘路径：图片 images/<首型号>-N.jpg，视频 videos/<首型号>-N.mp4，各自连续编号 */
export function mediaPath(prefix: string, img: ImgItem, index: number): string {
  const video = isVideoName(img.name);
  const dir = video ? "videos" : "images";
  return `${dir}/${prefix}${index === 0 ? "" : `-${index + 1}`}${extOf(img.name, video)}`;
}

export function validate(groups: Group[]): string[] {
  const errs: string[] = [];
  if (!groups.length) errs.push("还没有任何分组：先新建分组，把图拖进去。");
  const ids = new Set<string>();
  groups.forEach((g, i) => {
    const label = g.name.trim() || `第 ${i + 1} 组`;
    if (!g.imageKeys.length) errs.push(`「${label}」还没有图片或视频。`);
    if (!g.name.trim()) errs.push(`「${label}」缺少品名。`);
    const filled = g.variants.filter((v) => v.model.trim() || v.price.trim());
    if (!filled.length) errs.push(`「${label}」至少填一个型号（点「添加型号」可加多个）。`);
    g.variants.forEach((v) => {
      if (!v.model.trim() && !v.price.trim()) return; // 完全空的行忽略
      if (!v.model.trim()) {
        errs.push(`「${label}」有一行型号为空：填型号或删掉该行。`);
        return;
      }
      const id = safeId(v.model);
      if (ids.has(id)) errs.push(`型号「${id}」重复了，每个型号必须唯一。`);
      ids.add(id);
      if (v.price.trim() && !/^\d+(\.\d{1,2})?$/.test(v.price.trim()))
        errs.push(`「${label}」型号 ${id} 的价格格式不对（数字，最多两位小数）。`);
    });
  });
  return errs;
}

export interface ProductOut {
  id: string;
  name: string;
  category: string;
  price: number;
  description: string;
  cover: string;
  images: string[];
  videos: string[];
}

/** 每个型号 = 一条商品；同组型号共享品名、介绍与整组媒体（图片 + 视频） */
export function buildProducts(groups: Group[], images: Record<string, ImgItem>, cat: string): ProductOut[] {
  return groups.flatMap((g) => {
    const filled = g.variants.filter((v) => v.model.trim());
    if (!filled.length) return [];
    const prefix = safeId(filled[0].model);
    const pics: string[] = [];
    const vids: string[] = [];
    let pi = 0;
    let vi = 0;
    g.imageKeys.forEach((k) => {
      const img = images[k];
      if (!img) return;
      if (isVideoName(img.name)) vids.push(mediaPath(prefix, img, vi++));
      else pics.push(mediaPath(prefix, img, pi++));
    });
    return filled.map((v) => ({
      id: safeId(v.model),
      name: g.name.trim(),
      category: cat.trim(),
      price: v.price.trim() ? Number(v.price.trim()) : 0,
      description: g.description.trim(),
      cover: pics[0] ?? "",
      images: pics,
      videos: vids,
    }));
  });
}

/** 通用商品列表代码：products.js / products.json，任何商城可直接使用 */
export function generateCode(products: ProductOut[]): string {
  return `// ===== 商品列表 · 由「商品上架助手」生成 ${new Date().toLocaleString("zh-CN")} =====
// 每个型号一条商品：id(型号) / name(品名) / category(品类) / price(价格) / description(介绍)
// 同系列各型号共享媒体：cover = 封面（首张图片），images = 图片，videos = 视频。
// 媒体文件在打包下载的 images/ 与 videos/ 目录里，与这里的路径一一对应。
var PRODUCTS = ${JSON.stringify(products, null, 2)};
`;
}

export async function downloadZip(
  products: ProductOut[],
  groups: Group[],
  images: Record<string, ImgItem>,
  code: string
) {
  const zip = new JSZip();
  groups.forEach((g) => {
    const first = g.variants.find((v) => v.model.trim());
    if (!first) return;
    const prefix = safeId(first.model);
    let pi = 0;
    let vi = 0;
    g.imageKeys.forEach((k) => {
      const img = images[k];
      if (!img || img.missing) return;
      const video = isVideoName(img.name);
      zip.file(mediaPath(prefix, img, video ? vi++ : pi++), img.file);
    });
  });
  zip.file("products.js", code);
  zip.file("products.json", JSON.stringify(products, null, 2));
  zip.file(
    "使用说明.txt",
    "这是通用的商品上架包，不绑定任何特定商城。\n\n" +
      "1. products.js / products.json：每个型号一条商品，含 id(型号)、品名、品类、价格、介绍、封面(cover)、图片(images)与视频(videos)路径；同系列型号共享媒体。\n" +
      "2. images/ 与 videos/ 目录：媒体文件按每组首个型号重命名，图片与视频各自连续编号；HEIC 照片已自动转为 JPG。\n" +
      "3. 接入你的商城：把商品数组合并/替换到商城的商品列表，媒体目录放到商城可访问的对应路径即可。\n" +
      "4. 微信小程序商品页放视频：用原生 video 组件即可，视频建议 MP4（双端都支持）。\n"
  );
  const blob = await zip.generateAsync({ type: "blob" });
  triggerDownload(blob, "商品上架包.zip");
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
