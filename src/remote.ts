import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport, StreamableHTTPError } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { CallToolResult, Tool } from '@modelcontextprotocol/sdk/types.js';
import { MCP_VERSION, GRAPH_OPERATIONS, GRAPH_TOOL_DEFINITIONS, GRAPH_ALL_WORKSPACE_TOOL_DEFINITIONS, MCP_GRAPH_HEADER, MCP_GRAPH_CAPABILITY_VERSION, graphCatalogTools, TOOL_DEFINITIONS, ALL_WORKSPACE_TOOL_DEFINITIONS, LIVE_TOOL_DEFINITIONS, LIVE_ALL_WORKSPACE_TOOL_DEFINITIONS, MCP_CONTRACT_HEADER, MCP_LIVE_CONTRACT_VERSION, MCP_PLAN_CONTRACT_VERSION, PLAN_TOOL_DEFINITIONS, PLAN_ALL_WORKSPACE_TOOL_DEFINITIONS, PLAN_OPERATIONS, STAR_OPERATIONS, STAR_TOOL_DEFINITIONS, STAR_ALL_WORKSPACE_TOOL_DEFINITIONS, MCP_STARS_HEADER, MCP_STARS_CAPABILITY_VERSION, PLAN_AGENT_OPERATIONS, STAGE_OPENING_OPERATIONS, PLAN_AGENT_TOOL_DEFINITIONS, STAGE_OPENING_TOOL_DEFINITIONS, PLAN_AGENT_ALL_WORKSPACE_TOOL_DEFINITIONS, STAGE_OPENING_ALL_WORKSPACE_TOOL_DEFINITIONS, MCP_PLAN_AGENT_HEADER, MCP_STAGE_OPENING_HEADER, MCP_PLAN_AGENT_CAPABILITY_VERSION, MCP_STAGE_OPENING_CAPABILITY_VERSION, RECURRING_OPERATIONS, RECURRING_TOOL_DEFINITIONS, RECURRING_ALL_WORKSPACE_TOOL_DEFINITIONS, MCP_RECURRING_HEADER, MCP_RECURRING_CAPABILITY_VERSION, CUSTOM_FIELDS_OPERATIONS, CUSTOM_FIELDS_TOOL_DEFINITIONS, CUSTOM_FIELDS_ALL_WORKSPACE_TOOL_DEFINITIONS, MCP_CUSTOM_FIELDS_HEADER, MCP_CUSTOM_FIELDS_CAPABILITY_VERSION, BOARD_PLAN_SETTINGS_OPERATIONS, BOARD_PLAN_SETTINGS_TOOL_DEFINITIONS, BOARD_PLAN_SETTINGS_ALL_WORKSPACE_TOOL_DEFINITIONS, MCP_BOARD_PLAN_SETTINGS_HEADER, MCP_BOARD_PLAN_SETTINGS_CAPABILITY_VERSION } from './contract.js';
import { accessToken, BridgeError, endpoint } from './config.js';

// Ignore descriptive metadata, but retain all validation and default semantics.
function canonical(value: unknown, mode: 'schema' | 'map' | 'data' = 'schema'): unknown {
  if (Array.isArray(value)) return value.map(item => canonical(item, mode));
  if (!value || typeof value !== 'object') return value;
  const object = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(object).sort().flatMap(key => {
    if (mode === 'schema' && ['description', 'title', '$schema', '$comment', 'examples'].includes(key)) return [];
    let childMode: 'schema' | 'map' | 'data' = mode === 'map' ? 'schema' : mode;
    if (mode === 'schema') {
      if (['properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas', 'dependencies'].includes(key)) childMode = 'map';
      else if (['default', 'const', 'enum', 'required'].includes(key)) childMode = 'data';
    }
    let child = canonical(object[key], childMode);
    if (mode === 'schema' && ['enum', 'required'].includes(key) && Array.isArray(child)) {
      child = child.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    }
    return [[key, child]];
  }));
}

export type WorkspaceAccess = 'workspace' | 'all';

