# Goods Uploader — Product Listing Assistant

**Got a folder full of product photos? Drag, drop, fill in a few fields — and get clean product-list code plus neatly renamed images, ready to drop into your shop.**

No backend, no account, no coding. Everything runs on your own machine.

Built for **personal shops, promo / ad landing pages, and independent online stores** — anyone who wants to design and arrange their product pages without hand-writing data files or renaming hundreds of photos one by one.

![Home screen: pick a folder of images to start](docs/screenshot-home.png)

## How it works

**1. Feed it your photos (and videos).**
Pick a whole folder, or just drag files straight out of Finder / your desktop. JPG, PNG, WebP, GIF, AVIF — and yes, **HEIC photos from your iPhone are converted to JPG automatically**. Videos (MP4, MOV, WebM…) are welcome too.

**2. Group images into products, then fill in the details.**
Drag a few images together and that's one product. First image becomes the cover; drag to reorder. Give the product a name and description, then hit **“+ Add variant”** for every size, color or style — each variant gets its own SKU and price.

![Group images into products and add variants](docs/screenshot-editor.png)

**3. Save and export.**
One click gives you a universal product list plus all your media files, renamed and organized. Done.

## What you get

A zip package containing:

- `products.js` / `products.json` — one entry per variant, with `id` (SKU), `name`, `category`, `price`, `description`, `cover`, `images` and `videos`. Variants of the same product share the same media.
- `images/` and `videos/` — every file renamed after your SKU and numbered, so the paths in the code just work.

It's a plain, generic format on purpose: merge it into whatever your store, landing page or indie project already uses. Nothing here is tied to a specific platform.

## The little things that save your day

- **Nothing is ever lost.** Your images and half-typed forms are auto-saved locally (IndexedDB). Refresh, quit, come back tomorrow — it's all still there.
- **Round-trip editing.** Already exported before? Import your `products.js`, `products.json` or a previous zip package, tweak things, export again.
- **Works as a Mac app.** A standalone desktop window with a proper save dialog — no browser needed.
- **Selling on WeChat Mini Programs?** Product pages support intro videos via the native `<video>` component; stick to MP4 and you're covered on both iOS and Android.

## Run it yourself

```bash
npm install
npm run dev        # web app, local preview
npm run build      # production build → dist/

npm run desktop    # Mac desktop app (dev mode)
npm run pack:mac   # package a real .app + .dmg into release/
```

Built with React, TypeScript, Vite, Tailwind, shadcn/ui, dnd-kit, JSZip, idb, heic2any and Electron. Your files never leave your machine.
