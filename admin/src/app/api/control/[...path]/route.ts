import {NextRequest,NextResponse} from 'next/server';
import {authenticated,requireAdmin} from '@/lib/auth';
import {checkOrigin,jsonBody,failure,ServiceError} from '@/lib/security';
import {csvCell} from '@/lib/csv';
export const runtime='nodejs';
const routes:{method:string;pattern:RegExp;prefix:string}[]=[
 {method:'GET',pattern:new RegExp('^(overview|accounts|integrations|audit|packs|finance|notifications|provider-balance|launch-settings)$'),prefix:'/api/v1/admin/'},
 {method:'GET',pattern:new RegExp('^finance/export$'),prefix:'/api/v1/admin/'},
 {method:'GET',pattern:new RegExp('^accounts/[a-f0-9-]{36}/finance$'),prefix:'/api/v1/admin/'},
 {method:'GET',pattern:new RegExp('^capabilities$'),prefix:'/api/v1/'},
 {method:'POST',pattern:new RegExp('^accounts/[a-f0-9-]{36}/credits$'),prefix:'/api/v1/admin/'},
 {method:'POST',pattern:new RegExp('^manual-payments$'),prefix:'/api/v1/admin/'},
 {method:'POST',pattern:new RegExp('^purchases/[a-f0-9-]{36}/refunds$'),prefix:'/api/v1/admin/'},
 {method:'POST',pattern:new RegExp('^provider-balance/snapshot$'),prefix:'/api/v1/admin/'},
 {method:'POST',pattern:new RegExp('^notifications/[a-f0-9-]{36}/read$'),prefix:'/api/v1/admin/'},
 {method:'PUT',pattern:new RegExp('^accounts/[a-f0-9-]{36}/(license|suspension)$'),prefix:'/api/v1/admin/'},
 {method:'PUT',pattern:new RegExp('^integrations/video-key$'),prefix:'/api/v1/admin/'},
 {method:'PUT',pattern:new RegExp('^(packs|templates)/[a-z0-9-]{1,64}$'),prefix:'/api/v1/admin/'},
 {method:'PUT',pattern:new RegExp('^launch-settings$'),prefix:'/api/v1/admin/'}
];
async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  try {
    if (request.method !== 'GET') checkOrigin(request);
    const path = (await context.params).path.join('/');
    const route = routes.find(item => item.method === request.method && item.pattern.test(path));
    if (!route) throw new ServiceError(404, 'Operation not found');

    // Admin API routes enforce the role in Rust. Avoid an extra /me request before forwarding.
    if (route.prefix !== '/api/v1/admin/') await requireAdmin();

    const body = request.method === 'GET' ? undefined : await jsonBody(request);
    const idempotency = request.headers.get('idempotency-key');
    if (idempotency && !/^[\x21-\x7e]{1,128}$/.test(idempotency)) {
      throw new ServiceError(400, 'Invalid request key');
    }
    const query = path === 'accounts' || path === 'finance/export'
      ? request.nextUrl.searchParams.toString()
      : '';
    const data = await authenticated<
      { from: string; to: string; records: Record<string, unknown>[] } | Record<string, unknown>
    >(`${route.prefix}${path}${query ? `?${query}` : ''}`, {
      method: request.method,
      ...(body ? { body: JSON.stringify(body) } : {}),
      headers: idempotency ? { 'Idempotency-Key': idempotency } : {},
    });

    if (data === undefined) return new NextResponse(null, { status: 204 });
    if (path === 'finance/export') {
      const report = data as { from: string; to: string; records: Record<string, unknown>[] };
      const columns = [
        'occurred_at', 'customer_email', 'record_type', 'status', 'method', 'currency',
        'amount_minor', 'credits_delta', 'reference', 'admin_email', 'reason',
      ];
      const lines = [
        columns.join(','),
        ...report.records.map(row => columns.map(column => csvCell(row[column])).join(',')),
      ];
      return new NextResponse('\uFEFF' + lines.join('\r\n'), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="meno-finance-${report.from}-to-${report.to}.csv"`,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return failure(error);
  }
}
export const GET=handle;export const POST=handle;export const PUT=handle;
