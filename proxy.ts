import {NextResponse, type NextRequest} from 'next/server';
import {pagePolicy} from '@/lib/csp';
import {canonicalHostDecision, misdirectedResponse} from '@/lib/origin';

const NO_STORE = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'};

export function proxy(request: NextRequest) {
  const {pathname, search} = request.nextUrl;
  // H16: one canonical host (APP_URL). Pages and well-known documents on another public host get a
  // 308 to the same path on APP_URL; API, MCP and OAuth endpoint calls get 421 naming the canonical
  // URL, so MCP clients reconfigure instead of binding tokens to the wrong resource.
  const host = request.headers.get('host');
  const decision = canonicalHostDecision(host, pathname, search);
  if (decision.action === 'redirect') return NextResponse.redirect(decision.location, {status: 308, headers: NO_STORE});
  if (decision.action === 'misdirected') return misdirectedResponse(decision.canonical);
  // Malformed percent-encoding in a dynamic segment (e.g. /api/scopes/%E0 or /review/%E0)
  // makes Next.js throw a URIError while decoding route params, which surfaced as a bare
  // "500 Internal Server Error". It is bad client input: answer 400 before routing.
  if (pathname.startsWith('/api/') || pathname.startsWith('/review/')) {
    try {
      decodeURIComponent(pathname);
    } catch {
      return pathname.startsWith('/api/')
        ? NextResponse.json({error: 'Malformed URL encoding.'}, {status: 400, headers: NO_STORE})
        : new NextResponse('Bad request: malformed URL encoding.', {status: 400, headers: NO_STORE});
    }
  }
  // Answers that are no page keep the strict policy of next.config.ts. Next.js reads the one-time mark for its own scripts
  // from the policy on the request, so a page built for this request gets it there as well as on the answer.
  if (process.env.NODE_ENV !== 'production' || /^\/(api|mcp|\.well-known)(\/|$)/.test(pathname) || /^\/(contractlock-verify\.mjs|robots\.txt|sitemap\.xml|manifest\.webmanifest|opengraph-image|icon|apple-icon)(\/|$)/.test(pathname)) return NextResponse.next();
  let cspPath = pathname;
  try { cspPath = decodeURIComponent(pathname); } catch { return new NextResponse('Bad request: malformed URL encoding.', {status: 400, headers: NO_STORE}); }
  const policy = pagePolicy(cspPath), headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({request: {headers}});
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

// Every route except Next's own static assets (the canonical-host check applies to pages too) and
// the eSign provider callback: its signed PDF can exceed next.config.ts proxyClientMaxBodySize
// (1 MB), and a body cut off there would fail the provider's MAC (H1). The route reads its own body
// within BODY_LIMITS.esign. A kept photo or PDF (api/side-files) can be larger than that too; that
// route checks the canonical host itself.
export const config = {matcher: ['/((?!_next/static|_next/image|favicon\\.svg|art/|api/esign/|api/side-files$).*)']};
