// Whisper, as converted for the browser by Xenova. The revision, size and SHA-256 of every file are fixed here, so a build either gets
// exactly these files or stops. Both models are Apache-2.0.
const TOKENIZER = [
  ["preprocessor_config.json", 339, "a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d"],
  ["tokenizer.json", 2480466, "27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566"],
  ["tokenizer_config.json", 282683, "2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce"],
];

export const MODELS = {
  tiny: {
    repo: "Xenova/whisper-tiny",
    revision: "5332fcc35e32a33b86612b9a57a89be7906102b1",
    common: [
      ["config.json", 2248, "2b2e4e519084e0ea028b19b153f95202735a971870d6844aa26e559edd292e94"],
      ["generation_config.json", 3716, "68ac791fcb4999461a313472125042934656240ba1cba7d1c2627fcbb19ac24c"],
      ...TOKENIZER,
    ],
    // 8-bit weights for the processor, 16-bit and 4-bit ones for the graphics chip.
    cpu: [
      ["onnx/encoder_model_quantized.onnx", 10124910, "fd9d995b9dcb0520f0dbf6cf68651af639fc385f594d9d876e69ca2802dc438e"],
      ["onnx/decoder_model_merged_quantized.onnx", 30727765, "6c0c125986b007d2e3734bec84c18bda0152071b90b87fadac6d7764499927a0"],
    ],
    gpu: [
      ["onnx/encoder_model_fp16.onnx", 16519776, "975ccfeb5cb2096ef3ca858cf4e62473aac515a2af115413910a87be4d3e3886"],
      ["onnx/decoder_model_merged_q4f16.onnx", 46041144, "dc59a0cad1aa37442390f2b3cf9696868e38a570a23901c4efacde71b6690e98"],
    ],
  },
  base: {
    repo: "Xenova/whisper-base",
    revision: "64da57285918e20ea79ea5c88eed7197933abaa8",
    common: [
      ["config.json", 2248, "d1d347fdb422e6347c2f843a90d375aa67ea3f4b3e20d2c3075f9a9f6243685b"],
      ["generation_config.json", 3776, "3bba359e33fdd6dc1c10f71846a477d339b0242f462f70ea1dd73274caa38d05"],
      ...TOKENIZER,
    ],
    cpu: [
      ["onnx/encoder_model_quantized.onnx", 23200850, "3e345e977b55620a37c0c2b2af0644e019afdfad562dcf71eb929bb7274285f9"],
      ["onnx/decoder_model_merged_quantized.onnx", 53707539, "a6beb6baabb66f00b6a686d828c95ffca6146d51900cbad0266cad38f64cf861"],
    ],
    gpu: [
      ["onnx/encoder_model_fp16.onnx", 41333198, "b12013ba360d247e5af6805590501a94b18f14abb5ba2607f992783adcb23c73"],
      ["onnx/decoder_model_merged_q4f16.onnx", 68573265, "aadeadbecc79bee3287cb34f0b37c768a0ddfd243c3367f209e446d9e3ae4c4a"],
    ],
  },
};

/** What runs the models: ONNX Runtime, once for the processor alone and once with WebGPU. */
export const RUNTIME = { cpu: "ort-wasm-simd-threaded", gpu: "ort-wasm-simd-threaded.asyncify" };
