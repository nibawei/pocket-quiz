# AI 功能与模型配置

## 接口要求

本项目的 AI 功能使用 **OpenAI 兼容的 Chat Completions 接口**，共用一个 Base URL、API Key 和模型名称。实际请求地址是：

```text
{Base URL}/chat/completions
```

如果填写的 Base URL 已经以 `/chat/completions` 结尾，则直接使用该地址。常见示例：

- DeepSeek：`https://api.deepseek.com/v1`
- 通义千问：`https://dashscope.aliyuncs.com/compatible-mode/v1`
- Kimi：`https://api.moonshot.cn/v1`
- 智谱 GLM：`https://open.bigmodel.cn/api/paas/v4`
- OpenAI：`https://api.openai.com/v1`
- 本机 Ollama：`http://localhost:11434/v1`

「AI 设置」页内置上述常见服务商的预设按钮，选择后会自动填入 Base URL 和模型名称，也可切换为自定义地址。

Base URL 允许 HTTPS，或本机回环地址上的 HTTP；其他 HTTP 地址会被拒绝，避免以明文发送 API Key。浏览器直连要求模型服务允许跨域（CORS）；如果服务不支持浏览器跨域，请填写兼容的代理地址。Ollama 等本地服务可能需要单独配置 `OLLAMA_ORIGINS`。

## 配置步骤

1. 打开侧栏「AI 设置」。
2. 填写 Base URL、模型名称和 API Key。
3. 可按需关闭「加入错题后自动解析」。
4. 点击「测试连接」验证地址、密钥和模型是否可用；测试不会保存配置。
5. 点击「保存」。

保存后，AI 功能入口会自动出现在对应页面：

- 首页导入卡片：「AI 生成题目」
- 答题页：答案揭示前的「AI 提示」
- 错题本：「AI 针对练习」与每道错题内的 AI 解析
- 未配置完整模型信息或没有 API Key 时，上述功能入口隐藏，只保留「AI 设置」。

## API Key 的保存与安全

- API Key 不会写入 `localStorage`、题目、错题、答题进度或任何导出 JSON，也不会显示在错误文本中。
- 保存时，使用 Web Crypto 生成不可导出的 AES-GCM CryptoKey，用它对 API Key 加密；密文与 CryptoKey 保存在同源 IndexedDB 中。页面重新打开时会自动解密并恢复，不需要重复输入。
- 设置页的 Key 输入框不会回显已保存内容；保存后输入框立即清空。
- 请求使用 `Authorization: Bearer`，并禁用跨源重定向、cookie 发送与 referrer 传递。Key 不会放入 URL。
- 如果浏览器环境不支持 Web Crypto 或 IndexedDB，不会退化为明文保存；Key 只保留在当前页面内存中，并显示警告。
- 同源脚本、浏览器扩展或已经被控制的设备在页面运行期间仍可能读取使用中的密钥。对共享部署或更高安全要求的场景，请使用服务端代理保存密钥。
- 文档与配置中不要写入真实 API Key；通常建议使用独立域名或端口部署此应用。

## AI 功能说明

- **AI 生成题目**：可填写学科、知识点/出题范围，支持 1–30 题、选择/判断/填空/解答题以及期末/考研难度。结果先进入导入校对页，确认并保存后才写入题库。
- **错题自动解析**：加入错题后，如果已开启自动解析，则在后台生成解析并保存到该错题的 AI 解析字段。失败不会改动原错题，可手动重新解析。
- **题目引导提示**：答题时生成不直接透露最终答案的提示，可请求另一条提示；提示只存在于当前题目，不写入进度。
- **错题针对练习**：按当前学科筛选的错题生成 5 道新题；筛选结果超过 20 道时使用最近更新的 20 道。同样先进入导入校对页。

AI 生成内容可能不准确。保存前请查看校对页，不要在不加判断的情况下直接使用。调用 AI 时，题目、错题、主题和提示词会发送到你配置的 API 地址。
