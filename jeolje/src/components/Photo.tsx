import { useEffect, useState, type ImgHTMLAttributes } from 'react';

/** Blob을 화면에 띄우고 사라질 때 URL을 정리한다. */
export function BlobImage({ blob, alt, ...p }: { blob: Blob; alt: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'>) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url ? <img src={url} alt={alt} {...p} /> : null;
}
