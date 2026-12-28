// Whether a request that changes something comes from the app's own page. Another website can't send our Origin, nor JSON
// without asking first. A second line of defence, next to SameSite cookies.
export const isFromTheApp = (request, origin) => request.headers.get('origin') === origin && /^application\/json *(;|$)/i.test(request.headers.get('content-type') ?? '');
