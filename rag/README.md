# Tunnel RAG 源码包

本目录存放独立的 Tunnel RAG 工程源码快照，供 TunnelCrew 开发与联调使用。源码来自 [yufufu001/tunnel_rag 的 e578299 提交](https://github.com/yufufu001/tunnel_rag/tree/e578299688b95508de5729fd9379168017cde185031db051d3841eb65d544bfc)，包名为 `tunnel-rag-e578299-source.zip`。下载后可用 `shasum -a 256 -c SHA256SUMS` 核对。

## 数据和安装

1. 解压源码包，进入解压后的 `tunnel_rag/`。
2. 从[原作者的 data-v4 Release](https://github.com/yufufu001/tunnel_rag/releases/tag/data-v4)下载 `rag-data-v4.zip`，解压到 `tunnel_rag/`。该数据包提供预构建索引和用于原页定位的 PDF。
3. 参照工程自带 `README.md` 安装依赖、准备模型缓存、启动服务。TunnelCrew 联调使用默认的 `http://127.0.0.1:8001/mcp`。

此快照保留代码与文本资料，原仓库中附带的一份 PDF 和运行期数据、模型缓存、虚拟环境及本地配置由各自来源提供。
