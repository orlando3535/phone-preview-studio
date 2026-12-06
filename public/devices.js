// 机型库：尺寸是「CSS 像素」（也就是手机浏览器的视口尺寸），不是物理像素。
// 数据来源是各家公布的分辨率 + 系统密度换算出的大众值；同一台机器在系统里调过「显示大小」还会变，
// 这里给的是出厂默认。预测机型（iPhone 18 系列、iPhone Duo）按现有爆料标了 est。

const SAFE = {
  none: [20, 0],
  notch: [48, 34],
  island: [59, 34],
  punch: [30, 16],
  water: [28, 16],
};

const RADIUS = { none: 0, notch: 44, island: 52, punch: 26, water: 26 };

let seq = 0;
const uid = (brand, name) => (brand + '-' + name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'd' + (++seq);

function phone(brand, name, year, w, h, dpr, notch, extra = {}) {
  const [safeTop, safeBottom] = SAFE[notch] || SAFE.none;
  return {
    id: uid(brand, name), brand, name, year, dpr,
    notch, radius: RADIUS[notch] ?? 26,
    states: [{ label: '竖屏', w, h, safeTop, safeBottom }],
    ...extra,
  };
}

function fold(brand, name, year, open, close, extra = {}) {
  return {
    id: uid(brand, name), brand, name, year, dpr: 2, notch: 'punch', radius: 26,
    foldable: true,
    states: [
      { label: '展开', w: open[0], h: open[1], safeTop: 30, safeBottom: 16 },
      { label: '合上', w: close[0], h: close[1], safeTop: 30, safeBottom: 16 },
    ],
    ...extra,
  };
}

export const DEVICES = [
  // ---------------- Apple ----------------
  phone('Apple', 'iPhone 11', 2019, 414, 896, 2, 'notch'),
  phone('Apple', 'iPhone 11 Pro', 2019, 375, 812, 3, 'notch'),
  phone('Apple', 'iPhone 11 Pro Max', 2019, 414, 896, 3, 'notch'),
  phone('Apple', 'iPhone SE (2/3)', 2022, 375, 667, 2, 'none'),
  phone('Apple', 'iPhone 12 mini', 2020, 375, 812, 3, 'notch'),
  phone('Apple', 'iPhone 12', 2020, 390, 844, 3, 'notch'),
  phone('Apple', 'iPhone 12 Pro', 2020, 390, 844, 3, 'notch'),
  phone('Apple', 'iPhone 12 Pro Max', 2020, 428, 926, 3, 'notch'),
  phone('Apple', 'iPhone 13 mini', 2021, 375, 812, 3, 'notch'),
  phone('Apple', 'iPhone 13', 2021, 390, 844, 3, 'notch'),
  phone('Apple', 'iPhone 13 Pro', 2021, 390, 844, 3, 'notch'),
  phone('Apple', 'iPhone 13 Pro Max', 2021, 428, 926, 3, 'notch'),
  phone('Apple', 'iPhone 14', 2022, 390, 844, 3, 'notch'),
  phone('Apple', 'iPhone 14 Plus', 2022, 428, 926, 3, 'notch'),
  phone('Apple', 'iPhone 14 Pro', 2022, 393, 852, 3, 'island'),
  phone('Apple', 'iPhone 14 Pro Max', 2022, 430, 932, 3, 'island'),
  phone('Apple', 'iPhone 15', 2023, 393, 852, 3, 'island'),
  phone('Apple', 'iPhone 15 Plus', 2023, 430, 932, 3, 'island'),
  phone('Apple', 'iPhone 15 Pro', 2023, 393, 852, 3, 'island'),
  phone('Apple', 'iPhone 15 Pro Max', 2023, 430, 932, 3, 'island'),
  phone('Apple', 'iPhone 16', 2024, 393, 852, 3, 'island'),
  phone('Apple', 'iPhone 16 Plus', 2024, 430, 932, 3, 'island'),
  phone('Apple', 'iPhone 16 Pro', 2024, 402, 874, 3, 'island'),
  phone('Apple', 'iPhone 16 Pro Max', 2024, 440, 956, 3, 'island'),
  phone('Apple', 'iPhone 16e', 2025, 390, 844, 3, 'notch'),
  phone('Apple', 'iPhone 17', 2025, 402, 874, 3, 'island'),
  phone('Apple', 'iPhone 17 Air', 2025, 420, 912, 3, 'island'),
  phone('Apple', 'iPhone 17 Pro', 2025, 402, 874, 3, 'island'),
  phone('Apple', 'iPhone 17 Pro Max', 2025, 440, 956, 3, 'island'),
  phone('Apple', 'iPhone 18', 2026, 402, 874, 3, 'island', { est: true }),
  phone('Apple', 'iPhone 18 Air', 2026, 420, 912, 3, 'island', { est: true }),
  phone('Apple', 'iPhone 18 Pro', 2026, 410, 890, 3, 'island', { est: true }),
  phone('Apple', 'iPhone 18 Pro Max', 2026, 448, 972, 3, 'island', { est: true }),
  fold('Apple', 'iPhone Duo', 2026, [768, 884], [402, 874], { est: true, note: '折叠屏，参数按爆料估算' }),

  // ---------------- 华为 ----------------
  phone('华为', 'Mate 40 Pro', 2020, 414, 892, 3, 'punch'),
  phone('华为', 'Mate 50', 2022, 409, 900, 3, 'punch'),
  phone('华为', 'Mate 50 Pro', 2022, 428, 928, 3, 'notch'),
  phone('华为', 'Mate 60', 2023, 420, 900, 3, 'punch'),
  phone('华为', 'Mate 60 Pro', 2023, 420, 907, 3, 'punch'),
  phone('华为', 'Mate 60 Pro+', 2023, 420, 907, 3, 'punch'),
  phone('华为', 'Mate 70', 2024, 420, 900, 3, 'punch'),
  phone('华为', 'Mate 70 Pro', 2024, 424, 908, 3, 'punch'),
  phone('华为', 'Mate 70 Pro+', 2024, 424, 908, 3, 'punch'),
  phone('华为', 'P50', 2021, 409, 900, 3, 'punch'),
  phone('华为', 'P50 Pro', 2021, 400, 880, 3, 'punch'),
  phone('华为', 'P60', 2023, 420, 900, 3, 'punch'),
  phone('华为', 'P60 Pro', 2023, 420, 920, 3, 'punch'),
  phone('华为', 'Pura 70', 2024, 420, 900, 3, 'punch'),
  phone('华为', 'Pura 70 Pro', 2024, 420, 916, 3, 'punch'),
  phone('华为', 'Pura 70 Ultra', 2024, 420, 916, 3, 'punch'),
  phone('华为', 'nova 11', 2023, 393, 851, 3, 'punch'),
  phone('华为', 'nova 12', 2023, 393, 851, 3, 'punch'),
  phone('华为', 'nova 13', 2024, 393, 851, 3, 'punch'),
  fold('华为', 'Mate X2', 2021, [712, 892], [402, 892]),
  fold('华为', 'Mate X3', 2023, [704, 884], [402, 884]),
  fold('华为', 'Mate X5', 2023, [704, 884], [402, 884]),
  fold('华为', 'Mate X6', 2024, [704, 884], [402, 884]),
  fold('华为', 'Mate XT 三折叠', 2024, [712, 892], [402, 892], { note: '三折叠，按展开态预览' }),
  fold('华为', 'Pocket 2', 2024, [393, 851], [340, 340], { note: '小折叠' }),

  // ---------------- 小米 ----------------
  phone('小米', 'Xiaomi 12', 2021, 393, 873, 3, 'punch'),
  phone('小米', 'Xiaomi 12 Pro', 2021, 393, 873, 3, 'punch'),
  phone('小米', 'Xiaomi 12S Ultra', 2022, 393, 873, 3, 'punch'),
  phone('小米', 'Xiaomi 13', 2022, 393, 873, 3, 'punch'),
  phone('小米', 'Xiaomi 13 Pro', 2022, 393, 873, 3, 'punch'),
  phone('小米', 'Xiaomi 13 Ultra', 2023, 393, 873, 3, 'punch'),
  phone('小米', 'Xiaomi 14', 2023, 393, 873, 3, 'punch'),
  phone('小米', 'Xiaomi 14 Pro', 2023, 393, 873, 3, 'punch'),
  phone('小米', 'Xiaomi 14 Ultra', 2024, 393, 873, 3, 'punch'),
  phone('小米', 'Xiaomi 15', 2024, 393, 873, 3, 'punch'),
  phone('小米', 'Xiaomi 15 Pro', 2024, 393, 873, 3, 'punch'),
  phone('小米', 'Redmi K60', 2022, 393, 873, 3, 'punch'),
  phone('小米', 'Redmi K70', 2023, 393, 873, 3, 'punch'),
  phone('小米', 'Redmi Note 12', 2022, 393, 873, 3, 'punch'),
  fold('小米', 'MIX Fold 2', 2022, [692, 878], [393, 878]),
  fold('小米', 'MIX Fold 3', 2023, [700, 880], [393, 880]),
  fold('小米', 'MIX Fold 4', 2024, [704, 884], [393, 884]),
  fold('小米', 'MIX Flip', 2024, [393, 851], [393, 393], { note: '小折叠' }),

  // ---------------- OPPO ----------------
  phone('OPPO', 'Find X3', 2021, 393, 851, 3, 'punch'),
  phone('OPPO', 'Find X5', 2022, 393, 851, 3, 'punch'),
  phone('OPPO', 'Find X5 Pro', 2022, 393, 851, 3, 'punch'),
  phone('OPPO', 'Find X6', 2023, 393, 851, 3, 'punch'),
  phone('OPPO', 'Find X6 Pro', 2023, 393, 851, 3, 'punch'),
  phone('OPPO', 'Find X7', 2024, 393, 851, 3, 'punch'),
  phone('OPPO', 'Find X7 Ultra', 2024, 393, 851, 3, 'punch'),
  phone('OPPO', 'Find X8', 2024, 393, 851, 3, 'punch'),
  phone('OPPO', 'Find X8 Pro', 2024, 393, 851, 3, 'punch'),
  phone('OPPO', 'Reno 9', 2022, 393, 851, 3, 'punch'),
  phone('OPPO', 'Reno 10', 2023, 393, 851, 3, 'punch'),
  phone('OPPO', 'Reno 11', 2023, 393, 851, 3, 'punch'),
  phone('OPPO', 'Reno 12', 2024, 393, 851, 3, 'punch'),
  phone('OPPO', 'Reno 13', 2025, 393, 851, 3, 'punch'),
  fold('OPPO', 'Find N2', 2022, [672, 848], [393, 848]),
  fold('OPPO', 'Find N3', 2023, [700, 880], [393, 880]),
  fold('OPPO', 'Find N5', 2025, [704, 884], [393, 884]),
  fold('OPPO', 'Find N Flip', 2023, [393, 851], [340, 340], { note: '小折叠' }),

  // ---------------- vivo ----------------
  phone('vivo', 'X70', 2021, 393, 851, 3, 'punch'),
  phone('vivo', 'X80', 2022, 393, 851, 3, 'punch'),
  phone('vivo', 'X90', 2022, 393, 851, 3, 'punch'),
  phone('vivo', 'X100', 2023, 393, 851, 3, 'punch'),
  phone('vivo', 'X100 Pro', 2023, 393, 851, 3, 'punch'),
  phone('vivo', 'X200', 2024, 393, 851, 3, 'punch'),
  phone('vivo', 'X200 Pro', 2024, 393, 851, 3, 'punch'),
  phone('vivo', 'S16', 2022, 393, 851, 3, 'punch'),
  phone('vivo', 'S17', 2023, 393, 851, 3, 'punch'),
  phone('vivo', 'S18', 2023, 393, 851, 3, 'punch'),
  phone('vivo', 'S19', 2024, 393, 851, 3, 'punch'),
  fold('vivo', 'X Fold', 2022, [672, 848], [393, 848]),
  fold('vivo', 'X Fold2', 2023, [700, 880], [393, 880]),
  fold('vivo', 'X Fold3', 2024, [704, 884], [393, 884]),
  fold('vivo', 'X Fold3 Pro', 2024, [704, 884], [393, 884]),
  fold('vivo', 'X Flip', 2023, [393, 851], [340, 340], { note: '小折叠' }),
];

export const BRANDS = ['全部', 'Apple', '华为', '小米', 'OPPO', 'vivo'];

export function findDevice(id) {
  return DEVICES.find((d) => d.id === id) || null;
}
