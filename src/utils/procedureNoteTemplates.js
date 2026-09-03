// Procedure-specific note field templates, keyed by CDT category name.
// Each template defines structured fields rendered in the note dialog when
// the user selects a procedure from that category.

export const PROCEDURE_NOTE_TEMPLATES = {
  Endodontics: {
    label: 'Root Canal (Endodontics)',
    color: '#ef4444',
    fields: [
      {
        key: 'pulp_status',
        label: 'Pulp Status',
        type: 'select',
        options: ['Vital', 'Non-vital', 'Necrotic', 'Previously treated'],
      },
      {
        key: 'visit',
        label: 'Visit',
        type: 'select',
        options: ['Single visit', 'Multi-visit – 1st', 'Multi-visit – 2nd', 'Multi-visit – 3rd+'],
      },
      {
        key: 'reference_point',
        label: 'Reference Point',
        type: 'text',
        placeholder: 'e.g. Cusp tip, Incisal edge',
      },
      {
        key: 'num_canals',
        label: 'Number of Canals',
        type: 'select',
        options: ['1', '2', '3', '4', '5'],
      },
      { key: 'canal_mb_length', label: 'Canal MB – Working Length', type: 'number', unit: 'mm' },
      { key: 'canal_db_length', label: 'Canal DB – Working Length', type: 'number', unit: 'mm' },
      { key: 'canal_ml_length', label: 'Canal ML – Working Length', type: 'number', unit: 'mm' },
      { key: 'canal_p_length', label: 'Canal P/L – Working Length', type: 'number', unit: 'mm' },
      {
        key: 'maf_mb',
        label: 'MAF – MB',
        type: 'select',
        options: [
          '#15',
          '#20',
          '#25',
          '#30',
          '#35',
          '#40',
          '#45',
          '#50',
          '#55',
          '#60',
          '#70',
          '#80',
        ],
      },
      {
        key: 'maf_db',
        label: 'MAF – DB',
        type: 'select',
        options: [
          '#15',
          '#20',
          '#25',
          '#30',
          '#35',
          '#40',
          '#45',
          '#50',
          '#55',
          '#60',
          '#70',
          '#80',
        ],
      },
      {
        key: 'maf_ml',
        label: 'MAF – ML',
        type: 'select',
        options: [
          '#15',
          '#20',
          '#25',
          '#30',
          '#35',
          '#40',
          '#45',
          '#50',
          '#55',
          '#60',
          '#70',
          '#80',
        ],
      },
      {
        key: 'maf_p',
        label: 'MAF – P/L',
        type: 'select',
        options: [
          '#15',
          '#20',
          '#25',
          '#30',
          '#35',
          '#40',
          '#45',
          '#50',
          '#55',
          '#60',
          '#70',
          '#80',
        ],
      },
      {
        key: 'obturation_type',
        label: 'Obturation Technique',
        type: 'select',
        options: [
          'Cold lateral condensation',
          'Warm vertical compaction',
          'Single cone',
          'Thermafil',
        ],
      },
      { key: 'sealer', label: 'Sealer', type: 'text', placeholder: 'e.g. AH Plus, Sealapex' },
      {
        key: 'irrigant',
        label: 'Irrigant',
        type: 'text',
        placeholder: 'e.g. NaOCl 2.5%, EDTA 17%',
      },
    ],
  },

  'Oral Surgery': {
    label: 'Extraction (Oral Surgery)',
    color: '#f43f5e',
    fields: [
      {
        key: 'extraction_type',
        label: 'Extraction Type',
        type: 'select',
        options: ['Simple', 'Surgical', 'Impacted – partial bony', 'Impacted – full bony'],
      },
      {
        key: 'anesthetic',
        label: 'Local Anesthetic',
        type: 'select',
        options: ['Lidocaine 2%', 'Articaine 4%', 'Mepivacaine 2%', 'Bupivacaine 0.5%'],
      },
      { key: 'anesthetic_qty', label: 'Carpules Used', type: 'number', unit: 'carpules' },
      {
        key: 'technique',
        label: 'Technique',
        type: 'select',
        options: ['Infiltration', 'Block', 'Block + Infiltration'],
      },
      {
        key: 'flap',
        label: 'Flap Raised',
        type: 'select',
        options: ['No', 'Yes – envelope', 'Yes – triangular'],
      },
      {
        key: 'bone_removal',
        label: 'Bone Removal',
        type: 'select',
        options: ['None', 'Minimal', 'Moderate'],
      },
      {
        key: 'sutures',
        label: 'Sutures',
        type: 'select',
        options: ['None', 'Resorbable', 'Non-resorbable'],
      },
      {
        key: 'suture_material',
        label: 'Suture Material',
        type: 'text',
        placeholder: 'e.g. Vicryl 3-0, Silk 3-0',
      },
      {
        key: 'socket_condition',
        label: 'Socket Condition',
        type: 'select',
        options: ['Normal', 'Grafted', 'Membrane placed', 'Bleeding controlled'],
      },
      {
        key: 'post_op_instructions',
        label: 'Post-op Instructions',
        type: 'select',
        options: ['Verbal only', 'Written + verbal', 'Not given'],
      },
    ],
  },

  Restorative: {
    label: 'Restoration',
    color: '#f59e0b',
    fields: [
      {
        key: 'material',
        label: 'Material',
        type: 'select',
        options: ['Composite (resin)', 'Amalgam', 'GIC', 'RMGIC', 'Ceramic inlay'],
      },
      {
        key: 'surfaces',
        label: 'Surfaces',
        type: 'multicheck',
        options: ['Mesial', 'Distal', 'Occlusal', 'Buccal', 'Lingual/Palatal', 'Incisal'],
      },
      { key: 'shade', label: 'Shade', type: 'text', placeholder: 'e.g. A2, B1' },
      {
        key: 'anesthetic',
        label: 'Anesthetic',
        type: 'select',
        options: ['None', 'Lidocaine 2%', 'Articaine 4%', 'Mepivacaine 2%'],
      },
      {
        key: 'isolation',
        label: 'Isolation',
        type: 'select',
        options: ['Rubber dam', 'Cotton rolls', 'Dry angle'],
      },
      { key: 'liner', label: 'Liner / Base', type: 'text', placeholder: 'e.g. Dycal, Vitrebond' },
      {
        key: 'finishing',
        label: 'Finishing & Polishing',
        type: 'select',
        options: ['Completed', 'Deferred', 'Not applicable'],
      },
    ],
  },

  Periodontics: {
    label: 'Periodontal Treatment',
    color: '#8b5cf6',
    fields: [
      {
        key: 'procedure_type',
        label: 'Procedure Type',
        type: 'select',
        options: [
          'Supragingival scaling',
          'Subgingival scaling / root planing',
          'Full mouth debridement',
          'Periodontal maintenance',
          'Flap surgery',
          'Osseous surgery',
        ],
      },
      {
        key: 'quadrants',
        label: 'Quadrants Treated',
        type: 'multicheck',
        options: ['Upper Right (UR)', 'Upper Left (UL)', 'Lower Right (LR)', 'Lower Left (LL)'],
      },
      {
        key: 'calculus_level',
        label: 'Calculus Level',
        type: 'select',
        options: ['Light', 'Moderate', 'Heavy'],
      },
      {
        key: 'bleeding_on_probing',
        label: 'Bleeding on Probing',
        type: 'select',
        options: ['Minimal', 'Moderate', 'Generalized'],
      },
      {
        key: 'avg_pocket_depth',
        label: 'Avg Pocket Depth',
        type: 'text',
        placeholder: 'e.g. 3–4 mm',
      },
      {
        key: 'anesthetic',
        label: 'Anesthetic',
        type: 'select',
        options: ['None', 'Topical only', 'Lidocaine 2%', 'Articaine 4%'],
      },
      {
        key: 'ohi_given',
        label: 'OHI Given',
        type: 'select',
        options: ['Yes', 'No'],
      },
      {
        key: 'recall_interval',
        label: 'Recall Interval',
        type: 'select',
        options: ['3 months', '4 months', '6 months'],
      },
    ],
  },

  Prosthodontics: {
    label: 'Crown / Prosthetics',
    color: '#06b6d4',
    fields: [
      {
        key: 'prosthesis_type',
        label: 'Prosthesis Type',
        type: 'select',
        options: [
          'Crown',
          'Bridge – abutment',
          'Bridge – pontic',
          'Inlay',
          'Onlay',
          'Veneer',
          'Full denture',
          'Partial denture / RPD',
        ],
      },
      {
        key: 'material',
        label: 'Material',
        type: 'select',
        options: [
          'Zirconia',
          'E-max (lithium disilicate)',
          'PFM',
          'Full metal',
          'Acrylic / PMMA (temp)',
        ],
      },
      {
        key: 'shade',
        label: 'Shade',
        type: 'text',
        placeholder: 'e.g. A2, B1, Vita 3D-Master 2M2',
      },
      {
        key: 'impression_type',
        label: 'Impression Type',
        type: 'select',
        options: [
          'Conventional – alginate',
          'Conventional – PVS/polyether',
          'Digital scan',
          'Not taken today',
        ],
      },
      {
        key: 'temp_placed',
        label: 'Temporary Placed',
        type: 'select',
        options: ['Yes', 'No', 'N/A'],
      },
      {
        key: 'visit_type',
        label: 'Visit Type',
        type: 'select',
        options: [
          'Preparation & impression',
          'Try-in',
          'Delivery & cementation',
          'Adjustment',
          'Replacement of temporary',
        ],
      },
      { key: 'lab', label: 'Lab Name', type: 'text', placeholder: 'e.g. DentaLab Pro' },
      {
        key: 'delivery_date',
        label: 'Expected Delivery Date',
        type: 'text',
        placeholder: 'e.g. 2026-04-20',
      },
      {
        key: 'cementation',
        label: 'Cementation Agent',
        type: 'text',
        placeholder: 'e.g. RelyX, Fuji Plus',
      },
    ],
  },

  Implants: {
    label: 'Implant',
    color: '#ec4899',
    fields: [
      {
        key: 'stage',
        label: 'Stage',
        type: 'select',
        options: ['Placement', 'Second stage / uncovery', 'Impression', 'Crown delivery'],
      },
      {
        key: 'implant_brand',
        label: 'Implant Brand / System',
        type: 'text',
        placeholder: 'e.g. Nobel Active, Straumann BL',
      },
      { key: 'implant_diameter', label: 'Diameter', type: 'number', unit: 'mm' },
      { key: 'implant_length', label: 'Length', type: 'number', unit: 'mm' },
      { key: 'insertion_torque', label: 'Insertion Torque', type: 'number', unit: 'Ncm' },
      {
        key: 'flap_design',
        label: 'Flap Design',
        type: 'select',
        options: ['Crestal flap', 'Flapless', 'Minimally invasive'],
      },
      {
        key: 'bone_graft',
        label: 'Bone Graft',
        type: 'select',
        options: ['None', 'Autograft', 'Xenograft (bovine)', 'Allograft', 'Alloplast'],
      },
      {
        key: 'membrane',
        label: 'Membrane',
        type: 'select',
        options: ['None', 'Resorbable', 'Non-resorbable (PTFE)'],
      },
      {
        key: 'healing_abutment',
        label: 'Healing Abutment Placed',
        type: 'select',
        options: ['Yes', 'No'],
      },
      {
        key: 'sutures',
        label: 'Sutures',
        type: 'select',
        options: ['None', 'Resorbable', 'Non-resorbable'],
      },
    ],
  },

  Orthodontics: {
    label: 'Orthodontics',
    color: '#14b8a6',
    fields: [
      {
        key: 'visit_type',
        label: 'Visit Type',
        type: 'select',
        options: [
          'Records / Study models',
          'Banding / Bonding',
          'Wire change',
          'Adjustment',
          'Debond',
          'Retainer delivery',
          'Retention check',
        ],
      },
      {
        key: 'bracket_system',
        label: 'Bracket System',
        type: 'text',
        placeholder: 'e.g. Metal MBT, Damon, Invisalign',
      },
      {
        key: 'upper_wire',
        label: 'Upper Wire',
        type: 'text',
        placeholder: 'e.g. 0.014 NiTi, 0.019×0.025 SS',
      },
      {
        key: 'lower_wire',
        label: 'Lower Wire',
        type: 'text',
        placeholder: 'e.g. 0.014 NiTi, 0.019×0.025 SS',
      },
      {
        key: 'elastics',
        label: 'Elastics',
        type: 'text',
        placeholder: 'e.g. Class II 3/16" Medium',
      },
      {
        key: 'attachments_ipr',
        label: 'Attachments / IPR',
        type: 'text',
        placeholder: 'e.g. IPR UR2–UR3',
      },
      {
        key: 'next_activation',
        label: 'Next Activation',
        type: 'text',
        placeholder: 'e.g. 4 weeks',
      },
    ],
  },

  Diagnostic: {
    label: 'Examination',
    color: '#3b82f6',
    fields: [
      {
        key: 'exam_type',
        label: 'Examination Type',
        type: 'select',
        options: ['Comprehensive', 'Periodic', 'Limited / Emergency', 'Recall'],
      },
      {
        key: 'chief_complaint',
        label: 'Chief Complaint',
        type: 'text',
        placeholder: 'e.g. Pain UL6, routine check-up',
      },
      {
        key: 'clinical_findings',
        label: 'Clinical Findings',
        type: 'text',
        placeholder: 'e.g. Caries UR5, gingivitis',
      },
      {
        key: 'radiographs',
        label: 'Radiographs Taken',
        type: 'select',
        options: ['None', 'Periapical', 'Bitewings', 'Panoramic', 'CBCT', 'Full mouth series'],
      },
      {
        key: 'treatment_recommended',
        label: 'Treatment Recommended',
        type: 'text',
        placeholder: 'e.g. Filling UR5, scale & polish',
      },
    ],
  },

  Preventive: {
    label: 'Preventive',
    color: '#10b981',
    fields: [
      {
        key: 'procedure_type',
        label: 'Procedure',
        type: 'select',
        options: [
          'Adult prophylaxis',
          'Child prophylaxis',
          'Fluoride application',
          'Sealant',
          'OHI session',
        ],
      },
      {
        key: 'plaque_score',
        label: 'Plaque Score',
        type: 'select',
        options: ['Good (<20%)', 'Fair (20–50%)', 'Poor (>50%)'],
      },
      {
        key: 'ohi_topics',
        label: 'OHI Topics Covered',
        type: 'text',
        placeholder: 'e.g. Brushing technique, flossing',
      },
      {
        key: 'fluoride_type',
        label: 'Fluoride Type',
        type: 'select',
        options: ['N/A', 'Varnish', 'Gel (tray)', 'Rinse'],
      },
    ],
  },
};

/**
 * Returns the note template for a given procedure category, or null if none exists.
 * @param {string} category - The procedure category (e.g. 'Endodontics', 'Restorative')
 */
export function getTemplateForCategory(category) {
  if (!category) return null;
  return PROCEDURE_NOTE_TEMPLATES[category] || null;
}

/**
 * Formats a structured_data object into a human-readable summary string.
 * Only includes non-empty fields.
 * @param {object} data - Parsed structured_data object
 * @param {object} template - The PROCEDURE_NOTE_TEMPLATES entry
 * @returns {string}
 */
export function formatStructuredData(data, template) {
  if (!data || !template) return '';
  const parts = [];
  for (const field of template.fields) {
    const val = data[field.key];
    if (!val || (Array.isArray(val) && val.length === 0)) continue;
    const display = Array.isArray(val) ? val.join(', ') : val;
    const unit = field.unit ? ` ${field.unit}` : '';
    parts.push(`${field.label}: ${display}${unit}`);
  }
  return parts.join(' | ');
}
