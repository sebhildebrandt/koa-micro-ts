import type { Middleware } from 'koa';


const average = (arr: number[]) => { return arr.reduce((p, c) => p + c, 0) / arr.length; };

const MAX_TRACKED_PATHS = 1000;

export const createRequestStats = () => {
  const requestStats = {
    totalRequests: 0,
    statusCounts: {} as Record<string, number>,
    pathCounts: {} as Record<string, number>,
    lastRequestTime: null as string | null,
    responseTimes: [] as number[],
    avgResponseTime: 0
  };

  const requestStatsMiddleware: Middleware = async (ctx, next) => {
    // Increment total request count
    requestStats.totalRequests++;

    // Track request method counts
    // const method = ctx.method;
    const start = new Date();

    // proceed request, thrown errors (e.g. ctx.throw) are counted as well
    let status = 500;
    try {
      await next();
      status = ctx.status;
    } catch (err: any) {
      if (Number.isInteger(err?.status)) { status = err.status; }
      throw err;
    } finally {
      const ms = Math.ceil(Date.now()- start.valueOf());
      const statustype = `${Math.floor(status / 100)}xx`;
      requestStats.responseTimes.push(ms);
      // max first 100 request times
      if (requestStats.responseTimes.length > 100) {
        requestStats.responseTimes.shift();
      }
      requestStats.avgResponseTime = average(requestStats.responseTimes);

      requestStats.statusCounts[statustype] = (requestStats.statusCounts[statustype] || 0) + 1;

      // Track request path counts (capped so random paths cannot grow the heap unbounded)
      const path = ctx.path;
      if (requestStats.pathCounts[path] !== undefined || Object.keys(requestStats.pathCounts).length < MAX_TRACKED_PATHS) {
        requestStats.pathCounts[path] = (requestStats.pathCounts[path] || 0) + 1;
      } else {
        requestStats.pathCounts['(other)'] = (requestStats.pathCounts['(other)'] || 0) + 1;
      }

      // Track last request timestamp
      requestStats.lastRequestTime = new Date().toISOString();
    }
  };

  return { requestStats, requestStatsMiddleware };
};