export function verifyCatalog(actual: Tool[]): WorkspaceAccess {
  const graph = actual.some(tool=>GRAPH_OPERATIONS.some(operation=>operation.tool.name===tool.name));
  const stars = actual.some(tool => STAR_OPERATIONS.some(operation => operation.tool.name === tool.name));
  const planAgent = actual.some(tool => PLAN_AGENT_OPERATIONS.some(operation => operation.tool.name === tool.name));
  const stageOpening = actual.some(tool => STAGE_OPENING_OPERATIONS.some(operation => operation.tool.name === tool.name));
  const recurring = actual.some(tool => RECURRING_OPERATIONS.some(operation => operation.tool.name === tool.name));
  const customFields = actual.some(tool => CUSTOM_FIELDS_OPERATIONS.some(operation => operation.tool.name === tool.name));
  const boardPlanSettings = actual.some(tool => BOARD_PLAN_SETTINGS_OPERATIONS.some(operation => operation.tool.name === tool.name));
  const core = actual.filter(tool => !GRAPH_OPERATIONS.some(operation=>operation.tool.name===tool.name) && !STAR_OPERATIONS.some(operation => operation.tool.name === tool.name) && !PLAN_AGENT_OPERATIONS.some(operation => operation.tool.name === tool.name) && !STAGE_OPENING_OPERATIONS.some(operation => operation.tool.name === tool.name) && !RECURRING_OPERATIONS.some(operation => operation.tool.name === tool.name) && !CUSTOM_FIELDS_OPERATIONS.some(operation => operation.tool.name === tool.name) && !BOARD_PLAN_SETTINGS_OPERATIONS.some(operation => operation.tool.name === tool.name));
  const plan = actual.some(tool => tool.name === 'get_my_plan');
  const live = actual.some(tool => tool.name === 'resolve_link');
  const mode = live ? (actual.find(tool=>tool.name==='list_projects')?.inputSchema.properties?.workspaceId ? 'all' : 'workspace') : (core.length === ALL_WORKSPACE_TOOL_DEFINITIONS.length ? 'all' : 'workspace');
  const expected = new Map((graph ? graphCatalogTools : (tools:Tool[])=>tools)([...(plan ? (mode === 'all' ? PLAN_ALL_WORKSPACE_TOOL_DEFINITIONS : PLAN_TOOL_DEFINITIONS) : live ? (mode === 'all' ? LIVE_ALL_WORKSPACE_TOOL_DEFINITIONS : LIVE_TOOL_DEFINITIONS) : (mode === 'all' ? ALL_WORKSPACE_TOOL_DEFINITIONS : TOOL_DEFINITIONS)), ...(stars ? (mode === 'all' ? STAR_ALL_WORKSPACE_TOOL_DEFINITIONS : STAR_TOOL_DEFINITIONS) : []), ...(planAgent ? (mode === 'all' ? PLAN_AGENT_ALL_WORKSPACE_TOOL_DEFINITIONS : PLAN_AGENT_TOOL_DEFINITIONS) : []), ...(stageOpening ? (mode === 'all' ? STAGE_OPENING_ALL_WORKSPACE_TOOL_DEFINITIONS : STAGE_OPENING_TOOL_DEFINITIONS) : []), ...(recurring ? (mode === 'all' ? RECURRING_ALL_WORKSPACE_TOOL_DEFINITIONS : RECURRING_TOOL_DEFINITIONS) : []), ...(customFields ? (mode === 'all' ? CUSTOM_FIELDS_ALL_WORKSPACE_TOOL_DEFINITIONS : CUSTOM_FIELDS_TOOL_DEFINITIONS) : []), ...(boardPlanSettings ? (mode === 'all' ? BOARD_PLAN_SETTINGS_ALL_WORKSPACE_TOOL_DEFINITIONS : BOARD_PLAN_SETTINGS_TOOL_DEFINITIONS) : []), ...(graph ? (mode === 'all' ? GRAPH_ALL_WORKSPACE_TOOL_DEFINITIONS : GRAPH_TOOL_DEFINITIONS) : [])]).map(tool => [tool.name, tool]));
  const names = new Set(actual.map(tool => tool.name));
  if (actual.length !== expected.size || names.size !== expected.size || actual.some(tool => !expected.has(tool.name))) {
    throw new BridgeError('REMOTE_CONTRACT_MISMATCH', `The hosted MCP tool list differs from client ${MCP_VERSION}. Install the compatible signed release from https://maddots.app/docs/mcp and restart the MCP connection. No project operation was submitted.`);
  }
  for (const tool of actual) {
    const local = expected.get(tool.name)!;
    for (const schema of ['inputSchema', 'outputSchema'] as const) {
      if (JSON.stringify(canonical(local[schema])) !== JSON.stringify(canonical(tool[schema]))) {
        throw new BridgeError('REMOTE_CONTRACT_MISMATCH', `The hosted MCP schemas differ for ${local.name} (${schema}) from client ${MCP_VERSION}. Install the compatible signed release from https://maddots.app/docs/mcp and restart the MCP connection. No project operation was submitted.`);
      }
    }
  }
  return mode;
}

