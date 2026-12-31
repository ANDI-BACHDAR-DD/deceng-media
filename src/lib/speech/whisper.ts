import { AutoProcessor, AutoTokenizer, env, Tensor, WhisperForConditionalGeneration, type Processor } from "@huggingface/transformers";
import type { Ear, Heard, Language } from "./listen";
import { readTokens, unloop } from "./text";

export interface WhisperSource {
  /** Where the folders of the models are. */
  folder: string;
  name: string;
  device: "webgpu" | "wasm" | "cpu";
  /** Hands over a file by its address. The model never goes to the network by itself. */
  fetch?: typeof fetch;
}
/** Languages that a small model takes for each other. */
const NEAR_INDONESIAN = ["<|id|>", "<|ms|>", "<|jw|>", "<|su|>"];
const MOST_TOKENS = 220;

interface Config {
  decoder_start_token_id: number;
  no_timestamps_token_id: number;
  lang_to_id: Record<string, number>;
}

export async function loadWhisper(source: WhisperSource): Promise<Ear> {
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = source.folder;
  env.useBrowserCache = false;
  env.useWasmCache = false;
  if (source.fetch) env.fetch = source.fetch;
  const dtype = source.device === "webgpu" ? { encoder_model: "fp16", decoder_model_merged: "q4f16" } as const : "q8";
  const [tokenizer, processor, model] = await Promise.all([
    AutoTokenizer.from_pretrained(source.name),
    AutoProcessor.from_pretrained(source.name) as Promise<Processor>,
    WhisperForConditionalGeneration.from_pretrained(source.name, { dtype, device: source.device }),
  ]);
  const config = model.generation_config as unknown as Config;
  const firstMoment = config.no_timestamps_token_id + 1;
  const look = async (sound: Float32Array) => ((await processor(sound)) as { input_features: Tensor }).input_features;

  async function write(features: Tensor, language: Language, length: number, extra: Record<string, number>): Promise<{ result: Heard; looped: boolean }> {
    const output = (await model.generate({ inputs: features, language, task: "transcribe", return_timestamps: true, max_new_tokens: MOST_TOKENS, ...extra } as Parameters<typeof model.generate>[0])) as Tensor;
    const all = ((output.tolist() as (bigint | number)[][])[0] ?? []).map(Number);
    // Four tokens say what is asked for. The rest up to the end mark is the answer. Marks between the two are not words.
    const answer = all.slice(3).filter((token) => token < config.decoder_start_token_id - 1 || token >= firstMoment);
    const { parts, heard } = readTokens(answer, firstMoment, length);
    let looped = false;
    const segments = parts.map(({ start, end, tokens }) => {
      const clean = unloop(tokenizer.decode(tokens, { skip_special_tokens: true }));
      looped ||= clean.looped;
      return { start, end, text: clean.text };
    });
    return { result: { segments, heard }, looped };
  }

  return {
    async hear(sound, language) {
      const features = await look(sound);
      const length = sound.length / 16_000;
      const first = await write(features, language, length, {});
      if (!first.looped) return first.result;
      // Stuck. Once more, and this time no four words may come twice.
      const second = await write(features, language, length, { no_repeat_ngram_size: 4 });
      return second.looped ? first.result : second.result;
    },
    async lean(sound) {
      const start = new Tensor("int64", BigInt64Array.of(BigInt(config.decoder_start_token_id)), [1, 1]);
      const { logits } = (await model({ input_features: await look(sound), decoder_input_ids: start })) as { logits: Tensor };
      const score = (mark: string) => Number(logits.data[config.lang_to_id[mark] ?? 0]);
      return Math.max(...NEAR_INDONESIAN.map(score)) - score("<|en|>");
    },
  };
}
