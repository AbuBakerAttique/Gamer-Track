import type { Instrumentation } from "next";

/** Errors the server didn't catch itself (a page or route that threw) go to the error reports. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const { reportServerError } = await import("./lib/server/report");
  await reportServerError(error, `${context.routeType} ${context.routePath}`, request.path);
};
