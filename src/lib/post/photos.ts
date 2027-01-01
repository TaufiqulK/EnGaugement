// Prepares photos in the browser. Redrawing them also drops hidden data such as where they were taken.
export interface Picked { id: string; name: string; image: ImageBitmap; thumb: string; alt: string }
export type Fit = 'border' | 'crop';
interface Size { side: number; bytes: number; ratio?: number; fit?: Fit }

function draw(image: ImageBitmap, { side, ratio, fit }: Pick<Size, 'side' | 'ratio' | 'fit'>) {
	let { width: w, height: h } = image, sx = 0, sy = 0, sw = w, sh = h;
	if (ratio && fit === 'crop') {
		if (w / h > ratio) sw = h * ratio; else sh = w / ratio;
		sx = (w - sw) / 2; sy = (h - sh) / 2; w = sw; h = sh;
	} else if (ratio) {
		if (w / h > ratio) h = w / ratio; else w = h * ratio;
	}
	const scale = Math.min(1, side / Math.max(w, h)), canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
	canvas.width = Math.max(1, Math.round(w * scale)); canvas.height = Math.max(1, Math.round(h * scale));
	c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height);
	c.imageSmoothingQuality = 'high';
	const dw = sw * scale, dh = sh * scale;
	c.drawImage(image, sx, sy, sw, sh, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
	return canvas;
}
export const thumbnail = (image: ImageBitmap, ratio?: number, fit?: Fit) => draw(image, { side: 320, ratio, fit }).toDataURL('image/jpeg', 0.8);

export async function pick(file: File): Promise<Picked> {
	const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
	return { id: crypto.randomUUID(), name: file.name, image, thumb: thumbnail(image), alt: '' };
}

/** A JPEG that fits the platform's limits, lowering quality before size. */
export async function render(image: ImageBitmap, size: Size): Promise<{ blob: Blob; width: number; height: number }> {
	for (let side = size.side; ; side = Math.round(side * 0.8)) {
		const canvas = draw(image, { ...size, side });
		for (const quality of [0.92, 0.85, 0.75]) {
			const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality));
			if (!blob) throw new Error('This browser could not prepare the photo.');
			if (blob.size <= size.bytes || side < 400) return { blob, width: canvas.width, height: canvas.height };
		}
	}
}

/** Instagram shows a whole carousel in the shape of its first photo, within limits. */
export const shapeFor = (first: { width: number; height: number }, [narrow, wide]: [number, number]) => Math.min(wide, Math.max(narrow, first.width / first.height));
export const fits = (i: { width: number; height: number }, ratio: number) => Math.abs(i.width / i.height / ratio - 1) < 0.01;
