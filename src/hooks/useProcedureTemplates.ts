import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  getProcedureTemplatesAsync,
  addProcedureTemplate,
  updateProcedureTemplate,
  deleteProcedureTemplate,
} from '../services/database';
import type { ProcedureTemplate } from '../types';

interface ProcedureForm {
  code: string;
  name: string;
  category: string;
  cost: string;
  chart_condition: string;
}

interface Message {
  type: 'success' | 'error';
  text: string;
}

interface UseProcedureTemplatesReturn {
  // State
  procedures: ProcedureTemplate[];
  filteredProcedures: ProcedureTemplate[];
  procedureSearch: string;
  procedureCategory: string;
  procedureDialogOpen: boolean;
  editingProcedure: ProcedureTemplate | null;
  procedureForm: ProcedureForm;
  loading: boolean;

  // Actions
  setProcedureSearch: (value: string) => void;
  setProcedureCategory: (value: string) => void;
  setProcedureForm: React.Dispatch<React.SetStateAction<ProcedureForm>>;
  openProcedureDialog: (procedure?: ProcedureTemplate | null) => void;
  closeProcedureDialog: () => void;
  saveProcedure: () => Promise<Message>;
  handleDeleteProcedure: (procedure: ProcedureTemplate) => Message | null;
  loadProcedures: () => Promise<void>;
}

export function useProcedureTemplates(): UseProcedureTemplatesReturn {
  const [procedures, setProcedures] = useState<ProcedureTemplate[]>([]);
  const [procedureSearch, setProcedureSearch] = useState('');
  const [procedureCategory, setProcedureCategory] = useState('all');
  const [procedureDialogOpen, setProcedureDialogOpen] = useState(false);
  const [editingProcedure, setEditingProcedure] = useState<ProcedureTemplate | null>(null);
  const [procedureForm, setProcedureForm] = useState<ProcedureForm>({
    code: '',
    name: '',
    category: '',
    cost: '',
    chart_condition: '',
  });
  const [loading, setLoading] = useState(true);

  const loadProcedures = useCallback(async () => {
    try {
      const procs = await getProcedureTemplatesAsync();
      setProcedures(procs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProcedures();
  }, [loadProcedures]);

  // Filter procedures
  const filteredProcedures = useMemo(() => {
    return procedures.filter((proc) => {
      const matchesSearch =
        procedureSearch === '' ||
        proc.code.toLowerCase().includes(procedureSearch.toLowerCase()) ||
        proc.name.toLowerCase().includes(procedureSearch.toLowerCase());
      const matchesCategory = procedureCategory === 'all' || proc.category === procedureCategory;
      return matchesSearch && matchesCategory;
    });
  }, [procedures, procedureSearch, procedureCategory]);

  // Generate a unique procedure code for custom procedures (D9XXX format)
  const generateProcedureCode = useCallback(() => {
    let maxNum = 900; // Start from D9901
    procedures.forEach((proc) => {
      if (proc.code) {
        const match = proc.code.match(/D9(\d{3})/);
        if (match) {
          const num = parseInt(match[1], 10);
          if (num > maxNum) maxNum = num;
        }
      }
    });
    return `D9${(maxNum + 1).toString().padStart(3, '0')}`;
  }, [procedures]);

  const openProcedureDialog = useCallback(
    (procedure: ProcedureTemplate | null = null) => {
      if (procedure) {
        setEditingProcedure(procedure);
        setProcedureForm({
          code: procedure.code,
          name: procedure.name,
          category: procedure.category || '',
          cost: procedure.cost?.toString() || '',
          chart_condition: procedure.chart_condition || '',
        });
      } else {
        setEditingProcedure(null);
        // Auto-generate code for new procedures
        const newCode = generateProcedureCode();
        setProcedureForm({ code: newCode, name: '', category: '', cost: '', chart_condition: '' });
      }
      setProcedureDialogOpen(true);
    },
    [generateProcedureCode]
  );

  const closeProcedureDialog = useCallback(() => {
    setProcedureDialogOpen(false);
    setEditingProcedure(null);
  }, []);

  const saveProcedure = useCallback(async (): Promise<Message> => {
    if (!procedureForm.code || !procedureForm.name) {
      return { type: 'error', text: 'Code and name are required' };
    }

    try {
      const procedureData = {
        code: procedureForm.code,
        name: procedureForm.name,
        category: procedureForm.category || undefined,
        cost: procedureForm.cost ? parseFloat(procedureForm.cost) : undefined,
        chart_condition: procedureForm.chart_condition || undefined,
      };

      if (editingProcedure) {
        updateProcedureTemplate(editingProcedure.id, procedureData);
        closeProcedureDialog();
        await loadProcedures();
        return { type: 'success', text: 'Procedure updated successfully' };
      } else {
        addProcedureTemplate({ ...procedureData, is_custom: 1 });
        closeProcedureDialog();
        await loadProcedures();
        return { type: 'success', text: 'Procedure added successfully' };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      return { type: 'error', text: 'Failed to save procedure: ' + message };
    }
  }, [procedureForm, editingProcedure, closeProcedureDialog, loadProcedures]);

  const handleDeleteProcedure = useCallback(
    (procedure: ProcedureTemplate): Message | null => {
      const confirmMessage = procedure.is_custom
        ? `Delete procedure "${procedure.name}"?`
        : `Delete built-in procedure "${procedure.name}"?\n\nThis is a built-in procedure. Deleting it will remove it from the list. You can restore built-in procedures by refreshing the database.`;

      if (window.confirm(confirmMessage)) {
        deleteProcedureTemplate(procedure.id);
        loadProcedures();
        return { type: 'success', text: 'Procedure deleted' };
      }
      return null;
    },
    [loadProcedures]
  );

  return {
    procedures,
    filteredProcedures,
    procedureSearch,
    procedureCategory,
    procedureDialogOpen,
    editingProcedure,
    procedureForm,
    loading,
    setProcedureSearch,
    setProcedureCategory,
    setProcedureForm,
    openProcedureDialog,
    closeProcedureDialog,
    saveProcedure,
    handleDeleteProcedure,
    loadProcedures,
  };
}

export default useProcedureTemplates;
