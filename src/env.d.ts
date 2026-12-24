/// <reference types="astro/client" />

declare module "cloudflare:workers" {
	export const env: {
		DB: D1Database;
		MEDIA?: MediaBucket;
		SETUP_CODE?: string;
	};
}

interface MediaBucketObject {
	body: ReadableStream;
	size?: number;
	httpEtag?: string;
}

interface MediaBucket {
	put(
		key: string,
		value: ArrayBuffer | ArrayBufferView | ReadableStream | string | Blob | null,
		options?: {
			httpMetadata?: { contentType?: string; cacheControl?: string };
			customMetadata?: Record<string, string>;
		},
	): Promise<unknown>;
	get(key: string): Promise<MediaBucketObject | null>;
	delete(keys: string | string[]): Promise<void>;
}

interface D1Result<T = unknown> {
	results?: T[];
	success: boolean;
	meta: {
		duration: number;
		size_after: number;
		rows_read: number;
		rows_written: number;
		last_row_id: number;
		changed_db: boolean;
		changes: number;
	};
	error?: string;
}

interface D1PreparedStatement {
	bind(...values: unknown[]): D1PreparedStatement;
	first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
	run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
	all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

interface D1Database {
	prepare(query: string): D1PreparedStatement;
	batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
	exec(query: string): Promise<{ count: number; duration: number }>;
}
