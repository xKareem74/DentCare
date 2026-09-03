import {
  getPatientsAsync,
  getAppointmentsAsync,
  getAllBillingItemsAsync,
  addPatientAsync,
  addAppointmentAsync,
  addBillingItemAsync,
  addTreatmentPlan,
  addPrescription,
  addPatientImage,
  getAllTreatmentPlansAsync,
  getAllPrescriptionsAsync,
  getAllPatientImagesAsync,
  getAllDentalChartsAsync,
  getDentalChartAsync,
  upsertDentalChart,
  getProcedureTemplatesAsync,
  addProcedureTemplate,
  getProcedureTemplateByCodeAsync,
} from './database';

// Export all data to a JSON object
// Uses batch queries to reduce N+1 query problem (4 queries instead of 4N)
export const exportBackup = async () => {
  // Fetch all data in parallel using batch queries
  const [
    patients,
    appointments,
    billing,
    treatmentPlans,
    prescriptions,
    patientImages,
    dentalCharts,
    allProcedures,
  ] = await Promise.all([
    getPatientsAsync(),
    getAppointmentsAsync(),
    getAllBillingItemsAsync(),
    getAllTreatmentPlansAsync(),
    getAllPrescriptionsAsync(),
    getAllPatientImagesAsync(),
    getAllDentalChartsAsync(),
    getProcedureTemplatesAsync(),
  ]);

  // Get custom procedure templates (only custom ones, not built-in)
  const procedureTemplates = allProcedures.filter((p) => p.is_custom);

  const backup = {
    version: 2,
    exportedAt: new Date().toISOString(),
    data: {
      patients,
      appointments,
      billing,
      treatmentPlans,
      prescriptions,
      patientImages,
      dentalCharts,
      procedureTemplates,
    },
  };

  return backup;
};

