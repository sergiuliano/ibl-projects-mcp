import type {Transport} from '@modelcontextprotocol/sdk/shared/transport.js';
import type {CallToolResult} from '@modelcontextprotocol/sdk/types.js';

export type McpToolMetric = {tool:string;responseChars:number;truncated:boolean;latencyMs:number;isError:boolean};
const truncatedResults=new WeakSet<object>();
export function markMcpResultTruncated<T extends CallToolResult>(result:T,truncated:boolean):T{
  if(truncated)truncatedResults.add(result);return result;
}
export function mcpResultMetrics(tool:string,result:unknown):{responseChars:number;truncated:boolean}{
  const value=result as CallToolResult;
  let truncated=typeof result==='object'&&result!==null&&truncatedResults.has(result);
  const text=value?.content?.length===1&&value.content[0].type==='text'?value.content[0].text:undefined;
  if(typeof text==='string'&&tool==='get_context')truncated ||= text.trimEnd().split('\n').at(-1)?.startsWith('[truncated]')===true;
  if(typeof text==='string'&&tool==='find_nodes'){try{truncated ||= typeof JSON.parse(text).cursor==='string';}catch{/* Only the renderer's JSON cursor is a truncation signal. */}}
  return {responseChars:JSON.stringify(result).length,truncated};
}

// Attach after server.connect, before submitting requests. Nothing from arguments
// or results is retained; only a bounded set of in-flight IDs and fixed names.
export function observeMcpToolTransport(transport:Transport,knownNames:ReadonlySet<string>,record:(metric:McpToolMetric)=>void):void{
  const pending=new Map<string|number,{tool:string;started:number}>(),receive=transport.onmessage,send=transport.send.bind(transport);
  transport.onmessage=(message,extra)=>{
    if('method' in message&&message.method==='tools/call'&&'id' in message){
      const name=message.params?.name;
      if(typeof name==='string'&&knownNames.has(name))pending.set(message.id,{tool:name,started:performance.now()});
    }
    receive?.(message,extra);
  };
  transport.send=async(message,options)=>{
    if('id' in message&&message.id!==undefined&&('result' in message||'error' in message)){
      const call=pending.get(message.id);
      if(call){pending.delete(message.id);const result='result' in message?message.result:message.error;
        try{record({...mcpResultMetrics(call.tool,result),tool:call.tool,latencyMs:Math.max(0,performance.now()-call.started),isError:'error' in message||(result as CallToolResult)?.isError===true});}catch{/* Metrics never change an operation's result. */}
      }
    }
    await send(message,options);
  };
}
