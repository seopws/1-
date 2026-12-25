/** 사진을 긴 변 1280px JPEG로 줄인다. EXIF 회전은 브라우저가 적용한 결과를 쓴다. */
export async function toJpeg(src: Blob | HTMLVideoElement, max = 1280): Promise<Blob> {
  const img = src instanceof Blob ? await decode(src) : src;
  const [w0, h0] = img instanceof HTMLVideoElement ? [img.videoWidth, img.videoHeight] : [img.naturalWidth, img.naturalHeight];
  const k = Math.min(1, max / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * k);
  c.height = Math.round(h0 * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('사진을 변환하지 못함'))), 'image/jpeg', 0.86));
}
async function decode(b: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(b);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
