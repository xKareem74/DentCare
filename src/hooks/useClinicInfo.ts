import { useState, useEffect, useCallback } from 'react';
import { getClinicInfoAsync, setClinicInfoAsync } from '../services/database';
import type { ClinicInfo } from '../types';

interface UseClinicInfoReturn {
  clinicInfo: ClinicInfo;
  setClinicInfo: React.Dispatch<React.SetStateAction<ClinicInfo>>;
  saveClinicInfo: () => Promise<{ success: boolean; message: string }>;
  loading: boolean;
}

const defaultClinicInfo: ClinicInfo = {
  name: 'DentCare Clinic',
  doctorName: 'Dr. ',
  address: '123 Main Street',
  phone: '555-0100',
  email: 'info@dentcare.com'
};

export function useClinicInfo(): UseClinicInfoReturn {
  const [clinicInfo, setClinicInfo] = useState<ClinicInfo>(defaultClinicInfo);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadClinicInfo = async () => {
      try {
        const info = await getClinicInfoAsync();
        if (info) {
          setClinicInfo({ ...defaultClinicInfo, ...info });
        }
      } catch (e) {
        console.warn('Failed to load clinic info:', e);
      } finally {
        setLoading(false);
      }
    };
    loadClinicInfo();
  }, []);

  const saveClinicInfo = useCallback(async (): Promise<{ success: boolean; message: string }> => {
    if (loading) {
      return { success: false, message: 'Still loading, please wait...' };
    }
    try {
      await setClinicInfoAsync(clinicInfo);
      return { success: true, message: 'Clinic information saved!' };
    } catch {
      return { success: false, message: 'Failed to save clinic information' };
    }
  }, [clinicInfo, loading]);

  return {
    clinicInfo,
    setClinicInfo,
    saveClinicInfo,
    loading
  };
}

export default useClinicInfo;
