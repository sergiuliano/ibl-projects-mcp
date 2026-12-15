import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { MCP_VERSION, PLAN_LIVE_OPERATIONS, STAR_OPERATIONS, PLAN_AGENT_OPERATIONS, STAGE_OPENING_OPERATIONS, RECURRING_OPERATIONS, CUSTOM_FIELDS_OPERATIONS, BOARD_PLAN_SETTINGS_OPERATIONS, GRAPH_OPERATIONS } from './contract.js';
import {observeMcpToolTransport,type McpToolMetric} from './tool-metrics.js';
import { createMcpServer } from './server.js';
import { AccountService, CONNECT_ACCOUNT_TOOL } from './account.js';
import { BridgeError } from './config.js';

export const SUPERVISOR_VERSION = 1;
export const WORKER_PROTOCOL = 1;

export async function runWorker(): Promise<void> {
  let hostElicitation = false;
  const metrics:McpToolMetric[]=[];
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const digest = createHash('sha256');
  // Hash the actual supervising implementation, not merely a declared revision.
  // These fixed paths cannot read credentials or arbitrary package files.
  for (const name of ['cli', 'runtime', 'supervisor', 'updater', 'npm']) {
    digest.update(name + '\0'); digest.update(await readFile(resolve(root, `dist/${name}.js`)));
  }
  const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> };
  digest.update(JSON.stringify(Object.entries(manifest.dependencies || {}).sort(([a], [b]) => a.localeCompare(b))));
  const supervisorDigest = digest.digest('hex');
  const account = new AccountService(process.env, {
    onCatalogChanged: () => { void server.sendToolListChanged().catch(() => {}); },
    confirmReconnect: async (signal, action) => {
      if (!hostElicitation) return undefined;
      const response = await server.elicitInput({
        mode: 'form',
        message: action === 'disconnect' ? 'Disconnect the current MadDots account and delete its saved credential for this endpoint?' : 'Replace the current MadDots account connection? Your current connection stays active until the new approval is verified.',
        requestedSchema: { type: 'object', properties: { confirm: { type: 'boolean', title: action === 'disconnect' ? 'Disconnect current connection' : 'Replace current connection', default: false } }, required: ['confirm'] },
      }, { signal });
      if (response.action === 'cancel') return 'cancelled';
      if (response.action === 'decline') return false;
      return response.content?.confirm === true ? true : 'not_confirmed';
    },
    presentPairing: async (pending, signal) => {
      if (!hostElicitation) return false;
      await server.elicitInput({
        mode: 'form',
        message: `Open ${pending.verificationUriComplete || pending.verificationUri} and ${pending.verificationUriComplete ? 'review' : 'enter'} code ${pending.userCode}. Sign in to the intended account and review the requested connection. The code expires at ${pending.expiresAt}.`,
        requestedSchema: { type: 'object', properties: { acknowledged: { type: 'boolean', title: 'I have seen the approval code', default: false } }, required: ['acknowledged'] },
      }, { signal });
      return true;
    },
  });
  const server = createMcpServer(account, [CONNECT_ACCOUNT_TOOL], undefined, { workspaceAccess: () => account.workspaceAccess(), liveAccess: () => account.liveAccess(), planAccess: () => account.planAccess(), starsAccess: () => account.starsAccess(), planAgentAccess: () => account.planAgentAccess(), stageOpeningAccess: () => account.stageOpeningAccess(), recurringAccess: () => account.recurringAccess(), customFieldsAccess: () => account.customFieldsAccess(), boardPlanSettingsAccess: () => account.boardPlanSettingsAccess(), graphAccess: () => account.graphAccess(), explicitGraphSchema: true });
  // These methods exist only between the local supervisor and its child. They
  // are not tools and the supervisor never forwards them from the MCP host.
  server.fallbackRequestHandler = async request => {
    if (request.method === 'maddots/tool-metrics') return {metrics:[...metrics]};
    if (request.method === 'maddots/runtime') return {
      version: MCP_VERSION, supervisorDigest, supervisorVersion: SUPERVISOR_VERSION, workerProtocol: WORKER_PROTOCOL,
      account: account.updateSafety(),
    };
    if (request.method === 'maddots/host') {
      hostElicitation = request.params?.elicitation === true;
      account.setHostClientName(request.params?.clientName);
      return {};
    }
    throw new McpError(ErrorCode.MethodNotFound, 'Unknown method');
  };
  let closing = false;
  const close = async () => {
    if (closing) return;
    closing = true;
    await server.close().catch(() => {});
    await account.close();
  };
  process.once('SIGINT', () => { void close(); });
  process.once('SIGTERM', () => { void close(); });
  server.onclose = () => { void close(); };
  try {
    const transport=new StdioServerTransport();
    await server.connect(transport);
    observeMcpToolTransport(transport,new Set([...PLAN_LIVE_OPERATIONS,...STAR_OPERATIONS,...PLAN_AGENT_OPERATIONS,...STAGE_OPENING_OPERATIONS,...RECURRING_OPERATIONS,...CUSTOM_FIELDS_OPERATIONS,...BOARD_PLAN_SETTINGS_OPERATIONS,...GRAPH_OPERATIONS].map(operation=>operation.tool.name).concat('connect_account')),metric=>{metrics.push(metric);if(metrics.length>1000)metrics.shift();});
  }
  catch (error) { await close(); throw error; }
}

// Workers are only launched as dedicated child entry points.
if (process.env.PM_MCP_WORKER === '1') {
  void runWorker().catch(error => {
    process.stderr.write(error instanceof BridgeError ? `${error.code}: ${error.message}\n` : 'The MCP worker could not start.\n');
    process.exitCode = 1;
  });
}
