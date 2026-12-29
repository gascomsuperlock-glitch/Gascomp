// Photos, videos and thumbnails that the admin panel uploads. They are stored outside the deployed app.
export const CATALOG_FILES_URL = "/catalog-files/";
const PATH = /^(?:products|tutorial-thumbnails)\/[A-Za-z0-9][\w-]{0,159}\/[\w-]+\.(?:jpg|png|webp|mp4|webm)$/;

export const CATALOG_FILE_OWNER = /^[A-Za-z0-9][\w-]{0,159}$/;
export const isCatalogFilePath = (path: string) => PATH.test(path);

export function catalogFilePath(url: string | undefined): string | undefined {
  const path = url?.startsWith(CATALOG_FILES_URL) ? url.slice(CATALOG_FILES_URL.length) : "";
  return isCatalogFilePath(path) ? path : undefined;
}

// An administrator can paste the full address of an uploaded file. Stored in its short form, it is
// recognized as in use on every domain of the site, so cleanup never removes it.
export function shortCatalogFileUrl(url: string): string {
  try {
    const { pathname } = new URL(url);
    return catalogFilePath(pathname) ? pathname : url;
  } catch { return url; }
}
