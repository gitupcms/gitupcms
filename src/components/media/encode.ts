/** Draws an image file from the repo onto a canvas and encodes it. */
export const encodeImage = async (src: string, type: string, crop?: { x: number; y: number; width: number; height: number }) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const area = crop ?? { x: 0, y: 0, width: img.naturalWidth, height: img.naturalHeight };
  const canvas = document.createElement("canvas");
  canvas.width = area.width;
  canvas.height = area.height;
  canvas.getContext("2d")!.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, area.width, area.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
  if (!blob) throw new Error("This browser cannot encode the image.");
  return blob;
};
