/** YAML MIME type used for exported pipeline files. */
export const YAML_MIME = 'text/yaml;charset=utf-8';

/** Characters that are illegal or risky in file names on common platforms. */
const ILLEGAL_NAME_CHARS = /[\\/:*?"<>|\s]+/g;

/**
 * Normalize a user-provided file name for download:
 * trims, replaces illegal characters with `-`, and forces a
 * `.yml` extension (a trailing `.yml`/`.yaml` is not doubled).
 */
export function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(ILLEGAL_NAME_CHARS, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/\.(yml|yaml)$/i, '');
  // Fall back to the default configuration file name when nothing usable
  // is provided.
  const base = cleaned.length > 0 ? cleaned : '.microCI';
  return `${base}.yml`;
}

/** Side-effectful operations, injectable so the flow is testable headless. */
export interface DownloadDeps {
  createObjectUrl(blob: Blob): string;
  revokeObjectUrl(url: string): void;
  /** Trigger the browser download for `href` under `filename`. */
  save(href: string, filename: string): void;
}

const browserDeps: DownloadDeps = {
  createObjectUrl: (blob) => URL.createObjectURL(blob),
  revokeObjectUrl: (url) => URL.revokeObjectURL(url),
  save(href, filename) {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = filename;
    anchor.click();
  },
};

/**
 * Export the pipeline source as a `.yml` file download.
 * The object URL is revoked after the download is triggered.
 */
export function downloadYaml(
  source: string,
  fileName: string,
  deps: DownloadDeps = browserDeps,
): void {
  const blob = new Blob([source], { type: YAML_MIME });
  const url = deps.createObjectUrl(blob);
  try {
    deps.save(url, sanitizeFileName(fileName));
  } finally {
    deps.revokeObjectUrl(url);
  }
}