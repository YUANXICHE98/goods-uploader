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
  imageKeys: string[]; // 有序，首图 = 封面，全型号共享
  variants: Variant[]; // 一个商品可有多个型号（尺寸 / 颜色 / 款式）
}

export function extOf(name: string): string {
  const m = /\.(jpe?g|png|webp|gif|avif)$/i.exec(name);
  return m ? m[0].toLowerCase().replace("jpeg", "jpg") : ".jpg";
}

export function safeId(model: string): string {
  return model.trim().replace(/[\\/:*?"<>|\s]+/g, "-");
}

/** 图片以商品首个型号为前缀：首图 images/<型号>.jpg，其余 <型号>-2.jpg 依次编号 */
export function imagePath(prefix: string, img: ImgItem, index: number): string {
  return `images/${prefix}${index === 0 ? "" : `-${index + 1}`}${extOf(img.name)}`;
}

export function validate(groups: Group[]): string[] {
  const errs: string[] = [];
  if (!groups.length) errs.push("还没有任何分组：先新建分组，把图拖进去。");
  const ids = new Set<string>();
  groups.forEach((g, i) => {
    const label = g.name.trim() || `第 ${i + 1} 组`;
    if (!g.imageKeys.length) errs.push(`「${label}」还没有图片。`);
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
}

/** 每个型号 = 一条商品；同组型号共享品名、介绍与整组图片 */
export function buildProducts(groups: Group[], images: Record<string, ImgItem>, cat: string): ProductOut[] {
  return groups.flatMap((g) => {
    const filled = g.variants.filter((v) => v.model.trim());
    if (!filled.length) return [];
    const prefix = safeId(filled[0].model);
    const pics = g.imageKeys.map((k, i) => imagePath(prefix, images[k], i));
    return filled.map((v) => ({
      id: safeId(v.model),
      name: g.name.trim(),
      category: cat.trim(),
      price: v.price.trim() ? Number(v.price.trim()) : 0,
      description: g.description.trim(),
      cover: pics[0] ?? "",
      images: pics,
    }));
  });
}

/** 通用商品列表代码：products.js / products.json，任何商城可直接使用 */
export function generateCode(products: ProductOut[]): string {
  return `// ===== 商品列表 · 由「商品上架助手」生成 ${new Date().toLocaleString("zh-CN")} =====
// 每个型号一条商品：id(型号) / name(品名) / category(品类) / price(价格) / description(介绍)
// 同系列各型号共享 cover 与 images（首图即封面）。
// 图片在打包下载的 images/ 目录里，与这里的路径一一对应。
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
    g.imageKeys.forEach((k, i) => {
      const img = images[k];
      if (img && !img.missing) zip.file(imagePath(prefix, img, i), img.file);
    });
  });
  zip.file("products.js", code);
  zip.file("products.json", JSON.stringify(products, null, 2));
  zip.file(
    "使用说明.txt",
    "这是通用的商品上架包，不绑定任何特定商城。\n\n" +
      "1. products.js / products.json：每个型号一条商品，含 id(型号)、品名、品类、价格、介绍、封面与全部图片路径；同系列型号共享图片。\n" +
      "2. images/ 目录：商品图片按每组首个型号重命名——封面 <型号>.jpg，其余 <型号>-2.jpg 依次编号。\n" +
      "3. 接入你的商城：把商品数组合并/替换到商城的商品列表，图片目录放到商城可访问的对应路径即可。\n"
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
