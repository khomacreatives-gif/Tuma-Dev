export const VALID_USER_ROLES: Set<string>;
export const VALID_ACCOUNT_STATUSES: Set<string>;
export class ServerAuthError extends Error { statusCode: number; code: string; constructor(statusCode: number, code: string, message: string); }
export function resolveProjectId(): string;
export const FieldValue: any;
export const FieldPath: any;
export function encodeValue(value: unknown): unknown;
export function decodeValue(value: unknown): unknown;
export function decodeFields(fields: unknown): Record<string, unknown>;
export function encodeFields(data: unknown): Record<string, unknown>;
export function encodeFieldPath(path: string): string;
export function autoId(): string;
export function createFirestore(): any;
export function verifyFirebaseIdToken(token: string, projectId?: string): Promise<any>;
export function createAuth(): any;
export function validateEmulatorIntegrationTestGuard(): void;