export function failure(code: string, message: string, outcomeUncertain = false): CallToolResult {
  const value = { error: { code, message, outcomeUncertain, automaticRetryPerformed: false } };
  return { isError: true, structuredContent: value, content: [{ type: 'text', text: JSON.stringify(value) }] };
}

export class RemoteService {
  private client?: Client;
  private live = false;
  private plan = false;
  private stars = false;
  private planAgent = false;
  private stageOpening = false;
  private recurring = false;
  private customFields = false;
  private boardPlanSettings = false;
  private graph = false;
  private refreshing?: Promise<WorkspaceAccess>;
  private catalogError?: BridgeError;
  private workspaceAccess: WorkspaceAccess = 'workspace';
  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  async initialize(credential?: string): Promise<WorkspaceAccess> {
    const url = endpoint(this.env);
    const token = credential ?? await accessToken(this.env);
    const client = new Client({ name: 'maddots-mcp-bridge', version: MCP_VERSION });
    this.client = client;
    try {
      await client.connect(new StreamableHTTPClientTransport(url, {
        requestInit: { headers: { Authorization: `Bearer ${token}`, [MCP_CONTRACT_HEADER]: MCP_LIVE_CONTRACT_VERSION, [MCP_GRAPH_HEADER]: MCP_GRAPH_CAPABILITY_VERSION, [MCP_STARS_HEADER]: MCP_STARS_CAPABILITY_VERSION, [MCP_PLAN_AGENT_HEADER]: MCP_PLAN_AGENT_CAPABILITY_VERSION, [MCP_STAGE_OPENING_HEADER]: MCP_STAGE_OPENING_CAPABILITY_VERSION, [MCP_RECURRING_HEADER]: MCP_RECURRING_CAPABILITY_VERSION, [MCP_CUSTOM_FIELDS_HEADER]: MCP_CUSTOM_FIELDS_CAPABILITY_VERSION, [MCP_BOARD_PLAN_SETTINGS_HEADER]: MCP_BOARD_PLAN_SETTINGS_CAPABILITY_VERSION }, redirect: 'error' },
        // The SDK's standalone SSE GET does not inherit requestInit.
        fetch: async (requestUrl, init) => {
          if (new URL(requestUrl).origin !== url.origin) {
            throw new BridgeError('REMOTE_CONNECTION_FAILED', 'Hosted MCP requests must stay on the configured endpoint origin.');
          }
          return fetch(requestUrl, { ...init, redirect: 'error' });
        },
      }));
      let catalog = await this.readCatalog(client, false);
      if (catalog.planAvailable || catalog.starsAvailable || catalog.planAgentAvailable || catalog.stageOpeningAvailable || catalog.recurringAvailable || catalog.customFieldsAvailable || catalog.boardPlanSettingsAvailable || catalog.graphAvailable) catalog = await this.readCatalog(client, catalog.planAvailable, catalog.starsAvailable, catalog.planAgentAvailable, catalog.stageOpeningAvailable, catalog.recurringAvailable, catalog.customFieldsAvailable, catalog.boardPlanSettingsAvailable, catalog.graphAvailable);
      const tools = catalog.tools;
      this.workspaceAccess = verifyCatalog(tools);
      this.catalogError=undefined;
      this.live = tools.some(tool=>tool.name==='resolve_link');
      this.plan = tools.some(tool=>tool.name==='get_my_plan');
      this.stars = tools.some(tool=>tool.name==='list_starred_tasks');
      this.planAgent = tools.some(tool=>PLAN_AGENT_OPERATIONS.some(operation=>operation.tool.name===tool.name));
      this.stageOpening = tools.some(tool=>STAGE_OPENING_OPERATIONS.some(operation=>operation.tool.name===tool.name));
      this.recurring = tools.some(tool=>RECURRING_OPERATIONS.some(operation=>operation.tool.name===tool.name));
      this.customFields = tools.some(tool=>CUSTOM_FIELDS_OPERATIONS.some(operation=>operation.tool.name===tool.name));
      this.graph = tools.some(tool=>GRAPH_OPERATIONS.some(operation=>operation.tool.name===tool.name));
      this.boardPlanSettings = tools.some(tool=>BOARD_PLAN_SETTINGS_OPERATIONS.some(operation=>operation.tool.name===tool.name));
      return this.workspaceAccess;
    } catch (error) {
      await this.close();
      if (error instanceof BridgeError) throw error;
      if (error instanceof StreamableHTTPError && error.code === 401) throw new BridgeError('AUTH_REQUIRED', 'Account authorization is missing, expired, or revoked. Call connect_account with action reconnect. No tool operation was submitted.');
      // SDK transport errors can include untrusted response bodies. Do not log them.
      throw new BridgeError('REMOTE_CONNECTION_FAILED', 'Cannot initialize the hosted MCP. Check the endpoint, token access, and service availability. No tool operation was submitted.');
    }
  }