// Download backup as JSON file
export const downloadBackup = async () => {
  const backup = await exportBackup();
  const jsonStr = JSON.stringify(backup, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `dentcare_backup_${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  // Save last backup date
  localStorage.setItem('lastBackupDate', new Date().toISOString());

  return true;
};

// Validate backup file structure
export const validateBackup = (backup) => {
  if (!backup || typeof backup !== 'object') {
    return { valid: false, error: 'Invalid backup file format' };
  }

  if (!backup.version || !backup.data) {
    return { valid: false, error: 'Missing required backup fields' };
  }

  const requiredTables = ['patients'];
  for (const table of requiredTables) {
    if (!Array.isArray(backup.data[table])) {
      return { valid: false, error: `Missing or invalid ${table} data` };
    }
  }

  return {
    valid: true,
    stats: {
      patients: backup.data.patients?.length || 0,
      appointments: backup.data.appointments?.length || 0,
      billing: backup.data.billing?.length || 0,
      treatmentPlans: backup.data.treatmentPlans?.length || 0,
      prescriptions: backup.data.prescriptions?.length || 0,
      procedureTemplates: backup.data.procedureTemplates?.length || 0,
    },
  };
};

// Get last backup date from localStorage
export const getLastBackupDate = () => {
  return localStorage.getItem('lastBackupDate');
};

// Import backup from file - reads file and returns parsed data
export const readBackupFile = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const backup = JSON.parse(e.target.result);
        const validation = validateBackup(backup);
        if (!validation.valid) {
          reject(new Error(validation.error));
        } else {
          resolve({ backup, stats: validation.stats });
        }
      } catch (err) {
        reject(new Error('Failed to parse backup file: ' + err.message));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
};

// Restore backup data - imports all data from backup (async version)
// mode: 'merge' (add to existing) or 'replace' (clear and replace)
export const restoreBackup = async (backup, _mode = 'merge') => {
  const results = {
    patients: { added: 0, skipped: 0 },
    appointments: { added: 0, skipped: 0 },
    billing: { added: 0, skipped: 0 },
    treatmentPlans: { added: 0, skipped: 0 },
    prescriptions: { added: 0, skipped: 0 },
    dentalCharts: { added: 0, skipped: 0 },
    patientImages: { added: 0, skipped: 0 },
    procedureTemplates: { added: 0, skipped: 0 },
  };

  const { data } = backup;

  // Build ID mapping for patients (old ID -> new ID)
  const patientIdMap = new Map();
  const existingPatients = await getPatientsAsync();

  // Import patients
  if (data.patients && Array.isArray(data.patients)) {
    for (const patient of data.patients) {
      // Check if patient already exists (by name and DOB)
      const existing = existingPatients.find(
        (p) =>
          p.first_name === patient.first_name &&
          p.last_name === patient.last_name &&
          p.dob === patient.dob
      );

      if (existing) {
        patientIdMap.set(patient.id, existing.id);
        results.patients.skipped++;
      } else {
        const oldId = patient.id;
        // Remove id so it gets auto-generated
        const { id, ...patientData } = patient;
        try {
          // Use async version which returns the new ID directly
          const newId = await addPatientAsync(patientData);
          if (newId) {
            patientIdMap.set(oldId, newId);
            results.patients.added++;
          } else {
            // Silent - patient add failed
            results.patients.skipped++;
          }
        } catch (e) {
          // Silent - patient add error
          results.patients.skipped++;
        }
      }
    }
  }

  // Import appointments
  if (data.appointments && Array.isArray(data.appointments)) {
    const existingAppointments = await getAppointmentsAsync();
    for (const apt of data.appointments) {
      const newPatientId = patientIdMap.get(apt.patient_id);
      if (!newPatientId) {
        results.appointments.skipped++;
        continue;
      }

      // Check for duplicate
      const duplicate = existingAppointments.find(
        (a) =>
          a.patient_id === newPatientId &&
          a.appointment_date === apt.appointment_date &&
          a.appointment_time === apt.appointment_time
      );

      if (duplicate) {
        results.appointments.skipped++;
      } else {
        const { id, patient_id, ...aptData } = apt;
        try {
          await addAppointmentAsync({ ...aptData, patient_id: newPatientId });
          results.appointments.added++;
        } catch (e) {
          // Silent - appointment add error
          results.appointments.skipped++;
        }
      }
    }
  }

  // Import billing
  if (data.billing && Array.isArray(data.billing)) {
    for (const bill of data.billing) {
      const newPatientId = patientIdMap.get(bill.patient_id);
      if (!newPatientId) {
        results.billing.skipped++;
        continue;
      }
      const { id, patient_id, ...billData } = bill;
      try {
        await addBillingItemAsync(newPatientId, billData);
        results.billing.added++;
      } catch (e) {
        // Silent - billing add error
        results.billing.skipped++;
      }
    }
  }

  // Import treatment plans
  if (data.treatmentPlans && Array.isArray(data.treatmentPlans)) {
    for (const plan of data.treatmentPlans) {
      const newPatientId = patientIdMap.get(plan.patient_id);
      if (!newPatientId) {
        results.treatmentPlans.skipped++;
        continue;
      }
      const { id, patient_id, ...planData } = plan;
      try {
        addTreatmentPlan(newPatientId, planData);
        results.treatmentPlans.added++;
      } catch (e) {
        // Silent - treatment plan add error
        results.treatmentPlans.skipped++;
      }
    }
  }

  // Import prescriptions
  if (data.prescriptions && Array.isArray(data.prescriptions)) {
    for (const rx of data.prescriptions) {
      const newPatientId = patientIdMap.get(rx.patient_id);
      if (!newPatientId) {
        results.prescriptions.skipped++;
        continue;
      }
      const { id, patient_id, ...rxData } = rx;
      try {
        addPrescription(newPatientId, rxData);
        results.prescriptions.added++;
      } catch (e) {
        // Silent - prescription add error
        results.prescriptions.skipped++;
      }
    }
  }

  // Import dental charts
  if (data.dentalCharts && Array.isArray(data.dentalCharts)) {
    for (const chart of data.dentalCharts) {
      const newPatientId = patientIdMap.get(chart.patient_id);
      if (!newPatientId) {
        results.dentalCharts.skipped++;
        continue;
      }
      // Only import if no existing chart
      const existingChart = await getDentalChartAsync(newPatientId);
      if (!existingChart || Object.keys(existingChart).length === 0) {
        try {
          upsertDentalChart(newPatientId, chart.chart_data);
          results.dentalCharts.added++;
        } catch (e) {
          // Silent - dental chart add error
          results.dentalCharts.skipped++;
        }
      } else {
        results.dentalCharts.skipped++;
      }
    }
  }

  // Import patient images metadata (note: actual files may not exist)
  if (data.patientImages && Array.isArray(data.patientImages)) {
    for (const img of data.patientImages) {
      const newPatientId = patientIdMap.get(img.patient_id);
      if (!newPatientId) {
        results.patientImages.skipped++;
        continue;
      }
      const { id, patient_id, ...imgData } = img;
      try {
        addPatientImage(newPatientId, imgData);
        results.patientImages.added++;
      } catch (e) {
        // Silent - patient image add error
        results.patientImages.skipped++;
      }
    }
  }

  // Import custom procedure templates
  if (data.procedureTemplates && Array.isArray(data.procedureTemplates)) {
    for (const proc of data.procedureTemplates) {
      // Check if procedure with same code already exists
      const existing = await getProcedureTemplateByCodeAsync(proc.code);
      if (existing) {
        results.procedureTemplates.skipped++;
      } else {
        const { id, ...procData } = proc;
        try {
          addProcedureTemplate({ ...procData, is_custom: 1 });
          results.procedureTemplates.added++;
        } catch (e) {
          // Silent - procedure template add error
          results.procedureTemplates.skipped++;
        }
      }
    }
  }

  // Save restore date
  localStorage.setItem('lastRestoreDate', new Date().toISOString());

  return results;
};

// Get last restore date
export const getLastRestoreDate = () => {
  return localStorage.getItem('lastRestoreDate');
};
