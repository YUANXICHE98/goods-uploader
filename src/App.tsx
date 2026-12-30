import { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import heic2any from "heic2any";
import {
  buildProducts,
  downloadZip,
  generateCode,
  isHeicFile,
  isMediaFile,
  isVideoName,
  triggerDownload,
  validate,
  type Group,
  type ImgItem,
  type ProductOut,
} from "@/lib/mallExport";
import { clearCache, getFile, loadState, saveFile, saveState } from "@/lib/cache";
import { parseProducts, readUploadZip, restoreFromProducts } from "@/lib/importProducts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const POOL = "pool";
const NEW_GROUP = "__new__";
let seq = 0;
const uid = () => `g${Date.now().toString(36)}-${seq++}`;

/* ---------- 图片缩略图（可拖拽） ---------- */
function Thumb({
  img,
  cover,
  onRemove,
  onMove,
}: {
  img: ImgItem;
  cover?: boolean;
  onRemove?: () => void;
  onMove?: (dir: -1 | 1) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: img.key });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={`group relative w-24 shrink-0 cursor-grab select-none active:cursor-grabbing ${
        isDragging ? "opacity-30" : ""
      }`}
      title={img.name}
    >
      {img.missing ? (
        <div className="flex h-24 w-24 items-center justify-center rounded-lg border border-dashed border-zinc-300 bg-zinc-100 px-1 text-center text-[10px] leading-4 text-zinc-400">
          仅路径记录
          <br />
          无文件
        </div>
      ) : isVideoName(img.name) ? (
        <div className="relative">
          <video
            src={img.url}
            className="h-24 w-24 rounded-lg border border-zinc-200 object-cover"
            muted
            playsInline
            preload="metadata"
            onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
            onMouseLeave={(e) => {
              e.currentTarget.pause();
              e.currentTarget.currentTime = 0;
            }}
          />
          <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 py-0.5 text-[10px] text-white">
            视频
          </span>
        </div>
      ) : (
        <img
          src={img.url}
          alt={img.name}
          className="h-24 w-24 rounded-lg border border-zinc-200 object-cover"
          draggable={false}
        />
      )}
      {cover && (
        <span className="absolute left-1 top-1 rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-medium text-white">
          封面
        </span>
      )}
      <div className="mt-1 truncate text-[11px] text-zinc-500">{img.name}</div>
      {(onRemove || onMove) && (
        <div
          className="absolute right-1 top-1 hidden gap-1 group-hover:flex"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {onMove && (
            <>
              <button
                className="rounded bg-white/95 px-1 text-xs shadow border border-zinc-200 hover:bg-zinc-100"
                onClick={() => onMove(-1)}
                aria-label="前移"
              >
                ←
              </button>
              <button
                className="rounded bg-white/95 px-1 text-xs shadow border border-zinc-200 hover:bg-zinc-100"
                onClick={() => onMove(1)}
                aria-label="后移"
              >
                →
              </button>
            </>
          )}
          {onRemove && (
            <button
              className="rounded bg-white/95 px-1 text-xs shadow border border-zinc-200 hover:bg-red-50 hover:text-red-600"
              onClick={onRemove}
              aria-label="移出分组"
            >
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- 拖放容器：组内图片拖拽 + 直接拖入外部图片文件 ---------- */
function DropZone({
  id,
  className,
  children,
  onFiles,
}: {
  id: string;
  className?: string;
  children: React.ReactNode;
  onFiles?: (files: File[]) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const [fileOver, setFileOver] = useState(false);
  const isFileDrag = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");
  return (
    <div
      ref={setNodeRef}
      className={`${className ?? ""} transition-colors ${
        isOver || fileOver ? "ring-2 ring-teal-600 bg-teal-50/60" : ""
      }`}
      onDragOver={(e) => {
        if (onFiles && isFileDrag(e)) {
          e.preventDefault();
          e.stopPropagation();
          setFileOver(true);
        }
      }}
      onDragLeave={() => setFileOver(false)}
      onDrop={(e) => {
        if (!onFiles || !isFileDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setFileOver(false);
        const files = Array.from(e.dataTransfer.files).filter(isMediaFile);
        if (files.length) onFiles(files);
      }}
    >
      {children}
    </div>
  );
}

/* ---------- 步骤条 ---------- */
function Steps({ current }: { current: 1 | 2 | 3 }) {
  const items = [
    { n: 1, t: "导入图片", d: "选图片文件夹，或直接把图片 / 视频拖进页面" },
    { n: 2, t: "拖图分组 · 填信息", d: "哪几张图是一个商品；一个商品可添加多个型号" },
    { n: 3, t: "导出代码和图片", d: "每个型号一条商品，接入任何商城" },
  ] as const;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {items.map((s) => {
        const done = s.n < current;
        const active = s.n === current;
        return (
          <div
            key={s.n}
            className={`flex items-start gap-3 rounded-xl border p-4 ${
              active
                ? "border-teal-600 bg-teal-50/50"
                : done
                  ? "border-zinc-200 bg-white"
                  : "border-zinc-200 bg-zinc-50"
            }`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                active ? "bg-teal-700 text-white" : done ? "bg-teal-100 text-teal-800" : "bg-zinc-200 text-zinc-500"
              }`}
            >
              {done ? "✓" : s.n}
            </span>
            <div>
              <div className={`text-sm font-semibold ${active ? "text-teal-800" : "text-zinc-700"}`}>{s.t}</div>
              <div className="mt-0.5 text-xs leading-5 text-zinc-500">{s.d}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- 主页面 ---------- */
export default function App() {
  const [images, setImages] = useState<Record<string, ImgItem>>({});
  const [pool, setPool] = useState<string[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [cat, setCat] = useState("");
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [copied, setCopied] = useState(false);
  const [zipping, setZipping] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const hydrated = useRef(false);
  const [restored, setRestored] = useState(false);

  // 启动时恢复上次未完成的图片与表单
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const state = await loadState();
        if (state && !cancelled) {
          const rebuilt: Record<string, ImgItem> = {};
          await Promise.all(
            state.images.map(async ({ key, name }) => {
              const blob = await getFile(key);
              if (blob) rebuilt[key] = { key, file: blob as File, url: URL.createObjectURL(blob), name };
            })
          );
          setImages(rebuilt);
          setPool(state.pool.filter((k) => rebuilt[k]));
          setGroups(
            state.groups.map((g) => ({ ...g, imageKeys: g.imageKeys.filter((k) => rebuilt[k]) }))
          );
          setCat(state.cat);
        }
      } catch {
        // 缓存不可用时静默降级为不持久化
      } finally {
        if (!cancelled) {
          hydrated.current = true;
          setRestored(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 每次操作后自动保存（防抖 400ms，恢复完成前不写）
  useEffect(() => {
    if (!hydrated.current) return;
    const t = setTimeout(() => {
      saveState({
        pool,
        groups,
        cat,
        images: Object.values(images).map(({ key, name }) => ({ key, name })),
      }).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [pool, groups, cat, images]);

  const totalImgs = pool.length + groups.reduce((n, g) => n + g.imageKeys.length, 0);
  const started = totalImgs > 0 || groups.length > 0;
  const activeImg = activeKey ? images[activeKey] : null;
  const containerOf = useMemo(() => {
    const map: Record<string, string> = {};
    pool.forEach((k) => (map[k] = POOL));
    groups.forEach((g) => g.imageKeys.forEach((k) => (map[k] = g.id)));
    return map;
  }, [pool, groups]);

  // 拖到页面空白处时阻止浏览器直接打开图片
  useEffect(() => {
    const prevent = (e: DragEvent) => e.preventDefault();
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", prevent);
    return () => {
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", prevent);
    };
  }, []);

  async function importFiles(rawFiles: File[], target: string = POOL) {
    let files = rawFiles.filter(isMediaFile);
    if (!files.length) return;
    // HEIC / HEIF（iPhone 照片）自动转 JPG，预览和导出都正常
    const heicCount = files.filter(isHeicFile).length;
    if (heicCount) {
      const converted: File[] = [];
      for (const f of files) {
        if (!isHeicFile(f)) {
          converted.push(f);
          continue;
        }
        try {
          const out = await heic2any({ blob: f, toType: "image/jpeg", quality: 0.92 });
          const blob = Array.isArray(out) ? out[0] : out;
          converted.push(new File([blob], f.name.replace(/\.(heic|heif)$/i, ".jpg"), { type: "image/jpeg" }));
        } catch {
          window.alert(`「${f.name}」HEIC 转换失败，已跳过。可先导出为 JPG 再导入。`);
        }
      }
      files = converted;
    }
    if (!files.length) return;
    const added: ImgItem[] = files.map((f) => {
      const key = uid();
      saveFile(key, f).catch(() => {});
      return { key, file: f, url: URL.createObjectURL(f), name: f.name };
    });
    const keys = added.map((img) => img.key);
    setImages((prev) => {
      const next = { ...prev };
      added.forEach((img) => (next[img.key] = img));
      return next;
    });
    if (target === POOL) setPool((p) => [...p, ...keys]);
    else if (target === NEW_GROUP) newGroup(keys);
    else setGroups((gs) => gs.map((g) => (g.id === target ? { ...g, imageKeys: [...g.imageKeys, ...keys] } : g)));
  }

  // 导入现有 products 代码 / 上架包，还原为可编辑状态
  async function importCodeFiles(list: FileList | null) {
    const f = list?.[0];
    if (!f) return;
    if (started && !window.confirm("导入会替换当前页面的图片和填写内容（本机缓存也会一起替换），继续？")) return;
    try {
      let parsed;
      let filesByPath: Record<string, Blob> = {};
      if (/\.zip$/i.test(f.name)) {
        const r = await readUploadZip(f);
        parsed = r.list;
        filesByPath = r.filesByPath;
      } else {
        parsed = parseProducts(await f.text(), f.name);
      }
      const restored = restoreFromProducts(parsed, filesByPath, uid, (key, blob) => {
        saveFile(key, blob).catch(() => {});
      });
      Object.values(images).forEach((img) => img.url && URL.revokeObjectURL(img.url));
      setImages(restored.images);
      setGroups(restored.groups);
      setPool([]);
      setCat(restored.cat);
    } catch (e) {
      window.alert("导入失败：" + (e instanceof Error ? e.message : String(e)));
    }
  }

  function newGroup(imageKeys: string[] = []) {
    const g: Group = {
      id: uid(),
      name: "",
      description: "",
      imageKeys,
      variants: [{ id: uid(), model: "", price: "" }],
    };
    setGroups((gs) => [...gs, g]);
    return g.id;
  }

  function removeFromAll(key: string) {
    setPool((p) => p.filter((k) => k !== key));
    setGroups((gs) => gs.map((g) => ({ ...g, imageKeys: g.imageKeys.filter((k) => k !== key) })));
  }

  function insertInto(container: string, key: string, beforeKey?: string) {
    if (container === NEW_GROUP) {
      removeFromAll(key);
      newGroup([key]);
      return;
    }
    removeFromAll(key);
    const insert = (arr: string[]) => {
      const next = [...arr];
      const idx = beforeKey ? next.indexOf(beforeKey) : -1;
      if (idx >= 0) next.splice(idx, 0, key);
      else next.push(key);
      return next;
    };
    if (container === POOL) setPool((p) => insert(p));
    else setGroups((gs) => gs.map((g) => (g.id === container ? { ...g, imageKeys: insert(g.imageKeys) } : g)));
  }

  function onDragStart(e: DragStartEvent) {
    setActiveKey(String(e.active.id));
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveKey(null);
    const key = String(e.active.id);
    const over = e.over;
    if (!over) return;
    const overId = String(over.id);
    if (overId === key) return;
    if (overId === POOL || overId === NEW_GROUP || groups.some((g) => g.id === overId)) {
      insertInto(overId, key);
    } else if (containerOf[overId]) {
      insertInto(containerOf[overId], key, overId);
    }
  }

  function updateGroup(id: string, patch: Partial<Group>) {
    setGroups((gs) => gs.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function updateVariant(g: Group, vid: string, patch: Partial<Group["variants"][number]>) {
    updateGroup(g.id, { variants: g.variants.map((v) => (v.id === vid ? { ...v, ...patch } : v)) });
  }

  function addVariant(g: Group) {
    updateGroup(g.id, { variants: [...g.variants, { id: uid(), model: "", price: "" }] });
  }

  function removeVariant(g: Group, vid: string) {
    if (g.variants.length <= 1) {
      updateVariant(g, vid, { model: "", price: "" });
      return;
    }
    updateGroup(g.id, { variants: g.variants.filter((v) => v.id !== vid) });
  }

  function moveInGroup(g: Group, key: string, dir: -1 | 1) {
    const arr = [...g.imageKeys];
    const i = arr.indexOf(key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    updateGroup(g.id, { imageKeys: arr });
  }

  function deleteGroup(g: Group) {
    setPool((p) => [...p, ...g.imageKeys]);
    setGroups((gs) => gs.filter((x) => x.id !== g.id));
  }

  async function resetAll() {
    if (!window.confirm("清空当前所有图片和填写的内容，重新开始？（已下载的上架包不受影响）")) return;
    await clearCache().catch(() => {});
    Object.values(images).forEach((img) => URL.revokeObjectURL(img.url));
    setImages({});
    setPool([]);
    setGroups([]);
    setCat("");
    setOpen(false);
  }

  function onSave() {
    const errs = validate(groups);
    setErrors(errs);
    setCopied(false);
    if (!errs.length) {
      const list = buildProducts(groups, images, cat);
      setProducts(list);
      setCode(generateCode(list));
    }
    setOpen(true);
  }

  async function copyCode() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
  }

  async function onZip() {
    setZipping(true);
    try {
      await downloadZip(products, groups, images, code);
    } finally {
      setZipping(false);
    }
  }

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
      <div className="min-h-dvh bg-zinc-100 text-zinc-900">
        {/* 顶栏：一句话说清这个工具是干什么的 */}
        <header className="border-b border-zinc-200 bg-white">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-4 gap-y-2 px-6 py-4">
            <div>
              <h1 className="text-xl font-bold">商品上架助手</h1>
              <p className="mt-0.5 text-sm text-zinc-500">
                给它一文件夹图片，拖一拖、填一填，就变成能接入商城的商品列表代码
              </p>
            </div>
            {started && (
              <div className="ml-auto flex items-center gap-2">
                <span className="text-xs text-teal-700">{restored ? "内容自动保存在本机，刷新不丢" : ""}</span>
                <span className="text-sm text-zinc-500">
                  {totalImgs} 张图 · {groups.length} 个商品
                </span>
                <Button variant="outline" onClick={() => codeRef.current?.click()} title="导入 products.js / products.json / 上架包 zip，编辑后再导出">
                  导入代码
                </Button>
                <Button variant="outline" onClick={() => fileRef.current?.click()}>
                  追加图片
                </Button>
                <Button variant="outline" className="text-zinc-500 hover:text-red-600" onClick={resetAll}>
                  清空重来
                </Button>
                <Button className="bg-teal-700 hover:bg-teal-800" onClick={onSave}>
                  ③ 保存 · 导出代码
                </Button>
              </div>
            )}
          </div>
        </header>

        <input
          ref={fileRef}
          type="file"
          className="hidden"
          // @ts-expect-error 非标准属性：选择整个文件夹
          webkitdirectory=""
          multiple
          onChange={(e) => {
            importFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />

        <input
          ref={codeRef}
          type="file"
          className="hidden"
          accept=".js,.json,.zip"
          onChange={(e) => {
            importCodeFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <main className="mx-auto max-w-[1440px] space-y-6 px-6 py-6">
          <Steps current={!started ? 1 : 2} />

          {!started ? (
            /* 首屏：选文件夹，或直接把图拖进来；也可导入已有代码 */
            <div className="space-y-4">
            <DropZone id={POOL} onFiles={(files) => importFiles(files)}>
              <button
                className="flex w-full flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-teal-600/40 bg-white py-24 transition-colors hover:border-teal-600 hover:bg-teal-50/40 focus-visible:outline-2 focus-visible:outline-teal-700"
                onClick={() => fileRef.current?.click()}
              >
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-teal-700 text-3xl text-white">
                  ①
                </span>
                <span className="text-lg font-semibold text-zinc-800">
                  点击选择图片文件夹，或直接把图片 / 视频拖到这里
                </span>
                <span className="max-w-md text-center text-sm leading-6 text-zinc-500">
                  导入后，把属于同一个商品的几张图拖成一组，填品名、介绍，
                  点「添加型号」给同款的大小号、不同颜色各建一个型号，最后导出商品列表代码和整理好的图片。
                  图片和填写的内容都会自动保存在本机，刷新、关掉再打开都不会丢。
                </span>
              </button>
            </DropZone>
            <div className="flex justify-center">
              <button
                className="text-sm text-zinc-500 underline decoration-zinc-300 underline-offset-4 hover:text-teal-700"
                onClick={() => codeRef.current?.click()}
              >
                已有商品代码？导入 products.js / .json / 上架包 zip，编辑后再导出
              </button>
            </div>
          </div>
        ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
              {/* 未分组图片池 */}
              <section>
                <h2 className="mb-2 text-sm font-medium text-zinc-600">
                  待分组的图片（{pool.length}）· 按住图片拖到右边
                </h2>
                <DropZone
                  id={POOL}
                  onFiles={(files) => importFiles(files)}
                  className="min-h-[300px] rounded-xl border border-dashed border-zinc-300 bg-white p-3"
                >
                  {pool.length === 0 ? (
                    <div className="flex h-64 w-full flex-col items-center justify-center gap-2 text-sm text-zinc-400">
                      <span className="text-3xl">＋</span>
                      把外部图片拖到这里，或
                      <button className="text-teal-700 underline" onClick={() => fileRef.current?.click()}>
                        点这里追加图片
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      {pool.map((k) => (
                        <Thumb key={k} img={images[k]} />
                      ))}
                    </div>
                  )}
                </DropZone>
                <p className="mt-2 text-xs leading-5 text-zinc-400">
                  一组 = 一个商品，图片和视频都能放。首张图片是封面，可拖动排序；也可以把电脑里的图直接拖进任意分组。iPhone 的 HEIC 照片会自动转成 JPG。
                </p>
              </section>

              {/* 分组区 */}
              <section className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-sm font-medium text-zinc-700">这批图是什么品类？</label>
                  <Input
                    value={cat}
                    onChange={(e) => setCat(e.target.value)}
                    className="w-48"
                    placeholder="如：首饰、祭扫、家居…"
                  />
                  <span className="text-xs text-zinc-400">会写进每个商品的 category 字段</span>
                </div>

                {groups.map((g, gi) => (
                  <div key={g.id} className="rounded-xl border border-zinc-200 bg-white p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-700">商品 {gi + 1}</span>
                      <span className="text-xs text-zinc-400">
                        {g.imageKeys.length} 张图 · {g.variants.filter((v) => v.model.trim()).length} 个型号
                      </span>
                      <button
                        className="ml-auto text-xs text-zinc-400 hover:text-red-600"
                        onClick={() => deleteGroup(g)}
                      >
                        解散此组（图退回待分组）
                      </button>
                    </div>
                    <DropZone
                      id={g.id}
                      onFiles={(files) => importFiles(files, g.id)}
                      className="mb-4 flex min-h-[120px] flex-wrap gap-3 rounded-lg border border-dashed border-zinc-200 bg-zinc-50 p-3"
                    >
                      {g.imageKeys.length === 0 && (
                        <div className="flex w-full items-center justify-center text-sm text-zinc-400">
                          把这个商品的图片 / 视频拖到这里（也可以直接从电脑里拖进来）
                        </div>
                      )}
                      {g.imageKeys.map((k) => (
                        <Thumb
                          key={k}
                          img={images[k]}
                          cover={k === g.imageKeys.find((x) => !isVideoName(images[x]?.name ?? ""))}
                          onRemove={() => insertInto(POOL, k)}
                          onMove={(dir) => moveInGroup(g, k, dir)}
                        />
                      ))}
                    </DropZone>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1 text-xs text-zinc-500">
                        品名 *（系列名，各型号共用）
                        <Input
                          value={g.name}
                          onChange={(e) => updateGroup(g.id, { name: e.target.value })}
                          placeholder="如 星辰项链"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-xs text-zinc-500 sm:row-span-2">
                        介绍（各型号共用）
                        <Textarea
                          value={g.description}
                          onChange={(e) => updateGroup(g.id, { description: e.target.value })}
                          placeholder="这个商品的材质、工艺、规格、卖点…"
                          className="flex-1"
                          rows={3}
                        />
                      </label>
                      <div className="flex flex-col gap-2">
                        <span className="text-xs text-zinc-500">型号 *（尺寸 / 颜色 / 款式，每个型号一条商品）</span>
                        {g.variants.map((v) => (
                          <div key={v.id} className="flex items-center gap-2">
                            <Input
                              value={v.model}
                              onChange={(e) => updateVariant(g, v.id, { model: e.target.value })}
                              placeholder="如 项链-大-金色"
                              className="flex-1"
                            />
                            <Input
                              value={v.price}
                              onChange={(e) => updateVariant(g, v.id, { price: e.target.value })}
                              placeholder="价格"
                              inputMode="decimal"
                              className="w-24"
                            />
                            <button
                              className="shrink-0 rounded px-2 py-1 text-xs text-zinc-400 hover:bg-red-50 hover:text-red-600"
                              onClick={() => removeVariant(g, v.id)}
                              aria-label="删除该型号"
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                        <Button variant="outline" size="sm" className="self-start border-dashed" onClick={() => addVariant(g)}>
                          ＋ 添加型号
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Button variant="outline" className="h-24 border-dashed" onClick={() => newGroup()}>
                    ＋ 新建一个商品分组
                  </Button>
                  <DropZone
                    id={NEW_GROUP}
                    onFiles={(files) => importFiles(files, NEW_GROUP)}
                    className="flex h-24 items-center justify-center rounded-md border border-dashed border-teal-600/50 text-sm text-teal-700"
                  >
                    把图拖到这里（页内或电脑里的都行），自动新建一个商品
                  </DropZone>
                </div>
              </section>
            </div>
          )}
        </main>

        {/* 保存结果弹窗 */}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>{errors.length ? "还差几步，先补齐：" : "商品列表已生成 ✅"}</DialogTitle>
            </DialogHeader>
            {errors.length > 0 ? (
              <ul className="list-disc space-y-1 pl-5 text-sm text-red-600">
                {errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            ) : (
              <div className="space-y-3">
                {pool.length > 0 && (
                  <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-700">
                    提示：待分组区还剩 {pool.length} 张图，本次不会包含在导出里。
                  </p>
                )}
                <Textarea readOnly value={code} rows={14} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
                <div className="flex flex-wrap gap-2">
                  <Button className="bg-teal-700 hover:bg-teal-800" onClick={onZip} disabled={zipping}>
                    {zipping ? "打包中…" : "下载上架包（代码 + 全部图片）"}
                  </Button>
                  <Button variant="outline" onClick={copyCode}>
                    {copied ? "已复制" : "复制代码"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => triggerDownload(new Blob([code], { type: "text/javascript" }), "products.js")}
                  >
                    仅下载 products.js
                  </Button>
                </div>
                <p className="text-xs leading-5 text-zinc-500">
                  通用格式，不绑定任何商城：每个型号一条商品，含 id(型号)、品名、品类、价格、介绍、封面与图片路径；
                  同系列各型号共享整组图片与视频（videos 字段）。products.js / products.json 任选其一接入你的商城即可。
                </p>
                {Object.values(images).some((img) => img.missing) && (
                  <p className="rounded-md bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-700">
                    本次导入了纯代码（未带图片文件）：标记「仅路径记录」的图不会打进上架包，
                    图片路径已按型号重新生成；如需真实图片，把原图拖回对应分组即可。
                  </p>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>

        <DragOverlay>
          {activeImg && !activeImg.missing && (
            <img src={activeImg.url} alt="" className="h-24 w-24 rounded-lg object-cover shadow-xl ring-2 ring-teal-600" />
          )}
        </DragOverlay>
      </div>
    </DndContext>
  );
}