  // Preserve existing JSON-RPC discovery payloads. The transport opts into
  // personal stars, Plan agents, recurring tasks, custom fields and board Plan settings; authenticated metadata controls further capability discovery.
  private async readCatalog(client:Client,requestPlan:boolean,requestStars=false,requestPlanAgent=false,requestStageOpening=false,requestRecurring=false,requestCustomFields=false,requestBoardPlanSettings=false,requestGraph=false):Promise<{tools:Tool[];planAvailable:boolean;starsAvailable:boolean;planAgentAvailable:boolean;stageOpeningAvailable:boolean;recurringAvailable:boolean;customFieldsAvailable:boolean;boardPlanSettingsAvailable:boolean;graphAvailable:boolean}>{
    const tools:Tool[]=[];let cursor:string|undefined,pages=0,planAvailable=false,starsAvailable=false,planAgentAvailable=false,stageOpeningAvailable=false,recurringAvailable=false,customFieldsAvailable=false,boardPlanSettingsAvailable=false,graphAvailable=false;
    do {
      const meta={...(requestPlan?{'maddots/contract':MCP_PLAN_CONTRACT_VERSION}:{}),...(requestStars?{'maddots/stars':true}:{}),...(requestPlanAgent?{'maddots/plan-agent':true}:{}),...(requestStageOpening?{'maddots/stage-opening':true}:{}),...(requestRecurring?{'maddots/recurring':true}:{}),...(requestCustomFields?{'maddots/custom-fields':true}:{}),...(requestBoardPlanSettings?{'maddots/board-plan-settings':true}:{}),...(requestGraph?{'maddots/graph':true}:{})};
      const params=requestPlan||requestStars||requestPlanAgent||requestStageOpening||requestRecurring||requestCustomFields||requestBoardPlanSettings||requestGraph?{...cursor?{cursor}:{},_meta:meta}:cursor?{cursor}:undefined;
      const page=await client.listTools(params);
      planAvailable ||= page._meta?.['maddots/plan']===true;
      starsAvailable ||= page._meta?.['maddots/stars']===true;
      planAgentAvailable ||= page._meta?.['maddots/plan-agent']===true;
      stageOpeningAvailable ||= page._meta?.['maddots/stage-opening']===true;
      recurringAvailable ||= page._meta?.['maddots/recurring']===true;
      customFieldsAvailable ||= page._meta?.['maddots/custom-fields']===true;
      graphAvailable ||= page._meta?.['maddots/graph']===true;
      boardPlanSettingsAvailable ||= page._meta?.['maddots/board-plan-settings']===true;
      tools.push(...page.tools);cursor=page.nextCursor;
      if(++pages>100||tools.length>1000)throw new BridgeError('REMOTE_CONTRACT_MISMATCH','The hosted MCP catalog exceeded the supported size.');
    }while(cursor);
    return {tools,planAvailable,starsAvailable,planAgentAvailable,stageOpeningAvailable,recurringAvailable,customFieldsAvailable,boardPlanSettingsAvailable,graphAvailable};
  }

