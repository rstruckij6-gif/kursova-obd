export interface PlatformOptions {
  connectionString: string;
  webRoot: string;
  mediaRoot: string;
  mailRoot: string;
  devOrigin?: string;
  publicOrigin?: string;
  trustProxy: boolean;
  cacheSeconds: number;
  authLimit: number;
  requestLimit: number;
  accessLog: boolean;
}
export const PLATFORM = Symbol('PLATFORM');
