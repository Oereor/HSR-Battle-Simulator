# 复验
Node 26.5.0，pnpm 11.9.0。pnpm install --frozen-lockfile 成功，更新提示元数据网络警告。pnpm build:headless 与 E 交接所列五个只读脚本通过。
注册表扩展初版类型推断把场景 ID 扩成 string，导致 TS7053，后续泛型尝试 TS2345。改为注册项联合类型后 typecheck 通过，pnpm test 655 项通过。
