# E0.3 in-progress
核对 Scenario D 的提取接口和 4.7.0 正式服配置。

Observed HSR-Database moc group 1037 slot 3 含 5014020 召唤 5012120。AvatarSkillConfig 中 SkillAha 有两级，Enka 未提供对应四人全部节点，保留两级，不因缺失假定启用。

Node 26 不支持 --experimental-transform-types，改用 Node 24。150110 HideInUI 且没有 LevelUpSkillID，不能默认取 1。
E0.3 implemented，elation --check、eslint 通过。acheron --check 原文件哈希 607e6b06 与锁 cb781737 不符，将以 --check-equivalent 对照。

E0.3 verified。Node 24.19.0 下运行 node --experimental-transform-types scripts/extract-wave-one.mjs --scenario elation 生成，追加 --check 验证。acheron --check-equivalent --input static/acheron-team-config.json --check 通过。保留原锁。Database 代码按 scripts/elation.lock.json 用 7c14aacf archive，生成物读取同级 HSR-Database、校验 manifest 及文件 SHA256。提取只读 static/sw999-team-config.json，不带账户字段。维护者确认实际站位为银狼LV.999 1、火花 2、星神★阿哈 3、真珠 4。4 人 80 E2 无显式奇缘；普攻 6，其余主技能和欢愉技 10；1511601→151131 等级 1。150110 全等级在 unboundSkills，升格全等级在 ascension。skillPoints 供 progression 使用。
Derived 银狼、火花、真珠、星神静态速度依次 188.232、132.032、179.852、163.212。套装依次 129/325、129/325、110/308、133/329。波次见生成 JSON，保留小数，召唤 5012120 采用 Database 指示的精英上下文。