  graphAccess(): boolean { return this.graph; }

  boardPlanSettingsAccess(): boolean { return this.boardPlanSettings; }

  customFieldsAccess(): boolean { return this.customFields; }

  recurringAccess(): boolean { return this.recurring; }

  starsAccess(): boolean { return this.stars; }

  planAgentAccess(): boolean { return this.planAgent; }
  stageOpeningAccess(): boolean { return this.stageOpening; }

  planAccess(): boolean { return this.plan; }

  liveAccess(): boolean { return this.live; }

  async refreshCatalog(): Promise<WorkspaceAccess> {
    if(!this.client)throw new BridgeError('NOT_CONNECTED','Initialize the MCP connection before refreshing access.');
    if(!this.refreshing)this.refreshing=(async()=>{
      let catalog=await this.readCatalog(this.client!,this.plan,this.stars,this.planAgent,this.stageOpening,this.recurring,this.customFields,this.boardPlanSettings,this.graph);
      if(!this.plan&&catalog.planAvailable||!this.stars&&catalog.starsAvailable||!this.planAgent&&catalog.planAgentAvailable||!this.stageOpening&&catalog.stageOpeningAvailable||!this.recurring&&catalog.recurringAvailable||!this.customFields&&catalog.customFieldsAvailable||!this.boardPlanSettings&&catalog.boardPlanSettingsAvailable||!this.graph&&catalog.graphAvailable)catalog=await this.readCatalog(this.client!,this.plan||catalog.planAvailable,this.stars||catalog.starsAvailable,this.planAgent||catalog.planAgentAvailable,this.stageOpening||catalog.stageOpeningAvailable,this.recurring||catalog.recurringAvailable,this.customFields||catalog.customFieldsAvailable,this.boardPlanSettings||catalog.boardPlanSettingsAvailable,this.graph||catalog.graphAvailable);
      const tools=catalog.tools;
      this.graph=tools.some(tool=>GRAPH_OPERATIONS.some(operation=>operation.tool.name===tool.name));
      this.workspaceAccess=verifyCatalog(tools);this.catalogError=undefined;this.live=tools.some(tool=>tool.name==='resolve_link');this.plan=tools.some(tool=>tool.name==='get_my_plan');this.stars=tools.some(tool=>tool.name==='list_starred_tasks');this.planAgent=tools.some(tool=>PLAN_AGENT_OPERATIONS.some(operation=>operation.tool.name===tool.name));this.stageOpening=tools.some(tool=>STAGE_OPENING_OPERATIONS.some(operation=>operation.tool.name===tool.name));this.recurring=tools.some(tool=>RECURRING_OPERATIONS.some(operation=>operation.tool.name===tool.name));this.customFields=tools.some(tool=>CUSTOM_FIELDS_OPERATIONS.some(operation=>operation.tool.name===tool.name));this.boardPlanSettings=tools.some(tool=>BOARD_PLAN_SETTINGS_OPERATIONS.some(operation=>operation.tool.name===tool.name));return this.workspaceAccess;
    })().catch(error=>{this.catalogError=error instanceof BridgeError?error:error instanceof StreamableHTTPError&&error.code===401?new BridgeError('AUTH_REQUIRED','Account authorization expired or was revoked. No tool operation was submitted.'):new BridgeError('REMOTE_CONNECTION_FAILED','Cannot refresh hosted MCP capabilities. No project operation was submitted.');throw this.catalogError;}).finally(()=>{this.refreshing=undefined;});
    return this.refreshing;
  }

