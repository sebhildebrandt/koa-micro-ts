"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.autoRoute = exports.routeFromExport = void 0;
const router_1 = __importDefault(require("@koa/router"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const apiDoc_1 = require("./apiDoc");
const jwt_1 = __importDefault(require("./jwt"));
const log_1 = require("./log");
const routerSuffixJs = '.route.js';
const routerSuffixTs = '.route.ts';
const heads = {
    index: { method: 'get' },
    list: { method: 'get' },
    get: { method: 'get', seg: 'get' },
    set: { method: 'get', seg: 'set' },
    star: { method: 'get', seg: 'star' },
    detail: { method: 'get', seg: 'detail' },
    post: { method: 'post' },
    put: { method: 'put' },
    delete: { method: 'delete' },
};
const routeFromExport = (baseUrl, key) => {
    const tokens = key.split('_');
    const head = heads[tokens[0]];
    if (!head) {
        return null;
    }
    let url = baseUrl;
    if (head.seg) {
        url = (0, node_path_1.join)(url, `/${head.seg}`);
    }
    for (const token of tokens.slice(1)) {
        url = (0, node_path_1.join)(url, `/${token}`);
    }
    url = url.replace(/\\/g, '/');
    let n = 0;
    url = url.replace(/\/detail(?=\/|$)/g, () => {
        n += 1;
        return n === 1 ? '/:id' : `/:id${n}`;
    });
    const baseStars = (baseUrl.replace(/\\/g, '/').match(/\/star(?=\/|$)/g) || []).length;
    let seen = 0;
    let w = 0;
    url = url.replace(/\/star(?=\/|$)/g, (match) => {
        seen += 1;
        if (seen <= baseStars) {
            return match;
        }
        w += 1;
        return w === 1 ? '{/*path}' : `{/*path${w}}`;
    });
    return { method: head.method, url };
};
exports.routeFromExport = routeFromExport;
const readdirSyncRecursive = (filePath, allFiles) => {
    try {
        const stats = (0, node_fs_1.statSync)(filePath);
        if (stats.isFile()) {
            allFiles.push(filePath);
        }
        else if (stats.isDirectory()) {
            (0, node_fs_1.readdirSync)(filePath).forEach((fileName) => {
                if ('.' !== fileName.substring(0, 1)) {
                    readdirSyncRecursive((0, node_path_1.join)(filePath, fileName), allFiles);
                }
            });
        }
    }
    catch (_a) { }
};
const autoRoute = async (app, routepath, mountpoint, auth) => {
    var _a, _b, _c, _d, _e, _f, _g;
    mountpoint = mountpoint !== null && mountpoint !== void 0 ? mountpoint : '';
    auth = auth !== null && auth !== void 0 ? auth : false;
    app.wildcardRoutes = (_a = app.wildcardRoutes) !== null && _a !== void 0 ? _a : [];
    const shadowedBy = (method, url) => app.wildcardRoutes.find((w) => w.method === method && (url === w.prefix || url.startsWith(`${w.prefix}/`)));
    const routes = new router_1.default({
        prefix: mountpoint
    });
    const files = [];
    let docObj = app.apiDocObj;
    if (((_b = app === null || app === void 0 ? void 0 : app.log) === null || _b === void 0 ? void 0 : _b.level) && app.log.level === log_1.LogLevels.all) {
        app.log.note(`\n   Auto-Install Routes: (${auth ? 'private/auth' : 'public'})\n   Path: ${routepath}\n`, false, false);
    }
    readdirSyncRecursive(routepath, files);
    for (const file of files) {
        const root = routepath;
        if (file.endsWith(routerSuffixJs) || file.endsWith(routerSuffixTs)) {
            const relfile = file.substring(root.length, 1000);
            const fileName = (0, node_path_1.join)(root, relfile);
            if (app.apiDoc) {
                const doc = (0, apiDoc_1.parseFileApiDoc)(fileName, auth) || {};
                docObj = (0, apiDoc_1.mergeDeep)(docObj, doc);
            }
            const reducedDocs = app.apiDoc ? (0, apiDoc_1.parseReducedDocs)(fileName) : {};
            const obj = await import(fileName);
            const docsMeta = obj._docs || ((_c = obj.default) === null || _c === void 0 ? void 0 : _c._docs) || {};
            let baseUrl = relfile;
            if (baseUrl.endsWith(routerSuffixJs)) {
                baseUrl = baseUrl.substring(0, baseUrl.length - routerSuffixJs.length);
            }
            if (baseUrl.endsWith(routerSuffixTs)) {
                baseUrl = baseUrl.substring(0, baseUrl.length - routerSuffixTs.length);
            }
            if ('index' === baseUrl.substr(baseUrl.length - 5)) {
                baseUrl = baseUrl.substring(0, baseUrl.length - 5);
            }
            const group = docsMeta.group || (mountpoint + baseUrl).replace(/\\/g, '/').replace(/\/+$/, '') || '/';
            for (const key in obj) {
                const route = (0, exports.routeFromExport)(baseUrl, key);
                if (route) {
                    if (auth) {
                        routes[route.method](route.url, jwt_1.default.middleware(), obj[key]);
                    }
                    else {
                        routes[route.method](route.url, obj[key]);
                    }
                    if (app.apiDoc) {
                        (0, apiDoc_1.autoDocEntry)(docObj, group, route.method, `${mountpoint}${route.url}`, auth, (_d = docsMeta[key]) !== null && _d !== void 0 ? _d : reducedDocs[key]);
                    }
                    const fullUrl = `${mountpoint}${route.url}`;
                    const shadow = shadowedBy(route.method, fullUrl);
                    if (shadow) {
                        (_e = app === null || app === void 0 ? void 0 : app.log) === null || _e === void 0 ? void 0 : _e.warn(`autoRoute: ${route.method.toUpperCase()} ${fullUrl} is shadowed by the wildcard route ${shadow.url}${auth ? ' — its jwt auth will never run' : ''}`);
                    }
                    const terminalWildcard = /\{\/\*path\d*\}$/.exec(fullUrl);
                    if (terminalWildcard) {
                        app.wildcardRoutes.push({ method: route.method, url: fullUrl, prefix: fullUrl.slice(0, terminalWildcard.index) });
                    }
                    if (((_f = app === null || app === void 0 ? void 0 : app.log) === null || _f === void 0 ? void 0 : _f.level) && app.log.level === log_1.LogLevels.all) {
                        app.log.note(`       ${fullUrl}   ---   ${route.method} - Function: ${key}`, false, false);
                    }
                }
            }
        }
    }
    app.use(routes.routes()).use(routes.allowedMethods());
    if (((_g = app === null || app === void 0 ? void 0 : app.log) === null || _g === void 0 ? void 0 : _g.level) && app.log.level === log_1.LogLevels.all) {
        app.log.note('', false, false);
    }
    if (app.apiDoc) {
        app.apiDocObj = docObj;
    }
};
exports.autoRoute = autoRoute;
//# sourceMappingURL=autoRoute.js.map