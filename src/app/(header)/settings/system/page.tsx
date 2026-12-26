'use client';

import { useState, useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { logger } from '@/lib/utils/logger';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { RhineSubTabBar } from '@/components/rhine-vault/RhineSubTabBar';
import { RhineWebUiAppearancePanel } from '@/components/settings/RhineWebUiAppearancePanel';
import { useVaultSubTab } from '@/components/rhine-vault/VaultSubTabContext';
import { cn } from '@/lib/utils/utils';
import { Settings, Save } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useDebounceCallback } from '@/hooks/common-hooks';
import { SystemSettingsApi, SystemSetting } from '@/lib/services/system-settings-api';

interface SettingsByCategory {
  [category: string]: SystemSetting[];
}

// 提取通用本地化函数到独立文件
const getLocalizedDescription = (description: Record<string, string> | string, currentLang: string): string => {
  // 如果已经是对象，直接查找
  if (typeof description === 'object' && description !== null) {
    return description[currentLang] || description['zh'] || description['en'] || '';
  }

  // 如果是字符串，尝试解析
  if (typeof description === 'string') {
    try {
      const descObj = JSON.parse(description);
      return descObj[currentLang] || descObj['zh'] || descObj['en'] || description;
    } catch {
      return description;
    }
  }

  return '';
};