  async callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<CallToolResult> {
    if(this.catalogError)return failure(this.catalogError.code,this.catalogError.message);
    const definition = (this.graph ? graphCatalogTools : (tools:Tool[])=>tools)([...(this.plan ? (this.workspaceAccess === 'all' ? PLAN_ALL_WORKSPACE_TOOL_DEFINITIONS : PLAN_TOOL_DEFINITIONS) : this.live ? (this.workspaceAccess === 'all' ? LIVE_ALL_WORKSPACE_TOOL_DEFINITIONS : LIVE_TOOL_DEFINITIONS) : (this.workspaceAccess === 'all' ? ALL_WORKSPACE_TOOL_DEFINITIONS : TOOL_DEFINITIONS)), ...(this.stars ? (this.workspaceAccess === 'all' ? STAR_ALL_WORKSPACE_TOOL_DEFINITIONS : STAR_TOOL_DEFINITIONS) : []), ...(this.planAgent ? (this.workspaceAccess === 'all' ? PLAN_AGENT_ALL_WORKSPACE_TOOL_DEFINITIONS : PLAN_AGENT_TOOL_DEFINITIONS) : []), ...(this.stageOpening ? (this.workspaceAccess === 'all' ? STAGE_OPENING_ALL_WORKSPACE_TOOL_DEFINITIONS : STAGE_OPENING_TOOL_DEFINITIONS) : []), ...(this.recurring ? (this.workspaceAccess === 'all' ? RECURRING_ALL_WORKSPACE_TOOL_DEFINITIONS : RECURRING_TOOL_DEFINITIONS) : []), ...(this.customFields ? (this.workspaceAccess === 'all' ? CUSTOM_FIELDS_ALL_WORKSPACE_TOOL_DEFINITIONS : CUSTOM_FIELDS_TOOL_DEFINITIONS) : []), ...(this.boardPlanSettings ? (this.workspaceAccess === 'all' ? BOARD_PLAN_SETTINGS_ALL_WORKSPACE_TOOL_DEFINITIONS : BOARD_PLAN_SETTINGS_TOOL_DEFINITIONS) : []), ...(this.graph ? (this.workspaceAccess === 'all' ? GRAPH_ALL_WORKSPACE_TOOL_DEFINITIONS : GRAPH_TOOL_DEFINITIONS) : [])]).find(tool => tool.name === name);
    if (!definition) return failure('TOOL_UNAVAILABLE', 'This tool is unavailable in the client contract.', false);
    if (!this.client) return failure('NOT_CONNECTED', 'Initialize the MCP connection before calling tools.', false);
    if (signal?.aborted) return failure('CANCELLED', 'The call was cancelled before submission.', false);
    try {
      const params = this.graph&&(GRAPH_OPERATIONS.some(operation=>operation.tool.name===name)||name==='update_project')
        ? {name,arguments:args,_meta:{'maddots/graph':true}}
        : PLAN_OPERATIONS.some(operation => operation.tool.name === name)
        ? { name, arguments: args, _meta: {'maddots/contract': MCP_PLAN_CONTRACT_VERSION} }
        : STAR_OPERATIONS.some(operation => operation.tool.name === name)
          ? {name, arguments:args, _meta:{'maddots/stars':true}}
          : PLAN_AGENT_OPERATIONS.some(operation => operation.tool.name === name)
            ? {name, arguments:args, _meta:{'maddots/plan-agent':true}}
            : STAGE_OPENING_OPERATIONS.some(operation => operation.tool.name === name)
            ? {name, arguments:args, _meta:{'maddots/stage-opening':true}}
            : RECURRING_OPERATIONS.some(operation => operation.tool.name === name)
              ? {name, arguments:args, _meta:{'maddots/recurring':true}}
              : CUSTOM_FIELDS_OPERATIONS.some(operation => operation.tool.name === name)
                ? {name, arguments:args, _meta:{'maddots/custom-fields':true}}
                : BOARD_PLAN_SETTINGS_OPERATIONS.some(operation => operation.tool.name === name)
                  ? {name, arguments:args, _meta:{'maddots/board-plan-settings':true}}
                  : { name, arguments: args };
      return await this.client.callTool(params, undefined, { signal, timeout: 120_000 }) as CallToolResult;
    } catch (error) {
      if (error instanceof StreamableHTTPError && error.code === 401) return failure('AUTH_REQUIRED', 'Account authorization expired or was revoked. Call connect_account with action reconnect. The rejected operation was not retried.');
      const uncertain = definition.annotations?.readOnlyHint !== true;
      return failure('REMOTE_REQUEST_FAILED', uncertain
        ? 'The request did not complete and its outcome is unknown. Inspect current project state before repeating the change. No automatic retry was performed.'
        : 'The retrieval did not complete. No automatic retry was performed.', uncertain);
    }
  }

  async close(): Promise<void> {
    const client = this.client;
    this.client = undefined;
    await client?.close().catch(() => {});
  }
}
