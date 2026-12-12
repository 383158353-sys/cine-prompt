/**
 * UI position defines the image number, regardless of upload completion order.
 * @param {{file?: File, url?: string}[]} images
 * @param {{compressImages: (files: File[]) => Promise<File[]>, uploadFile: (input: {file: File}) => Promise<{file_url?: string}>, onCompressed?: (copies: File[], originals: File[]) => Promise<void>}} options
 */
export async function resolveOrderedImageUrls(images, { compressImages, uploadFile, onCompressed }) {
  const files = images.flatMap(image => image.file ? [image.file] : []);
  const compressed = files.length ? await compressImages(files) : [];
  if (onCompressed && files.length) await onCompressed(compressed, files);
  let fileIndex = 0;
  return Promise.all(images.map(async (image, index) => {
    const url = image.file ? (await uploadFile({ file: compressed[fileIndex++] })).file_url : image.url;
    if (!url) throw new Error(`图${index + 1}无法读取，请重新添加这张图。`);
    return url;
  }));
}
