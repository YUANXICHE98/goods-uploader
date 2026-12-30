import JSZip from "jszip";
import type { Group, ImgItem, ProductOut } from "@/lib/mallExport";

/** 导入现有商品代码（products.js / products.json）或上架包 zip，还原为可编辑状态 */

export function parseProducts(text: string, filename: string): ProductOut[] {
  let data: unknown;
  if (/\.json$/i.test(filename)) {
    data = JSON.parse(text);
  } else {
    const start = text.indexOf("[");
    const end = text.lastIndexOf("]");
    if (start < 0 || end <= start)
      throw new Error("没找到商品数组，请使用本工具生成的 products.js / products.json");
    data = JSON.parse(text.slice(start, end + 1));
  }
  if (!Array.isArray(data) || !data.length) throw new Error("商品列表为空或格式不对");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return data.map((p: any, i: number) => {
    if (!p || typeof p !== "object" || (!p.id && !p.name))
      throw new Error(`第 ${i + 1} 条商品缺少 id / name 字段`);
    return {
      id: String(p.id ?? ""),
      name: String(p.name ?? ""),
      category: String(p.category ?? ""),
      price: Number(p.price) || 0,
      description: String(p.description ?? ""),
      cover: String(p.cover ?? ""),
      images: Array.isArray(p.images) ? p.images.map(String) : [],
      videos: Array.isArray(p.videos) ? p.videos.map(String) : [],
    };
  });
}

export async function readUploadZip(file: File): Promise<{ list: ProductOut[]; filesByPath: Record<string, Blob> }> {
  const zip = await JSZip.loadAsync(file);
  const jsonEntry = zip.file("products.json");
  const jsEntry = zip.file("products.js");
  const entry = jsonEntry ?? jsEntry;
  if (!entry) throw new Error("zip 里没有 products.json / products.js，请使用本工具生成的上架包");
  const list = parseProducts(await entry.async("string"), jsonEntry ? "products.json" : "products.js");
  const filesByPath: Record<string, Blob> = {};
  const jobs: Promise<void>[] = [];
  (["images", "videos"] as const).forEach((dir) => {
    zip.folder(dir)?.forEach((path, entry) => {
      if (entry.dir) return;
      jobs.push(
        entry.async("blob").then((blob) => {
          filesByPath[`${dir}/${path}`] = blob;
        })
      );
    });
  });
  await Promise.all(jobs);
  return { list, filesByPath };
}

const basename = (p: string) => p.split("/").pop() || p;

/** 按「品名 + 媒体组合」把平铺的商品还原成分组；同组各条 = 各型号。媒体顺序 = 图片在前、视频在后 */
export function restoreFromProducts(
  list: ProductOut[],
  filesByPath: Record<string, Blob>,
  uid: () => string,
  onFile: (key: string, blob: Blob) => void
): { groups: Group[]; images: Record<string, ImgItem>; cat: string } {
  const images: Record<string, ImgItem> = {};
  const byPath: Record<string, string> = {}; // 路径 → imageKey（共享去重）
  const buckets = new Map<string, ProductOut[]>();
  list.forEach((p) => {
    const sig = `${p.name}@@${p.images.join("|")}@@${p.videos.join("|")}`;
    const arr = buckets.get(sig) ?? [];
    arr.push(p);
    buckets.set(sig, arr);
  });
  const groups: Group[] = [];
  buckets.forEach((items) => {
    const paths = [...items[0].images, ...items[0].videos];
    const imageKeys = paths.map((path) => {
      if (byPath[path]) return byPath[path];
      const key = uid();
      byPath[path] = key;
      const blob = filesByPath[path];
      if (blob) onFile(key, blob);
      images[key] = {
        key,
        name: basename(path),
        file: (blob ?? new File([], basename(path))) as File,
        url: blob ? URL.createObjectURL(blob) : "",
        missing: !blob,
      };
      return key;
    });
    groups.push({
      id: uid(),
      name: items[0].name,
      description: items[0].description,
      imageKeys,
      variants: items.map((p) => ({ id: uid(), model: p.id, price: p.price ? String(p.price) : "" })),
    });
  });
  return { groups, images, cat: list[0]?.category ?? "" };
}
