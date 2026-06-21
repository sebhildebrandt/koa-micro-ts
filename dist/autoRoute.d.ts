export declare const routeFromExport: (baseUrl: string, key: string) => {
    method: string;
    url: string;
} | null;
export declare const autoRoute: (app: any, routepath: string, mountpoint: string, auth?: boolean) => Promise<void>;
