import {json} from '@/lib/server';
import {VERSION} from '@/lib/version';
export async function GET(){return json({service:'ContractLock',version:VERSION,mcp:'/mcp',specification:'/api/openapi',documentation:'/connect',testing:'/reviewer-guide',billing:'not enabled',authentication:'Account-scoped bearer token for /api/scopes; sign in to create a token. MCP clients can use zero-auth deal tools immediately or OAuth 2.1 for account tools (see /.well-known/oauth-protected-resource).'});}
