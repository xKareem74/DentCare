import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getClinicInfoAsync, setClinicInfoAsync } from '../services/database';
import { setCurrencySymbol, DEFAULT_CURRENCY_SYMBOL } from '../utils/currency';
import { DEFAULT_HOURS } from '../utils/clinicHours';
import { realClinicDetails } from '../utils/clinicDetails';

const defaultClinicInfo = {
  name: '',
  doctorName: '',
  address: '',
  phone: '',
  email: '',
  // Digits only, no plus. Turns a locally-stored patient number into the
  // international form a wa.me link needs.
  countryCode: '',
  currency: DEFAULT_CURRENCY_SYMBOL,
  hours: DEFAULT_HOURS,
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
      const merged = realClinicDetails({ ...defaultClinicInfo, ...(info || {}) });
      if (info) setClinicInfo(merged);
      // Push into the currency module, which print templates and plain
      // functions read without going through React.
      setCurrencySymbol(merged.currency);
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
      setCurrencySymbol(merged.currency);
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
