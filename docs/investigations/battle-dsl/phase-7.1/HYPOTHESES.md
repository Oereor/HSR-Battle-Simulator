# 假设与反证

[W 编号](WAVES.md) · [观察原文](OBSERVATIONS.md) · [实验队列](EXPERIMENTS.md)。配置固定 dde48a7，本地指 71a93f8，实机版本未知。Confirmed 限于注明对象，High confidence 表示多项相符，Hypothesis 为待检解释，Unknown 为无法区分，Contradicted 仅否定指定命题。

|编号|判断及适用范围|支持与仍未排除的解释|
|---|---|---|
|H-A-00|Contradicted，换波必吞追击或所有独立插入|OBS-702、703、705 构成反例。不能反推一切插入都保留|
|H-A-01|原请求保留，实机 Unknown|SIM-W1 前组在本地 Confirmed。后组没有旧请求也得到同样结果|
|H-A-02|中止后重发，Hypothesis|W1/3/7/8/9 有重试路径，OBS-702 未观察到中止，首次入队前也能置位|
|H-A-03|保留资源再触发，High confidence 作为可行解释|W2/5/6/10 有阈值复核，SIM-W1 后组可复现。不能确认每次都会重试|
|H-A-04|失效后重选，High confidence 限明确描述样本|W7/8/9 与 OBS-705 相容。执行时、再次申请时、入场时选敌尚不可区分|
|H-A-05|常见追击跨波不丢 High confidence，全部角色或统一底层实现 Unknown|OBS-704 获 OBS-705/706 补强，缺少逐角色清单。显式配置重试、公共等待与混合实现均可解释|
|H-A-06|实机所有额外回合高于追击 Unknown|OBS-701 缺少同时合格证据。A2-01 仅改变资格即可反转本地顺序|
|H-B-01|赐福向同一队友重施后恢复完整效果 High confidence|OBS-707 与 B71-05 相符。延长或保留不是当前首选解释，首次扣时、同实例刷新与重建仍待分辨|
|H-B-02|不可叠加均同样刷新 Hypothesis，实机监听重入 Unknown|SIM-B-01/02 表明本地 ID 会影响回调与首扣。实机同图标不能证明同一身份|
|H-C-01|本地随机消费与分支隔离 Confirmed，仅限 C71-05 至 07|相同选项可能对应不同抽数。实机抽数、稳定排序与任意栈复制 Unknown|
