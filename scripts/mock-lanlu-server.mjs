#!/usr/bin/env node
/**
 * Standalone Offline Mock Lanlu API Server for Frontend UI Development.
 * Simulates Lanlu /api/* endpoints in memory so designers/developers can run
 * `pnpm dev:mock` (or `启动终端.cmd`) without a real Lanlu server or NAS.
 *
 * Tips:
 * - Login with ANY username & password (password "wrong" or "error" triggers the Rhine WARNING denial state).
 * - Typing username "noavatar" or "guest" simulates an account without an uploaded avatar (shows RhineDefaultAvatar).
 * - Edits (favorite, archive metadata, delete, progress, category/plugin/smart-filter/settings/cron/users) persist in memory.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const serveStatic = args.includes('--static');
const shouldOpenBrowser = args.includes('--open');
const dirIdx = args.indexOf('--dir');
const STATIC_OUT_DIR =
  dirIdx >= 0 && args[dirIdx + 1]
    ? path.resolve(args[dirIdx + 1])
    : path.join(WEB_ROOT, 'out');
const portIdx = args.indexOf('--port');
const PORT = Number(
  (portIdx >= 0 && args[portIdx + 1]) ||
    process.env.MOCK_LANLU_PORT ||
    (serveStatic ? 8082 : 18082)
);

let sessionUser = {
  id: 1,
  username: '缪尔赛思',
  isAdmin: true,
  avatarAssetId: 901,
  createdAt: '2026-01-01T00:00:00Z',
};

const adminUsers = [
  { id: 1, username: '缪尔赛思', isAdmin: true, avatarAssetId: 901, createdAt: '2026-01-01T00:00:00Z' },
  { id: 2, username: '塞雷娅', isAdmin: true, avatarAssetId: 0, createdAt: '2026-02-14T08:30:00Z' },
  { id: 3, username: '赫默', isAdmin: false, avatarAssetId: 0, createdAt: '2026-03-20T12:00:00Z' },
];

const categories = [
  {
    id: 1,
    catid: 'CAT_MANGA_01',
    name: '同人漫画档案',
    scan_path: '/manga/comics',
    description: '标准单行本与同人志漫画样本',
    icon: 'book',
    sort_order: 1,
    enabled: true,
    archive_count: 60,
    plugins: ['ehplugin'],
  },
  {
    id: 2,
    catid: 'CAT_ARTBOOK_02',
    name: '画集与设定集',
    scan_path: '/manga/artbooks',
    description: '高分辨率插画集、设定资料与CG合集',
    icon: 'image',
    sort_order: 2,
    enabled: true,
    archive_count: 56,
    plugins: [],
  },
  {
    id: 3,
    catid: 'CAT_RESEARCH_03',
    name: '实验归档样本',
    scan_path: '/manga/lab-samples',
    description: '用于测试分类开关与长标签排版的样本库',
    icon: 'folder',
    sort_order: 3,
    enabled: true,
    archive_count: 54,
    plugins: [],
  },
];

let smartFilters = [
  {
    id: 1,
    name: '未读档案',
    translations: { zh: { text: '未读档案', intro: '尚未开始阅读的新归档' }, en: { text: 'Unread', intro: 'Unread archives' } },
    icon: 'book-open',
    query: '',
    sort_by: 'created_at',
    sort_order: 'desc',
    date_from: '',
    date_to: '',
    newonly: true,
    untaggedonly: false,
    enabled: true,
    sort_order_num: 1,
  },
  {
    id: 2,
    name: '无标签档案',
    translations: { zh: { text: '无标签档案', intro: '等待补充元数据的样本' }, en: { text: 'Untagged', intro: 'Archives without tags' } },
    icon: 'tag',
    query: '',
    sort_by: 'created_at',
    sort_order: 'desc',
    date_from: '',
    date_to: '',
    newonly: false,
    untaggedonly: true,
    enabled: true,
    sort_order_num: 2,
  },
  {
    id: 3,
    name: '最近一周',
    translations: { zh: { text: '最近一周', intro: '近 7 天新增档案' }, en: { text: 'Last 7 Days', intro: 'Added within 7 days' } },
    icon: 'calendar',
    query: '',
    sort_by: 'created_at',
    sort_order: 'desc',
    date_from: '-7',
    date_to: '',
    newonly: false,
    untaggedonly: false,
    enabled: true,
    sort_order_num: 3,
  },
];

const palettes = [
  ['#1c2329', '#b9e432', '#f6f5f2'],
  ['#251b18', '#ff7b00', '#f4ede4'],
  ['#16222a', '#6dd5ed', '#eef5f7'],
  ['#241e2e', '#d6a2e8', '#f5f2f8'],
  ['#1b2a1e', '#98e25b', '#f2f7f0'],
  ['#2c241b', '#f5b041', '#fbf8f1'],
];

const sampleTitles = [
  '[莱茵生态科] 生态穹顶观测手记 Vol.01 [无修正]',
  '[结构科] 莫比乌斯环视觉动力学图谱',
  '[能量科] 源石共振实验记录 #204',
  '[信息合成] Analysis OS 界面设计规范集',
  '[哥伦比亚特辑] 拓荒纪元视觉设定画集',
  '[外勤档案] 孤星计划星轨观测日志',
  '[实验体记录] 缪尔赛思水态分身样本集',
  '[生物工程] 多索雷斯海岸生态考察画册',
  '[档案修复] 旧世代终端界面考古手稿',
  '[同人合集] 莱茵生命日常喜剧四格精选',
  '[概念原画] 维多利亚建筑与等高线测绘',
  '[视觉研究] 工业机械动效曲线解析手册',
  '[特刊] 塞雷娅防卫科装备图鉴',
  '[草稿集] 赫默医疗部研究笔记精选',
  '[合集] 拓荒基地夜间巡检影像集',
  '[画册] 极光与深空光谱采样 2026',
  '[资料] 兰鹿前端离线调试长标题样本 — 用于测试移动端卡片截断、编辑标题自动换行与详情页多行解码不跳动',
  '[实验] 透明通道与高对比度漫画页阅读测试样本',
];

const sampleTags = [
  'artist:rhine_lab,category:doujinshi,character:muelsyse,female:scientist,language:chinese,parody:arknights',
  'artist:columbia_press,category:artbook,character:saria,other:full color,language:chinese,parody:arknights',
  'artist:analysis_os,category:manga,character:silence,female:glasses,other:uncensored,language:japanese',
  'artist:trimounts,category:image set,character:kristen,other:high-res,source:https://example.com/archive/rhine-lab-demo-very-long-url-for-wrapping-check',
  'artist:rhine_lab,category:manga,character:muelsyse,character:silence,language:chinese,parody:arknights',
  'artist:columbia_press,category:doujinshi,character:saria,character:kristen,other:full color,language:japanese',
  '', // untagged sample so "无标签档案" smart filter returns matches
];

const categoryMockConfig = [
  {
    id: 1,
    count: 60,
    seeds: sampleTitles.slice(0, 8),
    prefixes: ['[莱茵生态科]', '[结构科]', '[同人合集]', '[外勤档案]', '[哥伦比亚特辑]', '[防卫科]', '[医疗部]', '[单行本]'],
    themes: [
      '生态穹顶观测手记',
      '莱茵生命日常喜剧四格精选',
      '缪尔赛思水态分身观测日志',
      '塞雷娅防卫科执勤纪事',
      '赫默医疗部夜班手记',
      '特里蒙城区外勤巡检录',
      '孤星计划幕后日常番外',
      '多索雷斯假日考察短篇集',
      '源石研究课茶话会实录',
      '总辖室机密轶事合集',
    ],
  },
  {
    id: 2,
    count: 56,
    seeds: sampleTitles.slice(8, 14),
    prefixes: ['[画册]', '[概念原画]', '[设定集]', '[视觉研究]', '[特刊]', '[全彩插画]', '[档案修复]', '[纪念画集]'],
    themes: [
      '拓荒纪元视觉设定图鉴',
      '维多利亚建筑与等高线测绘',
      '极光与深空光谱采样集',
      '工业机械动效曲线解析图册',
      '哥伦比亚现代主义海报典藏',
      '莱茵生命实验室光影美术集',
      '莫比乌斯环视觉动力学图谱',
      '星轨空间站概念设计原稿',
      '干员制服工艺与材质设定集',
      '旧世代终端界面考古手稿',
    ],
  },
  {
    id: 3,
    count: 54,
    seeds: sampleTitles.slice(14, 18),
    prefixes: ['[实验样本]', '[资料]', '[基准测试]', '[光学验证]', '[排版校验]', '[长标题样本]', '[归档样本]', '[终端调试]'],
    themes: [
      '高对比度漫画页阅读测试样本',
      '瀑布流网格动态重排压测档案',
      '分区行模式跨页加载验证集',
      '横向封面裁剪对齐校验样本',
      '超长标签自动换行与截断实验卷',
      '双页拼合与阅读进度同步样本',
      '多语种乱码过渡排版测试档案',
      '离线预览缓存与缩略图响应测试',
      '液态玻璃磨砂折射对比基准卷',
      '目录索引与智能筛选联动样本',
    ],
  },
];

const archives = [];
{
  let globalIdx = 0;
  for (const cfg of categoryMockConfig) {
    for (let i = 0; i < cfg.count; i += 1) {
      const idx = globalIdx++;
      const vol = String(i + 1).padStart(2, '0');
      const title =
        i < cfg.seeds.length
          ? cfg.seeds[i]
          : `${cfg.prefixes[i % cfg.prefixes.length]} ${cfg.themes[(i + cfg.id * 3) % cfg.themes.length]} Vol.${vol}${i % 7 === 0 ? ' [无修正]' : i % 11 === 0 ? ' — 分区翻页与长标题截断测试样本' : ''}`;
      const arcid = `2BC76BB3C${cfg.id}${String(i + 1).padStart(3, '0')}MK${String(idx).padStart(3, '0')}`;
      const coverId = 1000 + idx;
      const daysAgo = i < 6 ? i : 7 + ((idx * 3) % 180);
      const createdMs = Date.now() - daysAgo * 86_400_000 - (i % 12) * 3_600_000;
      const pagecount = 8 + ((idx * 5) % 36);
      const isLandscapeCover = idx % 5 === 4;
      const progress = idx % 3 === 0 ? Math.min(pagecount, 3 + (idx % 12)) : 0;
      archives.push({
        arcid,
        id: idx + 1,
        category_id: cfg.id,
        title,
        filename: `${arcid}.cbz`,
        description: `莱茵生命离线前端测试样本 #${String(idx + 1).padStart(3, '0')}（分类 #${cfg.id} · 第 ${vol} 卷${isLandscapeCover ? ' · 横向封面样本' : ''}）。支持修改标题、摘要、标签、收藏、进度、删除以及多页漫画阅读器离线预览。`,
        tags: sampleTags[(idx + cfg.id) % sampleTags.length],
        pagecount,
        progress,
        isnew: idx % 4 === 0,
        isfavorite: idx % 5 === 0,
        archivetype: 'archive',
        file_size: 18_500_000 + (idx % 40) * 1_850_000,
        created_at: new Date(createdMs).toISOString(),
        updated_at: new Date(createdMs + 43_200_000).toISOString(),
        last_read_time: progress > 0 ? new Date(Date.now() - (idx % 72) * 3_600_000).toISOString() : '',
        release_at: new Date(createdMs).toISOString().slice(0, 10),
        assets: { cover: coverId },
        cover_asset_id: coverId,
        _landscapeCover: isLandscapeCover,
      });
    }
  }
}

function recomputeCategoryCounts() {
  for (const cat of categories) {
    cat.archive_count = archives.filter((a) => a.category_id === cat.id).length;
  }
}
recomputeCategoryCounts();

const plugins = [
  {
    id: 1,
    namespace: 'ehplugin',
    name: 'E-Hentai Metadata',
    author: 'Lanlu',
    plugin_type: 'Metadata',
    type: 'Metadata',
    version: '2.1.0',
    description: '模拟元数据刮削插件（离线测试，支持配置弹窗与执行模拟）',
    enabled: true,
    has_schema: true,
    icon: '',
    tags: 'metadata,e-hentai',
    parameters: JSON.stringify([
      { name: 'lang', type: 'string', desc: '首选标签语言', value: 'zh', default_value: 'zh' },
      { name: 'jpntitle', type: 'bool', desc: '优先保留日文原标题', value: true, default_value: true },
      { name: 'proxy', type: 'string', desc: '代理地址（留空直连）', value: '', default_value: '' },
    ]),
  },
  {
    id: 2,
    namespace: 'pixivmeta',
    name: 'Pixiv Archive Sync',
    author: 'Lanlu',
    plugin_type: 'Metadata',
    type: 'Metadata',
    version: '1.4.2',
    description: '模拟画师作品元数据与标签同步插件',
    enabled: true,
    has_schema: true,
    icon: '',
    tags: 'metadata,pixiv',
    parameters: JSON.stringify([
      { name: 'include_r18', type: 'bool', desc: '同步敏感分级标签', value: false, default_value: false },
    ]),
  },
  {
    id: 3,
    namespace: 'rhinedemo',
    name: 'Rhine Lab Scanner',
    author: 'Rhine OS',
    plugin_type: 'Script',
    type: 'Script',
    version: '4.2.0',
    description: '离线前端调试示例脚本插件（可用于测试插件开关无刷新切换）',
    enabled: false,
    has_schema: true,
    icon: '',
    tags: 'script,utility',
    parameters: JSON.stringify([
      { name: 'strict_mode', type: 'bool', desc: '严格校验封面比例', value: true, default_value: true },
    ]),
  },
  {
    id: 4,
    namespace: 'rhinefeed',
    name: 'Rhine External Feed',
    author: 'Rhine OS',
    plugin_type: 'Source',
    type: 'Source',
    version: '3.0.1',
    description: '离线模拟在线源插件（提供筛选、搜索、在线阅读与一键下载测试）',
    enabled: true,
    has_schema: true,
    icon: '',
    tags: 'source,mock,comics',
    parameters: JSON.stringify([
      { name: 'page_size', type: 'int', desc: '每页返回条数', value: 12, default_value: 12 },
    ]),
  },
  {
    id: 5,
    namespace: 'columbiafeed',
    name: 'Columbia Art Archive',
    author: 'Columbia Press',
    plugin_type: 'Source',
    type: 'Source',
    version: '1.8.0',
    description: '模拟第二在线插画设定源（测试多源切换与筛选重置）',
    enabled: true,
    has_schema: false,
    icon: '',
    tags: 'source,artbook',
    parameters: '[]',
  },
];

const sourceCatalogItems = {
  rhinefeed: [
    {
      source_namespace: 'rhinefeed',
      remote_id: 'rf-001',
      kind: 'archive',
      title: '[在线源样本] 莱茵生命·结构力学视觉年鉴 2026',
      subtitle: 'RHINE FEED // HIGH-RES',
      cover: '/api/assets/1001',
      tags: ['artist:rhine_lab', 'parody:arknights', 'language:chinese', 'category:artbook'],
      description: '来自离线模拟在线源的档案样本，支持直接点击详情、在线试读以及一键下载到本地测试库。',
      page_count: 8,
      category_tag: 'artbook',
    },
    {
      source_namespace: 'rhinefeed',
      remote_id: 'rf-002',
      kind: 'archive',
      title: '[在线源样本] 孤星轨道与星门测绘图册 Vol.02',
      subtitle: 'RHINE FEED // DOUJINSHI',
      cover: '/api/assets/1005',
      tags: ['artist:trimounts', 'character:kristen', 'parody:arknights', 'language:chinese'],
      description: '测试在线源浏览、搜索、筛选与下载任务的完整交互闭环。',
      page_count: 8,
      category_tag: 'doujinshi',
    },
    {
      source_namespace: 'rhinefeed',
      remote_id: 'rf-003',
      kind: 'archive',
      title: '[在线源样本] 缪尔赛思生态穹顶水培手稿集',
      subtitle: 'RHINE FEED // SPECIMEN',
      cover: '/api/assets/1006',
      tags: ['artist:rhine_lab', 'character:muelsyse', 'female:scientist', 'language:chinese'],
      description: '点击右下角下载按钮会创建模拟任务并将该样本自动写入本地档案库。',
      page_count: 8,
      category_tag: 'doujinshi',
    },
    {
      source_namespace: 'rhinefeed',
      remote_id: 'rf-004',
      kind: 'archive',
      title: '[在线源样本] 塞雷娅防卫科战术护盾设计稿',
      subtitle: 'RHINE FEED // ARCHIVE',
      cover: '/api/assets/1012',
      tags: ['artist:columbia_press', 'character:saria', 'category:manga', 'language:japanese'],
      description: '支持在线流式翻页阅读器与返回动效联调。',
      page_count: 8,
      category_tag: 'manga',
    },
    {
      source_namespace: 'rhinefeed',
      remote_id: 'rf-005',
      kind: 'archive',
      title: '[在线源样本] Analysis OS 终端动效规范白皮书',
      subtitle: 'RHINE FEED // UI SPEC',
      cover: '/api/assets/1003',
      tags: ['artist:analysis_os', 'category:artbook', 'other:full color', 'language:chinese'],
      description: '莱茵生命工业视觉系统与动效曲线示例集合。',
      page_count: 8,
      category_tag: 'artbook',
    },
    {
      source_namespace: 'rhinefeed',
      remote_id: 'rf-006',
      kind: 'archive',
      title: '[在线源样本] 赫默医疗部夜间记录 09',
      subtitle: 'RHINE FEED // MANGA',
      cover: '/api/assets/1013',
      tags: ['artist:rhine_lab', 'character:silence', 'female:glasses', 'category:manga'],
      description: '离线测试样本 #06。',
      page_count: 8,
      category_tag: 'manga',
    },
  ],
  columbiafeed: [
    {
      source_namespace: 'columbiafeed',
      remote_id: 'cf-101',
      kind: 'archive',
      title: '[哥伦比亚源] 拓荒纪元城邦建筑设定集',
      subtitle: 'COLUMBIA PRESS',
      cover: '/api/assets/1004',
      tags: ['artist:columbia_press', 'category:artbook', 'other:high-res', 'language:chinese'],
      description: '模拟第二在线源数据，用于测试插件下拉切换与筛选器刷新。',
      page_count: 8,
      category_tag: 'artbook',
    },
    {
      source_namespace: 'columbiafeed',
      remote_id: 'cf-102',
      kind: 'archive',
      title: '[哥伦比亚源] 深空极光光谱观测档案 2026',
      subtitle: 'COLUMBIA PRESS',
      cover: '/api/assets/1015',
      tags: ['artist:trimounts', 'category:image set', 'other:full color', 'language:english'],
      description: '哥伦比亚在线源测试条目。',
      page_count: 8,
      category_tag: 'artbook',
    },
  ],
};

let nextTaskId = 9003;
const tasks = [
  {
    id: 9001,
    name: '生成封面缩略图',
    task_type: 'generate_thumbnail',
    status: 'completed',
    progress: 100,
    priority: 10,
    group_id: '76385b8991aa4232680fca29d8a913f6c7ddc34a',
    trigger_source: 'manual',
    message: `已完成 ${archives.length} 组离线测试样本封面生成`,
    result: 'ok',
    log: `[mock-worker] generated ${archives.length} SVG covers cleanly\n[mock-worker] source=https://github.com/copurxia/lanlu/releases/download/nightly/very-long-mock-url-to-test-line-wrap`,
    created_at: new Date(Date.now() - 3600_000).toISOString(),
    started_at: new Date(Date.now() - 3595_000).toISOString(),
    completed_at: new Date(Date.now() - 3580_000).toISOString(),
  },
  {
    id: 9002,
    name: '扫描档案目录',
    task_type: 'scan_archive',
    status: 'completed',
    progress: 100,
    priority: 20,
    group_id: 'rhine-mock-scan',
    trigger_source: 'scan_all_categories',
    message: `已索引 ${categories.length} 个分类目录（${archives.length} 个档案）`,
    result: 'ok',
    log: `[mock-worker] scan complete: ${archives.length} archives indexed across ${categories.length} categories`,
    created_at: new Date(Date.now() - 7200_000).toISOString(),
    started_at: new Date(Date.now() - 7190_000).toISOString(),
    completed_at: new Date(Date.now() - 7160_000).toISOString(),
  },
];

const systemSettings = [
  {
    id: 1,
    key: 'SITE_NAME',
    value: '莱茵生命测试终端',
    valueType: 'string',
    category: 'webui',
    description: { zh: '站点标题（离线模拟）', en: 'Site title (offline mock)' },
    isEncrypted: false,
  },
  {
    id: 2,
    key: 'WEBUI_SKIN_PATH',
    value: '/app/data/webui',
    valueType: 'string',
    category: 'webui',
    description: { zh: '自定义前端皮肤挂载目录', en: 'Custom WebUI mount path' },
    isEncrypted: false,
  },
  {
    id: 3,
    key: 'PLUGIN_SOURCE_URLS',
    value: 'https://github.com/copurxia/lanlup/releases/download/nightly',
    valueType: 'string',
    category: 'plugins',
    description: { zh: '插件源地址（测试长链接自动换行）', en: 'Plugin catalog source URLs' },
    isEncrypted: false,
  },
  {
    id: 4,
    key: 'MAX_CONCURRENT_JOBS',
    value: '4',
    valueType: 'integer',
    category: 'performance',
    description: { zh: '后台任务并发上限', en: 'Max concurrent worker tasks' },
    isEncrypted: false,
  },
];

let nextTagId = 10;
const tagsStore = [
  { id: 1, namespace: 'character', name: 'muelsyse', translations: { zh: { text: '缪尔赛思', intro: '莱茵生命生态科主任' }, en: { text: 'Muelsyse', intro: 'Director of Ecology' } }, links: '' },
  { id: 2, namespace: 'character', name: 'saria', translations: { zh: { text: '塞雷娅', intro: '莱茵生命防卫科前主任' }, en: { text: 'Saria', intro: 'Defense Section' } }, links: '' },
  { id: 3, namespace: 'character', name: 'silence', translations: { zh: { text: '赫默', intro: '莱茵生命结构科研究员' }, en: { text: 'Silence', intro: 'Structural Section' } }, links: '' },
  { id: 4, namespace: 'character', name: 'kristen', translations: { zh: { text: '克丽斯腾', intro: '莱茵生命总辖' }, en: { text: 'Kristen', intro: 'Control' } }, links: '' },
  { id: 5, namespace: 'parody', name: 'arknights', translations: { zh: { text: '明日方舟', intro: '泰拉世界观' }, en: { text: 'Arknights', intro: 'Terra' } }, links: '' },
  { id: 6, namespace: 'artist', name: 'rhine_lab', translations: { zh: { text: '莱茵生命', intro: 'Rhine Lab LLC' }, en: { text: 'Rhine Lab', intro: 'Rhine Lab LLC' } }, links: '' },
  { id: 7, namespace: 'language', name: 'chinese', translations: { zh: { text: '中文', intro: '' }, en: { text: 'Chinese', intro: '' } }, links: '' },
  { id: 8, namespace: 'language', name: 'japanese', translations: { zh: { text: '日语', intro: '' }, en: { text: 'Japanese', intro: '' } }, links: '' },
];

let cronRunning = true;
let nextCronId = 3;
const cronTasks = [
  {
    id: 1,
    name: '每日定时扫描档案库',
    cronExpression: '0 3 * * *',
    taskType: 'scan_all_categories',
    taskParameters: '{}',
    enabled: true,
    priority: 30,
    timeoutSeconds: 3600,
    lastRunAt: new Date(Date.now() - 12 * 3600_000).toISOString(),
    lastRunStatus: 'completed',
    nextRunAt: new Date(Date.now() + 12 * 3600_000).toISOString(),
    runCount: 14,
    failureCount: 0,
    createdAt: '2026-01-10T00:00:00Z',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 2,
    name: '每周生成缺失封面',
    cronExpression: '0 4 * * 0',
    taskType: 'generate_thumbnail',
    taskParameters: '{}',
    enabled: false,
    priority: 40,
    timeoutSeconds: 1800,
    lastRunAt: '',
    lastRunStatus: '',
    nextRunAt: '',
    runCount: 3,
    failureCount: 0,
    createdAt: '2026-02-01T00:00:00Z',
    updatedAt: new Date().toISOString(),
  },
];

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function makeCoverSvg(assetId) {
  const matched = archives.find((a) => a.cover_asset_id === assetId);
  const idx = matched ? Math.max(0, matched.id - 1) : Math.max(0, assetId - 1000) % Math.max(1, archives.length);
  const item = matched || archives[idx] || { title: 'Rhine Lab Sample', arcid: 'MOCK-00', pagecount: 8, category_id: 1 };
  const [bg, accent, ink] = palettes[idx % palettes.length];
  const code = `RL-${String(idx + 1).padStart(3, '0')}`;
  const shortTitle = escapeXml(item.title.slice(0, 22));
  const isLandscape = Boolean(item._landscapeCover);
  const w = isLandscape ? 840 : 600;
  const h = isLandscape ? 560 : 800;
  const titleY = isLandscape ? 412 : 654;
  const labelY = isLandscape ? 372 : 610;
  const ruleY = isLandscape ? 442 : 686;
  const metaY = isLandscape ? 482 : 726;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <pattern id="g${idx}" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M40 0H0V40" fill="none" stroke="${ink}" stroke-opacity="0.08" stroke-width="1"/>
      </pattern>
    </defs>
    <rect width="${w}" height="${h}" fill="${bg}"/>
    <rect width="${w}" height="${h}" fill="url(#g${idx})"/>
    <circle cx="${isLandscape ? 640 : 460}" cy="${isLandscape ? 180 : 210}" r="${isLandscape ? 150 : 190}" fill="none" stroke="${accent}" stroke-opacity="0.24" stroke-width="2" stroke-dasharray="6 10"/>
    <circle cx="${isLandscape ? 640 : 460}" cy="${isLandscape ? 180 : 210}" r="${isLandscape ? 105 : 135}" fill="none" stroke="${ink}" stroke-opacity="0.16" stroke-width="1.5"/>
    <path d="M130 ${isLandscape ? 230 : 330} C130 ${isLandscape ? 150 : 250} 220 ${isLandscape ? 130 : 230} 270 ${isLandscape ? 180 : 280} L330 ${isLandscape ? 240 : 340} C380 ${isLandscape ? 290 : 390} 470 ${isLandscape ? 270 : 370} 470 ${isLandscape ? 190 : 290} C470 ${isLandscape ? 110 : 210} 380 ${isLandscape ? 90 : 190} 330 ${isLandscape ? 140 : 240} L270 ${isLandscape ? 200 : 300} C220 ${isLandscape ? 250 : 350} 130 ${isLandscape ? 230 : 330} 130 ${isLandscape ? 150 : 250}" fill="none" stroke="${accent}" stroke-width="14" stroke-opacity="0.88"/>
    <rect x="44" y="48" width="168" height="32" fill="${accent}"/>
    <text x="58" y="70" font-family="monospace" font-size="18" font-weight="700" fill="#111214">${code} // CAT ${item.category_id || 1}</text>
    <text x="44" y="${labelY}" font-family="sans-serif" font-size="22" font-weight="700" fill="${accent}" letter-spacing="3">RHINE LAB ARCHIVE${isLandscape ? ' · WIDE' : ''}</text>
    <text x="44" y="${titleY}" font-family="sans-serif" font-size="26" font-weight="700" fill="${ink}">${shortTitle}</text>
    <line x1="44" y1="${ruleY}" x2="${w - 44}" y2="${ruleY}" stroke="${ink}" stroke-opacity="0.28" stroke-width="1.5"/>
    <text x="44" y="${metaY}" font-family="monospace" font-size="16" fill="${ink}" fill-opacity="0.72">ID: ${escapeXml(item.arcid)} · ${item.pagecount || 8} PAGES · OFFLINE DEMO</text>
  </svg>`;
}

function makeAvatarSvg(label) {
  const initial = escapeXml(Array.from(String(label || 'RL').trim() || 'RL').slice(0, 2).join('').toUpperCase());
  const isCjk = /[\u4e00-\u9fff]/.test(initial);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
    <rect width="240" height="240" fill="#15171a"/>
    <circle cx="120" cy="114" r="92" fill="none" stroke="#b9e432" stroke-width="3" stroke-dasharray="10 6"/>
    <circle cx="120" cy="114" r="68" fill="#1f2328" stroke="#f2f0eb" stroke-opacity="0.2"/>
    <text x="120" y="129" text-anchor="middle" font-family="sans-serif" font-size="${isCjk ? 44 : 52}" font-weight="800" fill="#b9e432">${initial}</text>
    <rect x="40" y="190" width="160" height="24" fill="#b9e432"/>
    <text x="120" y="206" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" fill="#111214">RHINE OPERATOR</text>
  </svg>`;
}

function makeMangaPageSvg(archive, pageNum) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1280" viewBox="0 0 900 1280">
    <rect width="900" height="1280" fill="#faf9f5"/>
    <rect x="34" y="34" width="832" height="1212" fill="#ffffff" stroke="#111214" stroke-width="4"/>
    <rect x="64" y="68" width="772" height="320" fill="#f0eee9" stroke="#111214" stroke-width="3"/>
    <text x="92" y="130" font-family="monospace" font-size="24" font-weight="700" fill="#111214">RHINE LAB // SPECIMEN PAGE ${String(pageNum).padStart(2, '0')} OF ${archive.pagecount || 8}</text>
    <text x="92" y="180" font-family="sans-serif" font-size="30" font-weight="800" fill="#111214">${escapeXml((archive.title || '').slice(0, 26))}</text>
    <text x="92" y="232" font-family="sans-serif" font-size="22" fill="#524f49">本页为不透明漫画纸面测试页 — 背景等高线不得穿透此画面</text>
    <rect x="92" y="274" width="180" height="44" fill="#b9e432"/>
    <text x="114" y="303" font-family="monospace" font-size="20" font-weight="800" fill="#111214">OPAQUE 100%</text>
    <rect x="64" y="420" width="370" height="420" fill="#17181b" stroke="#111214" stroke-width="3"/>
    <circle cx="249" cy="630" r="110" fill="none" stroke="#ff7b00" stroke-width="4" stroke-dasharray="14 8"/>
    <text x="249" y="642" text-anchor="middle" font-family="monospace" font-size="42" font-weight="800" fill="#f2f0eb">P.${String(pageNum).padStart(2, '0')}</text>
    <rect x="466" y="420" width="370" height="420" fill="#f6f5f2" stroke="#111214" stroke-width="3"/>
    <text x="498" y="490" font-family="sans-serif" font-size="24" font-weight="700" fill="#111214">面板交互检查</text>
    <text x="498" y="542" font-family="sans-serif" font-size="20" fill="#444">• 点击中央显隐上下控制栏</text>
    <text x="498" y="584" font-family="sans-serif" font-size="20" fill="#444">• 左右点击或方向键翻页</text>
    <text x="498" y="626" font-family="sans-serif" font-size="20" fill="#444">• 支持单页 / 双页 / 条漫模式</text>
    <rect x="64" y="872" width="772" height="330" fill="#eceae4" stroke="#111214" stroke-width="3"/>
    <text x="450" y="1048" text-anchor="middle" font-family="monospace" font-size="28" font-weight="700" fill="#111214">OFFLINE MOCK READER · ARCHIVE ${escapeXml(archive.arcid)}</text>
  </svg>`;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendSvg(res, svg) {
  res.writeHead(200, {
    'Content-Type': 'image/svg+xml; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
  });
  res.end(svg);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function getEnabledCategoryIds() {
  return new Set(categories.filter((c) => c.enabled).map((c) => c.id));
}

function findSourceItemByArcId(arcid) {
  if (!arcid.startsWith('source:')) return null;
  const parts = arcid.split(':');
  if (parts.length < 3) return null;
  const ns = parts[1];
  const remoteId = parts.slice(2).join(':');
  const pool = sourceCatalogItems[ns] || [];
  const hit = pool.find((x) => x.remote_id === remoteId);
  if (!hit) return null;
  const coverMatch = String(hit.cover || '').match(/(\d+)$/);
  const coverId = coverMatch ? Number(coverMatch[1]) : 1000;
  return {
    arcid,
    id: 5000,
    category_id: 1,
    title: hit.title,
    filename: `${remoteId}.cbz`,
    description: hit.description || hit.subtitle || '',
    tags: (hit.tags || []).join(','),
    pagecount: hit.page_count || 8,
    progress: 0,
    isnew: false,
    isfavorite: false,
    archivetype: 'archive',
    file_size: 18_000_000,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    release_at: new Date().toISOString().slice(0, 10),
    assets: { cover: coverId },
    cover_asset_id: coverId,
  };
}

function filterArchives(urlObj) {
  const rawQ = (urlObj.searchParams.get('filter') || urlObj.searchParams.get('q') || '').trim().toLowerCase();
  const q = rawQ.replace(/^"|"$/g, '').replace(/\$$/, '');
  const catParam = urlObj.searchParams.get('category_id') || urlObj.searchParams.get('category') || '';
  const newonly = urlObj.searchParams.get('newonly') === 'true';
  const favoriteonly = urlObj.searchParams.get('favoriteonly') === 'true';
  const untaggedonly = urlObj.searchParams.get('untaggedonly') === 'true';
  const dateFrom = (urlObj.searchParams.get('date_from') || '').trim();
  const dateTo = (urlObj.searchParams.get('date_to') || '').trim();
  const sortby = urlObj.searchParams.get('sortby') || 'created_at';
  const order = urlObj.searchParams.get('order') || 'desc';

  const enabledSet = getEnabledCategoryIds();
  let list = archives.filter((a) => enabledSet.has(a.category_id));

  if (catParam) {
    const cat = categories.find((c) => String(c.id) === catParam || c.catid === catParam);
    if (cat) {
      list = list.filter((a) => a.category_id === cat.id);
    }
  }
  if (q) {
    list = list.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.tags.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q)
    );
  }
  if (newonly) list = list.filter((a) => a.isnew);
  if (favoriteonly) list = list.filter((a) => a.isfavorite);
  if (untaggedonly) list = list.filter((a) => !a.tags.trim());
  if (dateFrom) {
    const fromTime = Date.parse(dateFrom);
    if (Number.isFinite(fromTime)) {
      list = list.filter((a) => Date.parse(a.created_at) >= fromTime);
    }
  }
  if (dateTo) {
    const toTime = Date.parse(dateTo);
    if (Number.isFinite(toTime)) {
      list = list.filter((a) => Date.parse(a.created_at) <= toTime + 86_399_999);
    }
  }

  list = [...list].sort((a, b) => {
    let cmp = 0;
    if (sortby === 'title') cmp = a.title.localeCompare(b.title);
    else if (sortby === 'pagecount') cmp = a.pagecount - b.pagecount;
    else if (sortby === 'lastread') cmp = (a.last_read_time || '').localeCompare(b.last_read_time || '');
    else if (sortby === 'updated_at') cmp = (a.updated_at || '').localeCompare(b.updated_at || '');
    else if (sortby === 'release_at') cmp = (a.release_at || '').localeCompare(b.release_at || '');
    else cmp = a.created_at.localeCompare(b.created_at);
    return order === 'asc' ? cmp : -cmp;
  });

  return list;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/x-component; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.webmanifest': 'application/manifest+json',
};

function tryServeStatic(req, res, pathname) {
  if (!serveStatic) return false;
  const rel = decodeURIComponent(pathname).replace(/^\/+/, '');
  const resolvedRoot = path.resolve(STATIC_OUT_DIR);
  let filePath = path.resolve(resolvedRoot, rel);

  if (!filePath.startsWith(resolvedRoot)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return true;
  }

  // Next.js 16 static export (trailingSlash: true) requests RSC payloads like `/reader.txt`
  // which live on disk at `/reader/index.txt`. Serve them with `text/x-component` (and 404 if missing;
  // NEVER fall back to index.html or App Router will abort SPA transitions and hard-reload!).
  if (rel.endsWith('.txt')) {
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      const asDirIndexTxt = path.resolve(resolvedRoot, rel.slice(0, -4), 'index.txt');
      if (asDirIndexTxt.startsWith(resolvedRoot) && fs.existsSync(asDirIndexTxt) && fs.statSync(asDirIndexTxt).isFile()) {
        filePath = asDirIndexTxt;
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return true;
      }
    }
  } else if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  } else if (!fs.existsSync(filePath)) {
    const withHtml = `${filePath}.html`;
    const withIndex = path.join(filePath, 'index.html');
    if (fs.existsSync(withHtml)) filePath = withHtml;
    else if (fs.existsSync(withIndex)) filePath = withIndex;
    else if (path.extname(rel)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return true;
    } else {
      filePath = path.join(resolvedRoot, 'index.html');
    }
  }

  if (!fs.existsSync(filePath) || !filePath.startsWith(resolvedRoot)) return false;
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' || ext === '.txt' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    });
    res.end();
    return;
  }

  const urlObj = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const { pathname } = urlObj;

  if (!pathname.startsWith('/api/')) {
    if (tryServeStatic(req, res, pathname)) return;
    sendJson(res, 200, {
      ok: true,
      service: 'Rhine Lab Standalone Mock Lanlu API',
      tip: 'Run `pnpm dev:mock` in apps/web to launch Next.js proxied to this mock server.',
    });
    return;
  }

  // ---- Server Info ----
  if (pathname === '/api/info') {
    return sendJson(res, 200, {
      name: systemSettings.find((s) => s.key === 'SITE_NAME')?.value || '莱茵生命测试终端',
      motd: 'RHINE LAB // STANDALONE MOCK SERVER',
      version: 'mock-1.2',
      version_name: 'Rhine Standalone Preview',
      total_archives: archives.length,
      total_pages_read: archives.reduce((sum, a) => sum + (a.progress || 0), 0),
      has_password: true,
      debug_mode: true,
      nofun_mode: false,
      archives_per_page: 24,
      server_resizes_images: false,
    });
  }

  // ---- Auth ----
  if (pathname === '/api/auth/me') {
    if (!sessionUser) {
      return sendJson(res, 401, { success: false, error: 'Not authenticated' });
    }
    return sendJson(res, 200, { success: true, data: { user: sessionUser } });
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const uname = String(body.username || '').trim();
    const pwd = String(body.password || '');
    if (!uname || !pwd || pwd === 'wrong' || pwd === 'error') {
      return sendJson(res, 401, {
        success: false,
        error: '模拟认证拒绝：输入任意非空密码即可登录（输入 wrong/error 专门用于预览黑橙警戒动效）',
      });
    }
    const existing = adminUsers.find((u) => u.username === uname);
    sessionUser = existing
      ? { ...existing }
      : {
          id: 1,
          username: uname,
          isAdmin: true,
          avatarAssetId: uname.toLowerCase() === 'noavatar' || uname.toLowerCase() === 'guest' ? 0 : 901,
          createdAt: '2026-01-01T00:00:00Z',
        };
    return sendJson(res, 200, {
      success: true,
      data: { user: sessionUser, token: { id: 1, name: 'login', token: 'mock-session-token' } },
    });
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    sessionUser = null;
    return sendJson(res, 200, { success: true, data: null });
  }

  if (pathname === '/api/auth/username' && req.method === 'POST') {
    const body = await readJsonBody(req);
    if (sessionUser && typeof body.username === 'string' && body.username.trim()) {
      sessionUser.username = body.username.trim();
    }
    return sendJson(res, 200, { success: true, data: { user: sessionUser } });
  }

  if (pathname === '/api/auth/password' && req.method === 'POST') {
    return sendJson(res, 200, { success: true, data: null });
  }

  if (pathname.startsWith('/api/auth/avatar/')) {
    const targetName = decodeURIComponent(pathname.slice('/api/auth/avatar/'.length)).trim();
    if (!targetName || targetName.toLowerCase() === 'noavatar' || targetName.toLowerCase() === 'guest') {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ success: false, error: 'No avatar' }));
      return;
    }
    return sendSvg(res, makeAvatarSvg(targetName));
  }

  if (pathname === '/api/auth/tokens' || pathname === '/api/auth/sessions') {
    const key = pathname.endsWith('tokens') ? 'tokens' : 'sessions';
    if (req.method === 'POST') {
      return sendJson(res, 200, { success: true, data: { token: 'mock-token-' + Date.now(), id: Date.now() } });
    }
    return sendJson(res, 200, { success: true, data: { [key]: [] } });
  }

  if (pathname === '/api/auth/step-up/options') {
    return sendJson(res, 200, { success: true, data: { password: true, totp: false, webauthn: false } });
  }

  if (pathname === '/api/auth/webauthn/credentials') {
    return sendJson(res, 200, { success: true, data: { credentials: [] } });
  }

  // ---- Users Admin ----
  if (pathname === '/api/auth/admin/users') {
    if (req.method === 'GET') {
      return sendJson(res, 200, { success: true, data: { users: adminUsers } });
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const created = {
        id: adminUsers.length + 1,
        username: String(body.username || `operator_${adminUsers.length + 1}`),
        isAdmin: Boolean(body.isAdmin),
        avatarAssetId: 0,
        createdAt: new Date().toISOString(),
      };
      adminUsers.push(created);
      return sendJson(res, 200, { success: true, data: { user: created, generatedPassword: 'rhine-mock-password' } });
    }
  }

  const adminUserMatch = pathname.match(/^\/api\/auth\/admin\/users\/(\d+)(?:\/(role|reset-password))?$/);
  if (adminUserMatch) {
    const uid = Number(adminUserMatch[1]);
    const action = adminUserMatch[2];
    const idx = adminUsers.findIndex((u) => u.id === uid);
    if (idx < 0) return sendJson(res, 404, { success: false, error: 'User not found' });
    if (action === 'role' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      adminUsers[idx].isAdmin = Boolean(body.isAdmin);
      return sendJson(res, 200, { success: true, data: { user: adminUsers[idx] } });
    }
    if (action === 'reset-password' && req.method === 'POST') {
      return sendJson(res, 200, { success: true, data: { generatedPassword: 'rhine-reset-password' } });
    }
    if (!action && req.method === 'DELETE') {
      adminUsers.splice(idx, 1);
      return sendJson(res, 200, { success: true, data: null });
    }
  }

  // ---- Assets (SVG Covers & Avatars) ----
  if (pathname.startsWith('/api/assets/')) {
    const id = Number(pathname.slice('/api/assets/'.length));
    if (id === 901) {
      return sendSvg(res, makeAvatarSvg(sessionUser?.username || '缪尔赛思'));
    }
    return sendSvg(res, makeCoverSvg(Number.isFinite(id) ? id : 1000));
  }

  // ---- Categories ----
  if (pathname === '/api/categories' || pathname === '/api/admin/categories') {
    if (req.method === 'GET') {
      recomputeCategoryCounts();
      const list = pathname.includes('/admin/') ? categories : categories.filter((c) => c.enabled);
      return sendJson(res, 200, { success: true, data: list });
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const nextId = categories.reduce((m, c) => Math.max(m, c.id), 0) + 1;
      const created = {
        id: nextId,
        catid: `CAT_CUSTOM_${nextId}`,
        name: body.name || `新分类 ${nextId}`,
        scan_path: body.scan_path || `/manga/custom-${nextId}`,
        description: body.description || '',
        icon: body.icon || 'folder',
        sort_order: Number(body.sort_order || nextId),
        enabled: body.enabled !== false,
        archive_count: 0,
        plugins: body.plugins || [],
      };
      categories.push(created);
      return sendJson(res, 200, { success: true, data: created });
    }
  }

  const catMatch = pathname.match(/^\/api\/(?:admin\/)?categories\/([^/]+)(?:\/(scan))?$/);
  if (catMatch) {
    const catKey = decodeURIComponent(catMatch[1]);
    const subAction = catMatch[2];
    const idx = categories.findIndex((c) => c.catid === catKey || String(c.id) === catKey);
    if (idx < 0) return sendJson(res, 404, { success: false, error: 'Category not found' });
    if (subAction === 'scan' && req.method === 'POST') {
      const taskId = nextTaskId++;
      tasks.unshift({
        id: taskId,
        name: `扫描分类: ${categories[idx].name}`,
        task_type: 'scan_single_category',
        status: 'completed',
        progress: 100,
        priority: 20,
        group_id: `cat-scan-${taskId}`,
        trigger_source: 'manual',
        message: '离线模拟分类扫描完成',
        result: 'ok',
        log: `[mock-worker] scanned category ${categories[idx].name} (${categories[idx].archive_count} archives)`,
        created_at: new Date().toISOString(),
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      });
      return sendJson(res, 200, { success: true, data: { task_id: taskId } });
    }
    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      categories[idx] = { ...categories[idx], ...body };
      return sendJson(res, 200, { success: true, data: categories[idx] });
    }
    if (req.method === 'DELETE') {
      categories.splice(idx, 1);
      return sendJson(res, 200, { success: true });
    }
    return sendJson(res, 200, { success: true, data: categories[idx] });
  }

  // ---- Smart Filters (Public & Admin CRUD) ----
  if (pathname === '/api/smart_filters' || pathname === '/api/admin/smart_filters') {
    if (req.method === 'GET') {
      const items = pathname.includes('/admin/')
        ? smartFilters
        : smartFilters.filter((f) => f.enabled !== false);
      return sendJson(res, 200, { code: 200, success: true, data: { items } });
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const nextId = smartFilters.reduce((m, f) => Math.max(m, f.id), 0) + 1;
      const created = {
        id: nextId,
        name: body.name || `智能分类 ${nextId}`,
        translations: body.translations || {},
        icon: body.icon || 'Filter',
        query: body.query || '',
        sort_by: body.sort_by || '_default',
        sort_order: body.sort_order || 'desc',
        date_from: body.date_from || '',
        date_to: body.date_to || '',
        newonly: Boolean(body.newonly),
        untaggedonly: Boolean(body.untaggedonly),
        enabled: body.enabled !== false,
        sort_order_num: smartFilters.length + 1,
      };
      smartFilters.push(created);
      return sendJson(res, 200, { code: 200, success: true, data: created });
    }
  }

  if (pathname === '/api/admin/smart_filters/reorder' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const orders = Array.isArray(body.orders) ? body.orders : [];
    const orderMap = new Map(orders.map((o) => [Number(o.id), Number(o.sort_order)]));
    smartFilters.forEach((f) => {
      if (orderMap.has(f.id)) f.sort_order_num = orderMap.get(f.id);
    });
    smartFilters.sort((a, b) => (a.sort_order_num || 0) - (b.sort_order_num || 0));
    return sendJson(res, 200, { code: 200, success: true });
  }

  const sfMatch = pathname.match(/^\/api\/admin\/smart_filters\/(\d+)(?:\/(toggle))?$/);
  if (sfMatch) {
    const sfId = Number(sfMatch[1]);
    const action = sfMatch[2];
    const idx = smartFilters.findIndex((f) => f.id === sfId);
    if (idx < 0) return sendJson(res, 404, { success: false, error: 'Smart filter not found' });
    if (action === 'toggle' && req.method === 'POST') {
      smartFilters[idx].enabled = !smartFilters[idx].enabled;
      return sendJson(res, 200, { code: 200, success: true, data: smartFilters[idx] });
    }
    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      smartFilters[idx] = { ...smartFilters[idx], ...body, id: sfId };
      return sendJson(res, 200, { code: 200, success: true, data: smartFilters[idx] });
    }
    if (req.method === 'DELETE') {
      smartFilters.splice(idx, 1);
      return sendJson(res, 200, { code: 200, success: true });
    }
  }

  // ---- Search ----
  if (pathname === '/api/search') {
    const aggregateBy = urlObj.searchParams.get('aggregate_by');
    const page = Math.max(1, Number(urlObj.searchParams.get('page') || 1));
    const pageSize = Math.max(1, Number(urlObj.searchParams.get('pageSize') || 24));
    if (aggregateBy === 'category') {
      const catIds = (urlObj.searchParams.get('category_ids') || '')
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
      const enabledSet = getEnabledCategoryIds();
      const targetIds = catIds.length > 0 ? catIds.filter((id) => enabledSet.has(id)) : [...enabledSet];
      const filteredUrl = new URL(urlObj.toString());
      filteredUrl.searchParams.delete('category_id');
      filteredUrl.searchParams.delete('category');
      const filteredAll = filterArchives(filteredUrl);
      const groups = targetIds.map((cid) => {
        const groupItems = filteredAll.filter((a) => a.category_id === cid);
        return {
          category_id: String(cid),
          data: groupItems.slice(0, pageSize),
          recordsFiltered: groupItems.length,
          recordsTotal: groupItems.length,
        };
      });
      return sendJson(res, 200, {
        data: [],
        groups,
        recordsFiltered: filteredAll.length,
        recordsTotal: archives.length,
      });
    }
    const filtered = filterArchives(urlObj);
    const start = (page - 1) * pageSize;
    return sendJson(res, 200, {
      data: filtered.slice(start, start + pageSize),
      recordsFiltered: filtered.length,
      recordsTotal: filtered.length,
    });
  }

  // ---- Recommendations ----
  if (pathname === '/api/recommendations') {
    const count = Math.max(1, Math.min(24, Number(urlObj.searchParams.get('count') || 12)));
    const excludeArcId = urlObj.searchParams.get('archive_id') || '';
    const enabledSet = getEnabledCategoryIds();
    const pool = archives.filter((a) => enabledSet.has(a.category_id) && a.arcid !== excludeArcId);
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, count);
    return sendJson(res, 200, { success: true, data: shuffled });
  }

  if (pathname === '/api/recommendations/interactions') {
    return sendJson(res, 200, { success: true });
  }

  // ---- Archives Detail / Cover / Files / Page / Metadata / Favorite / Progress / Delete / Download ----
  const arcCoverMatch = pathname.match(/^\/api\/archives\/([^/]+)\/cover$/);
  if (arcCoverMatch) {
    const arcid = decodeURIComponent(arcCoverMatch[1]);
    const item = archives.find((a) => a.arcid === arcid) || findSourceItemByArcId(arcid) || archives[0];
    return sendJson(res, 200, { success: true, cover_asset_id: item?.cover_asset_id || 1000 });
  }

  const arcMetaMatch = pathname.match(/^\/api\/archives\/([^/]+)\/metadata$/);
  if (arcMetaMatch) {
    const arcid = decodeURIComponent(arcMetaMatch[1]);
    const item = archives.find((a) => a.arcid === arcid) || findSourceItemByArcId(arcid) || archives[0];
    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      if (typeof body.title === 'string') item.title = body.title;
      if (typeof body.description === 'string') item.description = body.description;
      if (typeof body.tags === 'string') item.tags = body.tags;
      if (Array.isArray(body.tags)) item.tags = body.tags.join(',');
      item.updated_at = new Date().toISOString();
      return sendJson(res, 200, { success: true, data: item });
    }
    return sendJson(res, 200, {
      ...item,
      assets: { cover: item.cover_asset_id },
    });
  }

  const arcFilesMatch = pathname.match(/^\/api\/archives\/([^/]+)\/files$/);
  if (arcFilesMatch) {
    const arcid = decodeURIComponent(arcFilesMatch[1]);
    const item = archives.find((a) => a.arcid === arcid) || findSourceItemByArcId(arcid) || archives[0];
    const pages = Array.from({ length: item.pagecount || 8 }, (_, i) => {
      const pagePath = `page_${String(i + 1).padStart(2, '0')}.svg`;
      const pageUrl = `/api/archives/${encodeURIComponent(item.arcid)}/page?path=${pagePath}`;
      return {
        path: pagePath,
        url: pageUrl,
        type: 'image',
        title: `Page ${i + 1}`,
        page_number: i + 1,
        metadata: { thumb: pageUrl },
      };
    });
    return sendJson(res, 200, { pages });
  }

  const arcPageMatch = pathname.match(/^\/api\/archives\/([^/]+)\/page$/);
  if (arcPageMatch) {
    const arcid = decodeURIComponent(arcPageMatch[1]);
    const item = archives.find((a) => a.arcid === arcid) || findSourceItemByArcId(arcid) || archives[0];
    const pathParam = urlObj.searchParams.get('path') || 'page_01.svg';
    const numMatch = pathParam.match(/(\d+)/);
    const pageNum = numMatch ? Number(numMatch[1]) : 1;
    return sendSvg(res, makeMangaPageSvg(item, pageNum));
  }

  const arcFavMatch = pathname.match(/^\/api\/archives\/([^/]+)\/favorite$/);
  if (arcFavMatch) {
    const arcid = decodeURIComponent(arcFavMatch[1]);
    const item = archives.find((a) => a.arcid === arcid);
    if (item) item.isfavorite = req.method !== 'DELETE';
    return sendJson(res, 200, { success: true });
  }

  const arcProgMatch = pathname.match(/^\/api\/archives\/([^/]+)\/progress\/(\d+)$/);
  if (arcProgMatch) {
    const arcid = decodeURIComponent(arcProgMatch[1]);
    const item = archives.find((a) => a.arcid === arcid);
    if (item) {
      item.progress = Number(arcProgMatch[2]);
      item.isnew = false;
      item.last_read_time = new Date().toISOString();
    }
    return sendJson(res, 200, { success: true });
  }

  const arcIsNewMatch = pathname.match(/^\/api\/archives\/([^/]+)\/isnew$/);
  if (arcIsNewMatch) {
    const arcid = decodeURIComponent(arcIsNewMatch[1]);
    const item = archives.find((a) => a.arcid === arcid);
    if (item) item.isnew = req.method === 'PUT';
    return sendJson(res, 200, { success: true });
  }

  const arcTankMatch = pathname.match(/^\/api\/archives\/([^/]+)\/tankoubons$/);
  if (arcTankMatch) {
    return sendJson(res, 200, { success: true, data: [] });
  }

  const arcDownloadPartsMatch = pathname.match(/^\/api\/archives\/([^/]+)\/download\/parts$/);
  if (arcDownloadPartsMatch) {
    return sendJson(res, 200, { success: true, multipart: false, parts: [] });
  }

  const arcDownloadMatch = pathname.match(/^\/api\/archives\/([^/]+)\/download$/);
  if (arcDownloadMatch) {
    const arcid = decodeURIComponent(arcDownloadMatch[1]);
    const item = archives.find((a) => a.arcid === arcid) || archives[0];
    const svg = makeMangaPageSvg(item, 1);
    res.writeHead(200, {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(item.arcid)}.svg"`,
    });
    res.end(svg);
    return;
  }

  const arcDeleteMatch = pathname.match(/^\/api\/archives\/([^/]+)$/);
  if (arcDeleteMatch && req.method === 'DELETE') {
    const arcid = decodeURIComponent(arcDeleteMatch[1]);
    const idx = archives.findIndex((a) => a.arcid === arcid);
    if (idx >= 0) {
      archives.splice(idx, 1);
      recomputeCategoryCounts();
    }
    return sendJson(res, 200, { success: true });
  }

  // ---- Metadata Plugin Execution ----
  if (pathname === '/api/metadata_plugin' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const taskId = nextTaskId++;
    const pluginNs = String(body.namespace || 'ehplugin');
    tasks.unshift({
      id: taskId,
      name: `元数据插件: ${pluginNs}`,
      task_type: 'metadata_plugin',
      status: 'completed',
      progress: 100,
      priority: 15,
      group_id: `meta-${taskId}`,
      plugin_namespace: pluginNs,
      trigger_source: 'manual',
      message: `离线模拟执行 ${pluginNs} 完成`,
      result: JSON.stringify({ success: true, data: body.metadata || {} }),
      log: `[mock-plugin] executed ${pluginNs} cleanly`,
      created_at: new Date().toISOString(),
      started_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
    });
    return sendJson(res, 200, { success: true, task_id: taskId, data: { task_id: taskId } });
  }

  // ---- Tankoubons ----
  if (pathname === '/api/tankoubons') {
    return sendJson(res, 200, { success: true, data: [], total: 0 });
  }

  // ---- Tags (Properly Wrapped in { code: 200, data: { ... } }) ----
  if (pathname === '/api/tags/translations') {
    const lang = urlObj.searchParams.get('lang') || 'zh';
    const map = {};
    for (const tag of tagsStore) {
      const fullKey = `${tag.namespace}:${tag.name}`;
      const tr = tag.translations[lang] || tag.translations.zh;
      if (tr?.text) {
        map[fullKey] = `${tag.namespace}:${tr.text}`;
      }
    }
    return sendJson(res, 200, { code: 200, success: true, data: { map } });
  }

  if (pathname === '/api/tags/namespaces') {
    return sendJson(res, 200, {
      code: 200,
      success: true,
      data: { namespaces: ['artist', 'category', 'character', 'female', 'language', 'other', 'parody'] },
    });
  }

  if (pathname === '/api/tags/cloud') {
    const lang = urlObj.searchParams.get('lang') || 'zh';
    const counts = new Map();
    for (const a of archives) {
      for (const raw of String(a.tags || '').split(',')) {
        const t = raw.trim();
        if (!t) continue;
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    const items = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([tag, count]) => {
        const hit = tagsStore.find((x) => `${x.namespace}:${x.name}` === tag);
        const display = hit?.translations?.[lang]?.text ? `${hit.namespace}:${hit.translations[lang].text}` : tag;
        return { tag, display, count };
      });
    return sendJson(res, 200, { code: 200, success: true, data: { items, total: items.length } });
  }

  if (pathname === '/api/tags/autocomplete') {
    const q = (urlObj.searchParams.get('q') || '').trim().toLowerCase();
    const lang = urlObj.searchParams.get('lang') || 'zh';
    const suggestions = tagsStore
      .filter((t) => {
        const full = `${t.namespace}:${t.name}`.toLowerCase();
        const tr = (t.translations?.[lang]?.text || '').toLowerCase();
        return !q || full.includes(q) || tr.includes(q);
      })
      .slice(0, 10)
      .map((t) => {
        const full = `${t.namespace}:${t.name}`;
        const display = t.translations?.[lang]?.text ? `${t.namespace}:${t.translations[lang].text}` : full;
        return { value: full, label: full, display };
      });
    return sendJson(res, 200, { code: 200, success: true, data: { suggestions } });
  }

  if (pathname === '/api/tags/by-name') {
    const tagParam = (urlObj.searchParams.get('tag') || '').trim();
    const hit = tagsStore.find((t) => `${t.namespace}:${t.name}` === tagParam) || null;
    return sendJson(res, 200, { code: 200, success: true, data: hit });
  }

  if (pathname === '/api/tags') {
    const q = (urlObj.searchParams.get('q') || '').trim().toLowerCase();
    const ns = (urlObj.searchParams.get('namespace') || '').trim();
    const limit = Number(urlObj.searchParams.get('limit') || 100);
    const offset = Number(urlObj.searchParams.get('offset') || 0);
    let filtered = tagsStore;
    if (ns) filtered = filtered.filter((t) => t.namespace === ns);
    if (q) {
      filtered = filtered.filter(
        (t) =>
          `${t.namespace}:${t.name}`.toLowerCase().includes(q) ||
          JSON.stringify(t.translations).toLowerCase().includes(q)
      );
    }
    return sendJson(res, 200, {
      code: 200,
      success: true,
      data: { items: filtered.slice(offset, offset + limit), total: filtered.length, limit, offset },
    });
  }

  if (pathname === '/api/admin/tags/names') {
    return sendJson(res, 200, {
      code: 200,
      success: true,
      data: { tags: tagsStore.map((t) => `${t.namespace}:${t.name}`) },
    });
  }

  if (pathname === '/api/admin/tags' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const created = {
      id: nextTagId++,
      namespace: body.namespace || 'other',
      name: body.name || `tag_${nextTagId}`,
      translations: body.translations || {},
      links: body.links || '',
    };
    tagsStore.push(created);
    return sendJson(res, 200, { code: 200, success: true, data: { id: created.id } });
  }

  const adminTagMatch = pathname.match(/^\/api\/admin\/tags\/(\d+)$/);
  if (adminTagMatch) {
    const tid = Number(adminTagMatch[1]);
    const idx = tagsStore.findIndex((t) => t.id === tid);
    if (idx < 0) return sendJson(res, 404, { success: false, error: 'Tag not found' });
    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      tagsStore[idx] = { ...tagsStore[idx], ...body, id: tid };
      return sendJson(res, 200, { code: 200, success: true, data: tagsStore[idx] });
    }
    if (req.method === 'DELETE') {
      tagsStore.splice(idx, 1);
      return sendJson(res, 200, { code: 200, success: true });
    }
  }

  // ---- Source Plugins (Raw Array + Action + Download) ----
  if (pathname === '/api/admin/source-plugins') {
    const sourcePlugins = plugins.filter((p) => p.plugin_type.toLowerCase() === 'source');
    return sendJson(res, 200, sourcePlugins);
  }

  const sourceActionMatch = pathname.match(/^\/api\/admin\/source-plugins\/([^/]+)\/action\/([^/]+)$/);
  if (sourceActionMatch && req.method === 'POST') {
    const ns = decodeURIComponent(sourceActionMatch[1]);
    const action = decodeURIComponent(sourceActionMatch[2]);
    const body = await readJsonBody(req);
    const pool = sourceCatalogItems[ns] || sourceCatalogItems.rhinefeed;

    if (action === 'source_filters') {
      return sendJson(res, 200, {
        success: true,
        data: {
          filters: [
            {
              key: 'category_tag',
              label: '分类',
              type: 'tabs',
              options: [
                { label: '全部', value: '' },
                { label: '画集设定', value: 'artbook' },
                { label: '同人档案', value: 'doujinshi' },
                { label: '单行漫画', value: 'manga' },
              ],
            },
          ],
        },
      });
    }

    let items = [...pool];
    if (body.category_tag) {
      items = items.filter((item) => item.category_tag === body.category_tag);
    }
    if (action === 'source_search' && body.query) {
      const q = String(body.query).toLowerCase();
      items = items.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          (item.tags || []).some((t) => t.toLowerCase().includes(q)) ||
          (item.description || '').toLowerCase().includes(q)
      );
    }
    return sendJson(res, 200, {
      success: true,
      data: {
        items,
        next_page: null,
      },
    });
  }

  const sourceDownloadMatch = pathname.match(/^\/api\/admin\/source-plugins\/([^/]+)\/download$/);
  if (sourceDownloadMatch && req.method === 'POST') {
    const ns = decodeURIComponent(sourceDownloadMatch[1]);
    const body = await readJsonBody(req);
    const pool = sourceCatalogItems[ns] || sourceCatalogItems.rhinefeed;
    const hit = pool.find((x) => x.remote_id === body.remote_id) || pool[0];
    const targetCatId = Number(body.category_id) || categories[0]?.id || 1;
    const taskId = nextTaskId++;

    if (hit && !archives.some((a) => a.title === hit.title)) {
      const coverMatch = String(hit.cover || '').match(/(\d+)$/);
      const coverId = coverMatch ? Number(coverMatch[1]) : 1000;
      const arcid = `SRC${String(taskId)}MOCK`;
      archives.unshift({
        arcid,
        id: archives.length + 1,
        category_id: targetCatId,
        title: hit.title,
        filename: `${arcid}.cbz`,
        description: hit.description || '从在线源模拟下载的档案',
        tags: (hit.tags || []).join(','),
        pagecount: hit.page_count || 8,
        progress: 0,
        isnew: true,
        isfavorite: false,
        archivetype: 'archive',
        file_size: 21_000_000,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_read_time: '',
        release_at: new Date().toISOString().slice(0, 10),
        assets: { cover: coverId },
        cover_asset_id: coverId,
      });
      recomputeCategoryCounts();
    }

    tasks.unshift({
      id: taskId,
      name: `在线源下载: ${hit?.title || body.remote_id}`,
      task_type: 'download_url',
      status: 'completed',
      progress: 100,
      priority: 15,
      group_id: `src-dl-${taskId}`,
      plugin_namespace: ns,
      trigger_source: 'manual',
      message: '已成功模拟下载并入库',
      result: 'ok',
      log: `[mock-source] downloaded ${hit?.remote_id || body.remote_id} into category #${targetCatId}`,
      created_at: new Date().toISOString(),
      started_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
    });

    return sendJson(res, 200, { success: true, task_id: taskId });
  }

  // ---- Plugins Admin (Raw Array + Toggle/Config/Catalog/Install/Delete) ----
  if (pathname === '/api/admin/plugins') {
    return sendJson(res, 200, plugins);
  }

  if (pathname === '/api/admin/plugins/catalog') {
    return sendJson(res, 200, {
      sources: [
        {
          url: 'https://github.com/copurxia/lanlup/releases/download/nightly/plugins.json',
          ok: true,
          catalog: {
            plugins: [
              {
                namespace: 'mock_nh_source',
                name: 'Mock Gallery Source',
                author: 'Rhine OS',
                plugin_type: 'Source',
                version: '1.0.0',
                description: '离线商店示例插件（点击安装会立即加入已安装列表）',
                url: 'https://example.com/mock_nh_source.wasm',
              },
            ],
          },
        },
      ],
    });
  }

  if (pathname === '/api/admin/plugins/install' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const ns = `custom_${Date.now().toString(36)}`;
    plugins.push({
      id: plugins.length + 1,
      namespace: ns,
      name: String(body.url || '').split('/').pop()?.replace(/\.\w+$/, '') || 'Offline Installed Plugin',
      author: 'Offline Demo',
      plugin_type: 'Metadata',
      type: 'Metadata',
      version: '1.0.0',
      description: `从 ${body.url || 'mock'} 模拟安装的插件`,
      enabled: true,
      has_schema: false,
      icon: '',
      tags: 'installed',
      parameters: '[]',
    });
    return sendJson(res, 200, { success: true, message: '模拟安装成功', filename: `${ns}.wasm`, plugin_type: 'Metadata' });
  }

  const pluginMatch = pathname.match(/^\/api\/admin\/plugins\/([^/]+)(?:\/(enabled|config|check_update|update))?$/);
  if (pluginMatch) {
    const ns = decodeURIComponent(pluginMatch[1]);
    const sub = pluginMatch[2];
    const idx = plugins.findIndex((p) => p.namespace === ns);
    if (idx < 0) return sendJson(res, 404, { success: false, error: 'Plugin not found' });

    if (sub === 'enabled' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      plugins[idx].enabled = Boolean(body.enabled);
      return sendJson(res, 200, { success: true, enabled: plugins[idx].enabled });
    }
    if (sub === 'config') {
      if (req.method === 'GET') {
        return sendJson(res, 200, {
          has_schema: Boolean(plugins[idx].has_schema),
          parameters: plugins[idx].parameters || '[]',
        });
      }
      if (req.method === 'PUT') {
        const body = await readJsonBody(req);
        if (body.parameters !== undefined) {
          plugins[idx].parameters = typeof body.parameters === 'string' ? body.parameters : JSON.stringify(body.parameters);
        } else if (Array.isArray(body)) {
          plugins[idx].parameters = JSON.stringify(body);
        }
        return sendJson(res, 200, { success: true });
      }
    }
    if (sub === 'check_update' && req.method === 'POST') {
      return sendJson(res, 200, { success: true, has_update: false, current_version: plugins[idx].version, latest_version: plugins[idx].version });
    }
    if (sub === 'update' && req.method === 'POST') {
      return sendJson(res, 200, { success: true, message: '已是最新版本' });
    }
    if (!sub && req.method === 'DELETE') {
      plugins.splice(idx, 1);
      return sendJson(res, 200, { success: true });
    }
  }

  // ---- System Settings ----
  if (pathname === '/api/admin/system/settings') {
    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      const found = systemSettings.find((s) => s.key === body.key);
      if (found) found.value = String(body.value ?? '');
      return sendJson(res, 200, { success: true });
    }
    return sendJson(res, 200, { success: true, data: systemSettings });
  }
  if (pathname === '/api/admin/system/settings/batch' && req.method === 'PUT') {
    const body = await readJsonBody(req);
    const map = body.settings && typeof body.settings === 'object' ? body.settings : {};
    for (const [k, v] of Object.entries(map)) {
      const found = systemSettings.find((s) => s.key === k);
      if (found) found.value = String(v ?? '');
    }
    return sendJson(res, 200, { success: true });
  }
  if (pathname === '/api/admin/system/settings/reload' && req.method === 'POST') {
    return sendJson(res, 200, { success: true });
  }
  if (pathname === '/api/admin/system/settings/categories') {
    return sendJson(res, 200, { success: true, data: ['webui', 'plugins', 'performance'] });
  }

  // ---- TaskPool SSE & REST ----
  if (pathname === '/api/admin/taskpool/tasks') {
    const statusFilter = urlObj.searchParams.get('status') || '';
    const page = Math.max(1, Number(urlObj.searchParams.get('page') || 1));
    const pageSize = Math.max(1, Number(urlObj.searchParams.get('pageSize') || 10));
    const filtered = statusFilter && statusFilter !== 'all' ? tasks.filter((t) => t.status === statusFilter) : tasks;
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize);

    if (req.method === 'DELETE') {
      tasks.length = 0;
      return sendJson(res, 200, { success: true, data: { deleted: total } });
    }

    if ((req.headers.accept || '').includes('text/event-stream')) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });
      const payload = JSON.stringify({
        event_type: 'snapshot',
        v: 1,
        data: { tasks: slice, total, totalAll: tasks.length, page, pageSize, totalPages },
      });
      res.write(`event: snapshot\ndata: ${payload}\n\n`);
      const keepAlive = setInterval(() => {
        if (!res.writableEnded) res.write(`event: ping\ndata: {}\n\n`);
      }, 15_000);
      req.on('close', () => clearInterval(keepAlive));
      return;
    }

    return sendJson(res, 200, {
      success: true,
      data: { tasks: slice, total, totalAll: tasks.length, page, pageSize, totalPages },
    });
  }

  if (pathname === '/api/admin/taskpool/metrics') {
    return sendJson(res, 200, {
      success: true,
      data: {
        pending: tasks.filter((t) => t.status === 'pending').length,
        running: tasks.filter((t) => t.status === 'running').length,
        completed: tasks.filter((t) => t.status === 'completed').length,
        failed: tasks.filter((t) => t.status === 'failed').length,
        total: tasks.length,
      },
    });
  }

  const taskStreamMatch = pathname.match(/^\/api\/admin\/taskpool\/(\d+)\/stream$/);
  if (taskStreamMatch) {
    const tid = Number(taskStreamMatch[1]);
    const task = tasks.find((t) => t.id === tid) || tasks[0];
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    const payload = JSON.stringify({
      event_type: 'done',
      v: 1,
      task,
      log: task?.log || '',
      stream: { log_tail: task?.log || '', mode: 'snapshot' },
    });
    res.write(`event: snapshot\ndata: ${payload}\n\n`);
    res.write(`event: done\ndata: ${payload}\n\n`);
    res.end();
    return;
  }

  const taskItemMatch = pathname.match(/^\/api\/admin\/taskpool\/(\d+)(?:\/(cancel|retry))?$/);
  if (taskItemMatch) {
    const tid = Number(taskItemMatch[1]);
    const action = taskItemMatch[2];
    const task = tasks.find((t) => t.id === tid);
    if (!task) return sendJson(res, 404, { success: false, error: 'Task not found' });
    if (action === 'cancel' && req.method === 'POST') {
      task.status = 'stopped';
      return sendJson(res, 200, { success: true, data: task });
    }
    if (action === 'retry' && req.method === 'POST') {
      const newId = nextTaskId++;
      const clone = { ...task, id: newId, status: 'completed', created_at: new Date().toISOString() };
      tasks.unshift(clone);
      return sendJson(res, 200, { success: true, data: { new_task_id: newId } });
    }
    return sendJson(res, 200, { success: true, data: task });
  }

  if (pathname.startsWith('/api/admin/tasks') || pathname.startsWith('/api/tasks')) {
    return sendJson(res, 200, { success: true, tasks, total: tasks.length, data: tasks });
  }

  // ---- Cron Admin ----
  if (pathname === '/api/admin/cron/status') {
    return sendJson(res, 200, {
      success: true,
      data: {
        running: cronRunning,
        totalTasks: cronTasks.length,
        enabledTasks: cronTasks.filter((t) => t.enabled).length,
      },
    });
  }
  if (pathname === '/api/admin/cron/start' && req.method === 'POST') {
    cronRunning = true;
    return sendJson(res, 200, { success: true });
  }
  if (pathname === '/api/admin/cron/stop' && req.method === 'POST') {
    cronRunning = false;
    return sendJson(res, 200, { success: true });
  }
  if (pathname === '/api/admin/cron/task-types') {
    return sendJson(res, 200, {
      success: true,
      data: { types: ['scan_all_categories', 'generate_thumbnail', 'check_database', 'scan_plugins'] },
    });
  }
  if (pathname === '/api/admin/cron/validate' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const expr = String(body.expression || '').trim();
    const valid = expr.split(/\s+/).length === 5;
    return sendJson(res, 200, {
      success: true,
      data: {
        valid,
        error: valid ? '' : '需要标准的 5 段 Cron 表达式',
        nextRuns: valid ? [new Date(Date.now() + 3600_000).toISOString()] : [],
      },
    });
  }
  if (pathname === '/api/admin/cron/tasks') {
    if (req.method === 'GET') {
      return sendJson(res, 200, {
        success: true,
        data: { tasks: cronTasks, total: cronTasks.length, page: 1, pageSize: 20, totalPages: 1 },
      });
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const created = {
        id: nextCronId++,
        name: body.name || `定时任务 #${nextCronId}`,
        cronExpression: body.cronExpression || '0 3 * * *',
        taskType: body.taskType || 'scan_all_categories',
        taskParameters: body.taskParameters || '{}',
        enabled: body.enabled !== false,
        priority: Number(body.priority || 30),
        timeoutSeconds: Number(body.timeoutSeconds || 3600),
        lastRunAt: '',
        lastRunStatus: '',
        nextRunAt: new Date(Date.now() + 86_400_000).toISOString(),
        runCount: 0,
        failureCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      cronTasks.push(created);
      return sendJson(res, 200, { success: true, data: { task: created } });
    }
  }
  const cronItemMatch = pathname.match(/^\/api\/admin\/cron\/tasks\/(\d+)(?:\/(trigger))?$/);
  if (cronItemMatch) {
    const cid = Number(cronItemMatch[1]);
    const sub = cronItemMatch[2];
    const idx = cronTasks.findIndex((t) => t.id === cid);
    if (idx < 0) return sendJson(res, 404, { success: false, error: 'Cron task not found' });
    if (sub === 'trigger' && req.method === 'POST') {
      cronTasks[idx].runCount += 1;
      cronTasks[idx].lastRunAt = new Date().toISOString();
      cronTasks[idx].lastRunStatus = 'completed';
      return sendJson(res, 200, { success: true });
    }
    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      cronTasks[idx] = { ...cronTasks[idx], ...body, id: cid, updatedAt: new Date().toISOString() };
      return sendJson(res, 200, { success: true, data: cronTasks[idx] });
    }
    if (req.method === 'DELETE') {
      cronTasks.splice(idx, 1);
      return sendJson(res, 200, { success: true });
    }
    return sendJson(res, 200, { success: true, data: cronTasks[idx] });
  }

  // ---- User Stats & Trend (Proper { code: 200, data } envelope) ----
  if (pathname === '/api/user/stats') {
    const favoriteCount = archives.filter((a) => a.isfavorite).length;
    const readCount = archives.filter((a) => (a.progress || 0) > 0 || !a.isnew).length;
    const totalPagesRead = archives.reduce((sum, a) => sum + (a.progress || 0), 0);
    return sendJson(res, 200, {
      code: 200,
      success: true,
      data: {
        totalArchives: archives.length,
        readCount,
        favoriteCount,
        totalPagesRead,
      },
    });
  }

  if (pathname === '/api/user/trend') {
    const days = Math.max(7, Math.min(30, Number(urlObj.searchParams.get('days') || 14)));
    const trend = Array.from({ length: days }, (_, i) => {
      const d = new Date(Date.now() - (days - 1 - i) * 86_400_000);
      return {
        date: d.toISOString().slice(0, 10),
        count: (i * 3 + 2) % 9,
      };
    });
    return sendJson(res, 200, { code: 200, success: true, data: trend });
  }

  // Catch-all safe JSON response so no settings sub-tab ever crashes offline
  return sendJson(res, 200, { code: 200, success: true, data: [] });
});

function openBrowserUrl(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // Ignore browser launch failures; URL is printed in console
  }
}

let activePort = PORT;
server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE' && activePort < PORT + 20) {
    activePort += 1;
    server.listen(activePort, '127.0.0.1');
    return;
  }
  console.error('[Rhine Mock Lanlu] Failed to start server:', err);
  process.exit(1);
});

server.listen(activePort, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${activePort}`;
  console.log(`\n==========================================================`);
  console.log(`  RHINE LAB // LANLU OFFLINE TERMINAL`);
  console.log(`  URL : ${url}`);
  if (serveStatic) {
    console.log(`  DIR : ${STATIC_OUT_DIR}`);
  } else {
    console.log(`  MODE: API Proxy for Next.js Dev Server`);
  }
  console.log(`  TIP : Any username/password logs in ("wrong" -> WARNING)`);
  console.log(`==========================================================\n`);
  if (shouldOpenBrowser) {
    openBrowserUrl(url);
  }
});
