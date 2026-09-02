import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getClinicInfoAsync, setClinicInfoAsync } from '../services/database';

const defaultClinicInfo = {
  name: 'DentCare Clinic',
  doctorName: '',
  address: '123 Main Street',
  phone: '555-0100',
  email: 'info@dentcare.com',
};

const ClinicInfoContext = createContext({
  clinicInfo: defaultClinicInfo,
  setClinicInfo: () => {},
  saveClinicInfo: async () => {},
  refreshClinicInfo: async () => {},
});

export const useClinicInfoContext = () => useContext(ClinicInfoContext);

export function ClinicInfoProvider({ children }) {
  const [clinicInfo, setClinicInfo] = useState(defaultClinicInfo);
  const [loaded, setLoaded] = useState(false);

  const loadClinicInfo = useCallback(async () => {
    try {
      const info = await getClinicInfoAsync();
      if (info) {
        setClinicInfo({ ...defaultClinicInfo, ...info });
      }
    } catch (e) {
      console.warn('Failed to load clinic info:', e);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadClinicInfo();
  }, [loadClinicInfo]);

  const saveClinicInfo = useCallback(
    async (info) => {
      if (!loaded) return;
      const merged = { ...defaultClinicInfo, ...info };
      setClinicInfo(merged);
      await setClinicInfoAsync(merged);
    },
    [loaded]
  );

  return (
    <ClinicInfoContext.Provider
      value={{ clinicInfo, setClinicInfo, saveClinicInfo, refreshClinicInfo: loadClinicInfo }}
    >
      {children}
    </ClinicInfoContext.Provider>
  );
}
