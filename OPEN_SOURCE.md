# 开源方案与选型

## 已直接接入

### Google MediaPipe Tasks Vision

- 用途：`GestureRecognizer` 识别手势；`FaceLandmarker` 输出人脸关键点和 blendshapes，用于微笑、惊讶、张嘴与点头检测。
- 运行位置：浏览器本地，摄像头帧不上传到项目服务器。
- 许可证：Apache-2.0。
- 项目：<https://github.com/google-ai-edge/mediapipe>

### Airbnb Lottie Web

- 用途：导入并播放标准 Lottie JSON 企业动画；使用 Canvas renderer，避免与直播 UI DOM 混合。
- 许可证：MIT。
- 项目：<https://github.com/airbnb/lottie-web>

### Hugging Face Transformers.js（按需加载）

- 用途：在支持 WebGPU 的 Chrome 中运行 `Qwen2.5-0.5B-Instruct`，把自然语言提示词生成受限的特效 JSON。
- 默认不下载；只有选择“本地大模型（实验）”并执行生成时才加载。
- 项目：<https://github.com/huggingface/transformers.js>
- 模型：<https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct>

## 为什么没有默认启用大模型

纯静态 MVP 的核心约束是 `python3 -m http.server` 即开即用。浏览器端 0.5B 模型仍需数百 MB 下载、WebGPU 和较多显存，因此默认使用轻量的提示词意图解析器。它与大模型共用同一份经过白名单校验的特效 DSL，演示流程不会因设备不支持 WebGPU 而中断。

## 生产化建议

- 将 MediaPipe WASM、模型和 Lottie Player 固定版本并部署到自有 CDN，避免公网 CDN 波动。
- 将自定义素材改存 IndexedDB 或对象存储；当前 `localStorage` 方案适合小于 1.8 MB 的 MVP 素材。
- 把人脸/手势推理移入 Web Worker，降低低端设备主线程压力。
- 对不同主播采集校准样本，按光线、距离和角度调整表情阈值。
- 若接云端生成模型，应由后端保管 API Key，并让模型只返回同一套受限特效 DSL。
