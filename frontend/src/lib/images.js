// Where to load an uploaded image from. Drafts use the private path, which needs a session.
export const PUBLIC_MEDIA = "/media";
export const PRIVATE_MEDIA = "/api/v1/admin/media";

const WIDTHS = { small: 640, medium: 1024, wide: 1920 };

export function imageProps(base, id, dimensions) {
  const sizes = Object.entries(WIDTHS).map(([size, width]) => ({
    url: `${base}/${id}/${size}`,
    // Small uploads are not enlarged, so several sizes can have the same width.
    width: Math.min(width, dimensions?.width ?? width),
  }));
  const distinct = sizes.filter((size, index) => size.width !== sizes[index - 1]?.width);
  return {
    src: `${base}/${id}/wide`,
    srcSet: distinct.map(({ url, width }) => `${url} ${width}w`).join(", "),
    ...(dimensions && { width: dimensions.width, height: dimensions.height }),
  };
}
