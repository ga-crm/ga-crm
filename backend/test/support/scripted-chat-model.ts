import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, AIMessageChunk } from '@langchain/core/messages';
import type { BaseMessage } from '@langchain/core/messages';
import { ChatGenerationChunk } from '@langchain/core/outputs';
import type { ChatResult } from '@langchain/core/outputs';
import type { ChatModelOptions } from '../../src/modules/ai/adapters/ai-chat-model.adapter.js';

/** What the fake provider answers to one call. */
export interface Reply {
  text?: string;
  toolCalls?: { name: string; args: Record<string, unknown> }[];
  /** An HTTP error from the provider, e.g. 401 for a bad key. */
  status?: number;
}

/** One call the fake received. */
export interface SeenCall {
  kind: 'router' | 'summary' | 'suggestions' | 'memory' | 'chat';
  options: ChatModelOptions;
  messages: BaseMessage[];
  /** The tools bound for this call, or null when none were. */
  tools: string[] | null;
}

export type Script = (call: SeenCall) => Reply;

const kindOf = (messages: BaseMessage[]): SeenCall['kind'] => {
  const head = messages[0]?.text ?? '';
  if (head.startsWith('Classify')) return 'router';
  if (head.startsWith('Update the running summary')) return 'summary';
  if (head.startsWith('You suggest what')) return 'suggestions';
  if (head.startsWith('You keep a short memory')) return 'memory';
  return 'chat';
};

const failure = (status: number) =>
  Object.assign(new Error(`provider error ${status}`), { status });

/**
 * A LangChain chat model whose answers come from a script, so e2e tests drive tool rounds,
 * router answers and provider errors without the internet. It records every call.
 */
export class ScriptedChatModel extends BaseChatModel {
  private tools: string[] | null = null;

  constructor(
    readonly options: ChatModelOptions,
    private readonly script: Script,
    private readonly log: SeenCall[],
  ) {
    super({});
  }

  _llmType(): string {
    return 'scripted';
  }

  override bindTools(tools: { name: string }[]) {
    const bound = new ScriptedChatModel(this.options, this.script, this.log);
    bound.tools = tools.map((item) => item.name);
    return bound as unknown as ReturnType<BaseChatModel['withConfig']>;
  }

  private reply(messages: BaseMessage[]): Reply {
    const call: SeenCall = {
      kind: kindOf(messages),
      options: this.options,
      messages: [...messages],
      tools: this.tools,
    };
    this.log.push(call);
    const reply = this.script(call);
    if (reply.status) throw failure(reply.status);
    return reply;
  }

  private toolCallsOf(reply: Reply) {
    return (reply.toolCalls ?? []).map((item, index) => ({
      id: `call_${this.log.length}_${index}`,
      name: item.name,
      args: item.args,
      type: 'tool_call' as const,
    }));
  }

  async _generate(messages: BaseMessage[]): Promise<ChatResult> {
    const reply = this.reply(messages);
    const text = reply.text ?? '';
    return {
      generations: [
        {
          text,
          message: new AIMessage({
            content: text,
            tool_calls: this.toolCallsOf(reply),
          }),
        },
      ],
    };
  }

  async *_streamResponseChunks(
    messages: BaseMessage[],
  ): AsyncGenerator<ChatGenerationChunk> {
    const reply = this.reply(messages);
    for (const piece of (reply.text ?? '').match(/.{1,8}/gsu) ?? [])
      yield new ChatGenerationChunk({
        text: piece,
        message: new AIMessageChunk({ content: piece }),
      });
    const calls = this.toolCallsOf(reply);
    if (calls.length > 0)
      yield new ChatGenerationChunk({
        text: '',
        message: new AIMessageChunk({
          content: '',
          tool_call_chunks: calls.map((call, index) => ({
            id: call.id,
            name: call.name,
            args: JSON.stringify(call.args),
            index,
            type: 'tool_call_chunk' as const,
          })),
        }),
      });
  }
}
