export interface VaultSubTabMeta {
  id: string;
  code: string;
  zhLabel: string;
  enLabel: string;
}

export interface VaultSectionMeta {
  id: string;
  code: string;
  enLabel: string;
  zhFallback: string;
  href: string;
  titleKey: string;
  requiresAdmin?: boolean;
  tone?: 'primary' | 'amber';
  subTabs: VaultSubTabMeta[];
}

export const VAULT_SECTIONS: VaultSectionMeta[] = [
  {
    id: 'overview',
    code: 'RL-01',
    enLabel: 'OVERVIEW',
    zhFallback: '概览',
    href: '/settings',
    titleKey: 'settings.overview',
    tone: 'primary',
    subTabs: [
      { id: 'summary', code: '01', zhLabel: '系统概览', enLabel: 'SUMMARY' },
      { id: 'trend', code: '02', zhLabel: '阅读趋势', enLabel: 'TREND' },
    ],
  },
  {
    id: 'auth',
    code: 'RL-02',
    enLabel: 'SECURITY',
    zhFallback: '账户安全',
    href: '/settings/auth',
    titleKey: 'settings.auth',
    tone: 'amber',
    subTabs: [
      { id: 'profile', code: '01', zhLabel: '账号与头像', enLabel: 'PROFILE' },
      { id: 'totp', code: '02', zhLabel: '两步验证', enLabel: 'TOTP 2FA' },
      { id: 'passkey', code: '03', zhLabel: '通行密钥', enLabel: 'PASSKEY' },
      { id: 'sessions', code: '04', zhLabel: '登录设备', enLabel: 'SESSIONS' },
      { id: 'tokens', code: '05', zhLabel: 'API 令牌', enLabel: 'API TOKENS' },
    ],
  },
  {
    id: 'categories',
    code: 'RL-03',
    enLabel: 'CATEGORIES',
    zhFallback: '分类管理',
    href: '/settings/categories',
    titleKey: 'settings.categories',
    requiresAdmin: true,
    tone: 'primary',
    subTabs: [
      { id: 'list', code: '01', zhLabel: '分类目录', enLabel: 'DIRECTORIES' },
      { id: 'scan', code: '02', zhLabel: '扫描配置', enLabel: 'SCAN RULES' },
    ],
  },
  {
    id: 'tags',
    code: 'RL-04',
    enLabel: 'TAXONOMY',
    zhFallback: '标签管理',
    href: '/settings/tags',
    titleKey: 'settings.tags',
    requiresAdmin: true,
    tone: 'primary',
    subTabs: [
      { id: 'list', code: '01', zhLabel: '标签词库', enLabel: 'TAG INDEX' },
      { id: 'i18n', code: '02', zhLabel: '多语言翻译', enLabel: 'TRANSLATIONS' },
    ],
  },
  {
    id: 'smart-filters',
    code: 'RL-05',
    enLabel: 'SMART FILTERS',
    zhFallback: '智能分类',
    href: '/settings/smart-filters',
    titleKey: 'settings.smartFilters',
    requiresAdmin: true,
    tone: 'amber',
    subTabs: [
      { id: 'filters', code: '01', zhLabel: '智能规则', enLabel: 'FILTER RULES' },
    ],
  },
  {
    id: 'users',
    code: 'RL-06',
    enLabel: 'PERSONNEL',
    zhFallback: '用户管理',
    href: '/settings/users',
    titleKey: 'settings.users',
    requiresAdmin: true,
    tone: 'amber',
    subTabs: [
      { id: 'accounts', code: '01', zhLabel: '账号列表', enLabel: 'ACCOUNTS' },
    ],
  },
  {
    id: 'system',
    code: 'RL-07',
    enLabel: 'SYSTEM CORE',
    zhFallback: '系统设置',
    href: '/settings/system',
    titleKey: 'settings.system.title',
    requiresAdmin: true,
    tone: 'primary',
    subTabs: [
      { id: 'storage', code: '01', zhLabel: '存储设置', enLabel: 'STORAGE' },
      { id: 'webui', code: '02', zhLabel: 'WebUI 设置', enLabel: 'WEBUI' },
      { id: 'plugins', code: '03', zhLabel: '插件设置', enLabel: 'PLUGINS' },
      { id: 'performance', code: '04', zhLabel: '性能设置', enLabel: 'PERFORMANCE' },
      { id: 'server', code: '05', zhLabel: '服务器设置', enLabel: 'SERVER' },
      { id: 'ssl', code: '06', zhLabel: 'SSL 设置', enLabel: 'SSL' },
    ],
  },
  {
    id: 'tasks',
    code: 'RL-08',
    enLabel: 'TASK LOGS',
    zhFallback: '任务记录',
    href: '/settings/tasks',
    titleKey: 'settings.tasks',
    requiresAdmin: true,
    tone: 'primary',
    subTabs: [
      { id: 'all', code: '01', zhLabel: '全部', enLabel: 'ALL' },
      { id: 'pending', code: '02', zhLabel: '待执行', enLabel: 'PENDING' },
      { id: 'running', code: '03', zhLabel: '执行中', enLabel: 'RUNNING' },
      { id: 'waiting', code: '04', zhLabel: '等待中', enLabel: 'WAITING' },
      { id: 'completed', code: '05', zhLabel: '已完成', enLabel: 'COMPLETED' },
      { id: 'failed', code: '06', zhLabel: '失败', enLabel: 'FAILED' },
    ],
  },
  {
    id: 'cron',
    code: 'RL-09',
    enLabel: 'SCHEDULER',
    zhFallback: '定时任务',
    href: '/settings/cron',
    titleKey: 'settings.cron',
    requiresAdmin: true,
    tone: 'amber',
    subTabs: [
      { id: 'scheduled', code: '01', zhLabel: '定时任务', enLabel: 'SCHEDULED' },
      { id: 'startup', code: '02', zhLabel: '启动项', enLabel: 'STARTUP' },
    ],
  },
  {
    id: 'plugins',
    code: 'RL-10',
    enLabel: 'PLUGINS',
    zhFallback: '插件管理',
    href: '/settings/plugins',
    titleKey: 'settings.plugins',
    requiresAdmin: true,
    tone: 'primary',
    subTabs: [
      { id: 'all', code: '01', zhLabel: '全部', enLabel: 'ALL' },
      { id: 'metadata', code: '02', zhLabel: '元数据', enLabel: 'METADATA' },
      { id: 'download', code: '03', zhLabel: '下载', enLabel: 'DOWNLOAD' },
      { id: 'login', code: '04', zhLabel: '登录', enLabel: 'LOGIN' },
      { id: 'script', code: '05', zhLabel: '脚本', enLabel: 'SCRIPT' },
      { id: 'source', code: '06', zhLabel: '在线源', enLabel: 'SOURCE' },
    ],
  },
  {
    id: 'stats',
    code: 'RL-11',
    enLabel: 'TELEMETRY',
    zhFallback: '统计信息',
    href: '/settings/stats',
    titleKey: 'settings.stats',
    requiresAdmin: true,
    tone: 'amber',
    subTabs: [
      { id: 'metrics', code: '01', zhLabel: '服务指标', enLabel: 'METRICS' },
      { id: 'tags', code: '02', zhLabel: '标签矩阵', enLabel: 'TAG MATRIX' },
    ],
  },
];

export function matchVaultSectionIndex(pathname: string, sections: VaultSectionMeta[]): number {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const idx = sections.findIndex((item) =>
    item.href === '/settings'
      ? normalized === '/settings'
      : normalized === item.href || normalized.startsWith(`${item.href}/`)
  );
  return idx >= 0 ? idx : 0;
}
