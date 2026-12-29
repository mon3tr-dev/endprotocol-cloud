const AVATAR_SIZE = 256;
const AVATAR_MAX_SOURCE_BYTES = 20 * 1024 * 1024;

/**
 * 把用户选择的图片中心裁剪为正方形并缩放为 256×256 的 JPEG，
 * 既保证上传体积小（远低于服务端 1 MB 限制），也统一了头像比例。
 *
 * 仅在浏览器端处理，不经过服务端。
 */
export async function resizeAvatarImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) {
    throw new Error("请选择图片文件");
  }
  if (file.size > AVATAR_MAX_SOURCE_BYTES) {
    throw new Error("图片不能超过 20 MB");
  }
  if (typeof createImageBitmap !== "function") {
    throw new Error("当前浏览器不支持图片处理，请更换浏览器后重试");
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("图片读取失败，请更换一张图片");
  }

  try {
    const side = Math.min(bitmap.width, bitmap.height);
    if (side <= 0) throw new Error("图片尺寸无效");
    const sx = Math.floor((bitmap.width - side) / 2);
    const sy = Math.floor((bitmap.height - side) / 2);

    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("当前浏览器不支持图片处理");

    // 透明 PNG 转 JPEG 时补白底，避免透明区域变黑。
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("头像压缩失败"))),
        "image/jpeg",
        0.9,
      );
    });
    return blob;
  } finally {
    bitmap.close();
  }
}