export default function SystemSettingsPage() {
  const { t, language } = useLanguage();
  const { isAuthenticated } = useAuth();
  const { error: showError, success: showSuccess } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<SettingsByCategory>({} as SettingsByCategory);
  const { getSubTab, getDirection, setSubTab } = useVaultSubTab();
  const activeTab = getSubTab('system') || 'storage';
  const slideDir = getDirection('system');

  const baseCategories = [
    { id: 'storage', name: t('settings.system.storage'), icon: '📁' },
    { id: 'webui', name: t('settings.system.webui'), icon: '🌐' },
    { id: 'plugins', name: t('settings.system.plugins'), icon: '🧩' },
    { id: 'performance', name: t('settings.system.performance'), icon: '⚡' },
    { id: 'server', name: t('settings.system.server'), icon: '🖥️' },
    { id: 'ssl', name: t('settings.system.ssl'), icon: '🔒' },
  ];
  const knownCategoryIds = new Set([...baseCategories.map((c) => c.id), 'cron']);
  const extraCategories = Object.keys(settings)
    .filter((cat) => !knownCategoryIds.has(cat))
    .map((cat) => ({ id: cat, name: cat.toUpperCase(), icon: '⚙️' }));
  const categories = [...baseCategories, ...extraCategories];

  // 使用 useRef 稳定函数引用，避免 useEffect 无限循环
  const tRef = useRef(t);
  const showErrorRef = useRef(showError);

  useEffect(() => {
    tRef.current = t;
    showErrorRef.current = showError;
  }, [t, showError]);

  function groupSettingsByCategory(settings: SystemSetting[]): SettingsByCategory {
    const grouped: SettingsByCategory = {};
    settings.forEach(setting => {
      if (!grouped[setting.category]) {
        grouped[setting.category] = [];
      }
      grouped[setting.category].push(setting);
    });
    return grouped;
  }

  const loadSettings = useCallback(async () => {
    try {
      setLoading(true);
      const list = await SystemSettingsApi.getAllSettings();
      const grouped = groupSettingsByCategory(list);
      setSettings(grouped);
    } catch (error) {
      logger.apiError('load system settings', error as Error);
      showErrorRef.current?.(tRef.current('settings.system.loadError'));
    } finally {
      setLoading(false);
    }
  }, []);

  // 使用防抖避免频繁调用
  const debouncedLoadSettings = useDebounceCallback(loadSettings, 300);

  const scheduleSettingsLoad = useEffectEvent(() => {
    if (typeof window !== 'undefined' && isAuthenticated) {
      debouncedLoadSettings();
    }
  });

  // 初始加载 - 只在 isAuthenticated 变化时执行一次
  useEffect(() => {
    scheduleSettingsLoad();
  }, [isAuthenticated]);

  const handleValueChange = (category: string, key: string, value: string) => {
    setSettings(prev => ({
      ...prev,
      [category]: (prev[category] || []).map(setting =>
        setting.key === key ? { ...setting, value } : setting
      ),
    }));
  };

  const handleSave = async (category: string) => {
    try {
      setSaving(true);
      const categorySettings = settings[category] || [];

      const payload = categorySettings.reduce((acc, item) => {
        acc[item.key] = item.value;
        return acc;
      }, {} as Record<string, string>);

      const ok = await SystemSettingsApi.updateSettings(payload);

      if (ok) {
        showSuccess(t('settings.system.saveSuccess'));
      } else {
        showError(t('settings.system.saveError'));
      }
    } catch (error) {
      logger.apiError('save system settings', error);
      showError(t('settings.system.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const renderSettingInput = (setting: SystemSetting) => {
    const { key, value, valueType, description } = setting;
    // 使用LanguageContext中的language
    const currentLang = language;
    // 解析本地化描述
    const localizedDesc = getLocalizedDescription(description, currentLang);

    switch (valueType) {
      case 'boolean':
        return (
          <div className="flex items-center space-x-2">
            <Switch
              checked={value === 'true'}
              onCheckedChange={(checked) =>
                handleValueChange(setting.category, key, checked.toString())
              }
            />
            <span className="text-sm text-muted-foreground">{localizedDesc}</span>
          </div>
        );

      case 'integer':
        return (
          <div className="space-y-2">
            <Label htmlFor={key}>{localizedDesc}</Label>
            <Input
              id={key}
              type="number"
              value={value}
              onChange={(e) =>
                handleValueChange(setting.category, key, e.target.value)
              }
            />
          </div>
        );

      case 'long':
        return (
          <div className="space-y-2">
            <Label htmlFor={key}>{localizedDesc}</Label>
            <Input
              id={key}
              type="number"
              value={value}
              onChange={(e) =>
                handleValueChange(setting.category, key, e.target.value)
              }
            />
            <p className="text-xs text-muted-foreground">
              {t('settings.system.longHint')}
            </p>
          </div>
        );

      case 'text':
        return (
          <div className="space-y-2">
            <Label htmlFor={key}>{localizedDesc}</Label>
            <Textarea
              id={key}
              rows={4}
              value={value}
              onChange={(e) =>
                handleValueChange(setting.category, key, e.target.value)
              }
              placeholder={t('settings.system.sourceListPlaceholder')}
            />
          </div>
        );

      case 'path':
        return (
          <div className="space-y-2">
            <Label htmlFor={key}>{localizedDesc}</Label>
            <Input
              id={key}
              type="text"
              value={value}
              onChange={(e) =>
                handleValueChange(setting.category, key, e.target.value)
              }
              placeholder={t('settings.system.pathPlaceholder')}
            />
          </div>
        );

      default:
        return (
          <div className="space-y-2">
            <Label htmlFor={key}>{localizedDesc}</Label>
            <Input
              id={key}
              type="text"
              value={value}
              onChange={(e) =>
                handleValueChange(setting.category, key, e.target.value)
              }
            />
          </div>
        );
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted-foreground">{t('common.unauthorized')}</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold flex items-center gap-2">
              <Settings className="w-5 h-5" />
              {t('settings.system.title')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('settings.system.description')}</p>
          </div>
        </div>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-center h-64">
              <Spinner size="lg" />
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div
      data-rhine-split-scroll="true"
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
    >
      {/* 顶部固定标题与子菜单栏：下方配置面板独立滚动，互不穿透 */}
      <div className="shrink-0 border-b border-foreground/18 px-5 pb-3 pt-5 sm:px-7">
        <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-border/75 pb-3">
          <span aria-hidden="true" className="rhine-rule-draw pointer-events-none absolute inset-x-0 bottom-[-1px] h-[1px] bg-rhine-accent/55" />
          <div className="flex items-start gap-2.5 min-w-0">
            <span aria-hidden="true" className="mt-1 h-5 w-1 shrink-0 bg-rhine-accent" />
            <div className="space-y-0.5 min-w-0">
              <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
                <Settings className="w-5 h-5" />
                <span className="truncate">{t('settings.system.title')}</span>
              </h2>
              <p className="text-xs font-mono tracking-wide text-muted-foreground">{t('settings.system.description')}</p>
            </div>
          </div>
        </div>

        {/* 横向可滑动 Rhines 子菜单卡（移动端零压缩零溢出） */}
        <div className="mt-3">
          <RhineSubTabBar
            value={activeTab}
            onChange={(nextId) => setSubTab('system', nextId)}
            items={categories.map((category) => ({
              id: category.id,
              label: category.name,
              icon: <span className="text-xs">{category.icon}</span>,
            }))}
          />
        </div>
      </div>

      {/* 下方配置内容区独立滚动（保持 overflow-visible 支持内部 sticky 玻璃预览卡） */}
      <div
        data-testid="settings-system-split-scroll-body"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-7"
      >
        {(() => {
          const category = categories.find((c) => c.id === activeTab) ?? categories[0];
          if (!category) return null;
          return (
            <div
              key={`system-tab-${category.id}`}
              className={cn(
                slideDir >= 0 ? 'rhine-tab-slide-right' : 'rhine-tab-slide-left'
              )}
            >
              <Card className="rounded-none border-border/85 bg-card/90 overflow-visible">
                <CardContent className="min-w-0 p-4 sm:p-6 space-y-5">
                  {category.id === 'webui' && (
                    <>
                      <RhineWebUiAppearancePanel />
                      <div className="min-w-0 rhine-radius-card border border-border/70 bg-muted/35 p-3.5 text-sm text-muted-foreground break-words [overflow-wrap:anywhere]">
                        <p className="break-words [overflow-wrap:anywhere]">{t('settings.system.webuiNotice')}</p>
                      </div>
                    </>
                  )}

                  {category.id === 'ssl' && (
                    <div className="min-w-0 border border-border/70 bg-muted/35 p-3.5 text-sm text-muted-foreground break-words [overflow-wrap:anywhere]">
                      <p className="break-words [overflow-wrap:anywhere]">{t('settings.system.sslNotice')}</p>
                      <p className="mt-2 break-words [overflow-wrap:anywhere]">{t('settings.system.sslRestartHint')}</p>
                    </div>
                  )}

                  {category.id === 'performance' && (
                    <div className="min-w-0 border border-border/70 bg-muted/35 p-3.5 text-sm text-muted-foreground break-words [overflow-wrap:anywhere]">
                      <p className="break-words [overflow-wrap:anywhere]">{t('settings.system.performanceNotice')}</p>
                      <p className="mt-2 break-words [overflow-wrap:anywhere]">{t('settings.system.performanceRestartHint')}</p>
                    </div>
                  )}

                  {category.id === 'plugins' && (
                    <div className="min-w-0 border border-border/70 bg-muted/35 p-3.5 text-sm text-muted-foreground break-words [overflow-wrap:anywhere]">
                      <p className="break-words [overflow-wrap:anywhere]">{t('settings.system.pluginsNotice')}</p>
                    </div>
                  )}

                  {settings[category.id]?.map((setting) => (
                    <div key={setting.key} className="min-w-0">
                      {renderSettingInput(setting)}
                    </div>
                  ))}

                  {settings[category.id] && settings[category.id].length > 0 && (
                    <div className="flex justify-end">
                      <Button
                        onClick={() => handleSave(category.id)}
                        disabled={saving}
                        className="rhine-chamfer-sm flex items-center gap-2"
                      >
                        <Save className="w-4 h-4" />
                        {saving ? t('common.saving') : t('common.save')}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
