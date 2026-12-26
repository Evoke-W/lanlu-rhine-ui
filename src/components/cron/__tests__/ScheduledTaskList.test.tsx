import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScheduledTaskList } from '../ScheduledTaskList';
import { CronService, type ScheduledTask } from '@/lib/services/cron-service';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
  }),
}));

const sampleTask: ScheduledTask = {
  id: 42,
  name: 'Daily Scan',
  cronExpression: '0 3 * * *',
  taskType: 'scan',
  taskParameters: '{}',
  enabled: false,
  priority: 50,
  timeoutSeconds: 3600,
  lastRunAt: '',
  lastRunSuccess: true,
  lastRunError: '',
  nextRunAt: '',
  runCount: 1,
  createdAt: '',
  updatedAt: '',
};

describe('ScheduledTaskList in-place toggle without remounting', () => {
  beforeAll(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('toggles a scheduled task in place without showing loading placeholder or unmounting cards', async () => {
    const getTasksSpy = vi
      .spyOn(CronService, 'getTasks')
      .mockResolvedValueOnce({ tasks: [sampleTask], total: 1, page: 1, pageSize: 100, totalPages: 1 })
      .mockResolvedValueOnce({
        tasks: [{ ...sampleTask, enabled: true }],
        total: 1,
        page: 1,
        pageSize: 100,
        totalPages: 1,
      });

    const deferred: { resolve?: (value: boolean) => void } = {};
    vi.spyOn(CronService, 'enableTask').mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          deferred.resolve = resolve;
        })
    );

    const onStatusChange = vi.fn();
    render(<ScheduledTaskList onEdit={vi.fn()} onStatusChange={onStatusChange} />);

    // Initial load finishes
    const heading = await screen.findByText('Daily Scan');
    const toggle = screen.getByRole('switch');
    expect(toggle).toHaveAttribute('data-state', 'unchecked');

    // Click toggle -> optimistically flips immediately and keeps DOM node mounted (no loading fallback)
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('data-state', 'checked');
    expect(screen.queryByText('common.loading')).toBeNull();
    expect(screen.getByText('Daily Scan')).toBe(heading);

    // Resolve API call -> silent refresh keeps DOM node intact & notifies status update
    deferred.resolve?.(true);
    await waitFor(() => {
      expect(onStatusChange).toHaveBeenCalledTimes(1);
    });
    expect(getTasksSpy).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('common.loading')).toBeNull();
    expect(screen.getByText('Daily Scan')).toBe(heading);
  });

  it('rolls back optimistic switch state when enableTask fails', async () => {
    vi.spyOn(CronService, 'getTasks').mockResolvedValueOnce({
      tasks: [sampleTask],
      total: 1,
      page: 1,
      pageSize: 100,
      totalPages: 1,
    });
    vi.spyOn(CronService, 'enableTask').mockResolvedValueOnce(false);

    render(<ScheduledTaskList onEdit={vi.fn()} onStatusChange={vi.fn()} />);
    await screen.findByText('Daily Scan');

    const toggle = screen.getByRole('switch');
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(toggle).toHaveAttribute('data-state', 'unchecked');
    });
    expect(screen.queryByText('common.loading')).toBeNull();
  });
});
