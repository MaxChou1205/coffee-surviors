// 遊戲參數。改完存檔，重新整理遊戲頁面即生效（不用重開伺服器）。
// 倍率類的值：1 = 原版數值。不需要的項目可以刪掉或保持 1。
globalThis.COFFEE_CONFIG = {
  expRate: 2, // 經驗值倍率：關卡內等級、角色 Base / Job 經驗
  dropRate: 1, // 一般怪裝備掉落機率倍率（機率超過 100% 視為必掉）
  dropCap: 1, // 每場一般怪裝備掉落件數上限倍率（原版 4 件 × 難度倍率）
  refineRate: 1, // 精煉成功率倍率（原版 +5:90% +6:80% +7:60% +8:40% +9:30% +10:20%，最高 100%）

  // 掉落裝備品質權重，依序：普通、優良、稀有、史詩、傳說、遺物。數字越大越常出現。
  qualityWeights: [55, 25, 13, 6.6, 1.5, 0],

  // 角色能力值倍率，可用的 key：
  // 素質：str agi vit int dex luk atk matk
  // 攻擊：damageMult critChance critMult doubleChance pierceChance extraProjectiles areaMult haste castHaste
  // 生存：maxHp armor damageReduction(上限 60%) flee(上限 50%) regen lifesteal revives
  // 其他：speedMult(移動速度) expMult zenyMult(金錢) discovery(掉寶發現) potionMult(藥水效果)
  stats: {
    damageMult: 1.5,
    areaMult: 1.5,
    maxHp: 2,
  },
};
