export function isAllowedCatalogueOrigin(origin: string): boolean;

export function createOnlineCatalogueHandler(deps?: {
  getDb?: () => unknown;
  documentIdFieldPath?: unknown;
}): (req: Request) => Promise<Response>;

export function defaultHandler(req: Request): Promise<Response>;
export const config: { path: string };
