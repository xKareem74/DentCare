import { useState, useEffect, useCallback } from 'react';
import type { ReminderSettings } from '../types';

interface Message {
  text: string;
  severity: 'success' | 'error' | 'warning' | 'info';
}

interface UseReminderSettingsReturn {
  reminderSettings: ReminderSettings;
  loading: boolean;
  updateReminderSetting: (key: keyof ReminderSettings, value: boolean | number) => Promise<Message>;
  testNotification: () => Promise<Message>;
}

const defaultSettings: ReminderSettings = {
  enabled: true,
  reminderMinutes: 15,
};

export function useReminderSettings(): UseReminderSettingsReturn {
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>(defaultSettings);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadSettings = async () => {
      try {
        if (window.electronAPI?.reminders?.getSettings) {
          const settings = await window.electronAPI.reminders.getSettings();
          setReminderSettings(settings);
        }
      } catch (error) {
        console.error('Failed to load reminder settings:', error);
      } finally {
        setLoading(false);
      }
    };
    loadSettings();
  }, []);

  const updateReminderSetting = useCallback(
    async (key: keyof ReminderSettings, value: boolean | number): Promise<Message> => {
      const newSettings = { ...reminderSettings, [key]: value };
      setReminderSettings(newSettings);

      try {
        if (window.electronAPI?.reminders?.setSettings) {
          await window.electronAPI.reminders.setSettings(newSettings);
          return { text: 'Reminder settings saved', severity: 'success' };
        }
        return { text: 'Settings saved locally', severity: 'info' };
      } catch (error) {
        console.error('Failed to save reminder settings:', error);
        return { text: 'Failed to save reminder settings', severity: 'error' };
      }
    },
    [reminderSettings]
  );

  const testNotification = useCallback(async (): Promise<Message> => {
    try {
      if (window.electronAPI?.reminders?.testNotification) {
        const result = await window.electronAPI.reminders.testNotification();
        if (result.success) {
          return { text: 'Test notification sent!', severity: 'success' };
        } else {
          return { text: result.message, severity: 'warning' };
        }
      }
      return { text: 'Notifications not available', severity: 'warning' };
    } catch {
      return { text: 'Failed to send test notification', severity: 'error' };
    }
  }, []);

  return {
    reminderSettings,
    loading,
    updateReminderSetting,
    testNotification,
  };
}

export default useReminderSettings;
