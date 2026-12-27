const read = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** A logo as it is (an SVG stays sharp; the server turns it into a PNG); throws when it is no picture or over 5 MB. */
export const asDataUrl = async (file: File) => {
  if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) throw new Error("not a picture");
  return read(file);
};

/** A photo at most 2000 px wide or high, so ten phone photos fit in one request; throws when the browser can't read it. */
export const asPhoto = async (file: File) => {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob) throw new Error("not a picture");
  return read(blob);
};
