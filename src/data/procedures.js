// Comprehensive dental procedure library based on CDT (Code on Dental Procedures and Nomenclature)

export const procedureCategories = [
  { code: 'D0100-D0999', name: 'Diagnostic', color: '#3b82f6' },
  { code: 'D1000-D1999', name: 'Preventive', color: '#10b981' },
  { code: 'D2000-D2999', name: 'Restorative', color: '#f59e0b' },
  { code: 'D3000-D3999', name: 'Endodontics', color: '#ef4444' },
  { code: 'D4000-D4999', name: 'Periodontics', color: '#8b5cf6' },
  { code: 'D5000-D5999', name: 'Prosthodontics', color: '#06b6d4' },
  { code: 'D6000-D6999', name: 'Implants', color: '#ec4899' },
  { code: 'D7000-D7999', name: 'Oral Surgery', color: '#f43f5e' },
  { code: 'D8000-D8999', name: 'Orthodontics', color: '#14b8a6' },
  { code: 'D9000-D9999', name: 'Adjunctive General', color: 'text.secondary' },
];

export const procedures = [
  // Diagnostic (D0100-D0999)
  { code: 'D0120', name: 'Periodic oral evaluation', category: 'Diagnostic', cost: 55 },
  {
    code: 'D0140',
    name: 'Limited oral evaluation - problem focused',
    category: 'Diagnostic',
    cost: 75,
  },
  { code: 'D0150', name: 'Comprehensive oral evaluation', category: 'Diagnostic', cost: 95 },
  {
    code: 'D0160',
    name: 'Detailed and extensive oral evaluation',
    category: 'Diagnostic',
    cost: 120,
  },
  {
    code: 'D0210',
    name: 'Intraoral - complete series of radiographic images',
    category: 'Diagnostic',
    cost: 150,
  },
  {
    code: 'D0220',
    name: 'Intraoral - periapical first radiographic image',
    category: 'Diagnostic',
    cost: 30,
  },
  {
    code: 'D0230',
    name: 'Intraoral - periapical each additional radiographic image',
    category: 'Diagnostic',
    cost: 25,
  },
  { code: 'D0270', name: 'Bitewing - single radiographic image', category: 'Diagnostic', cost: 30 },
  { code: 'D0272', name: 'Bitewings - two radiographic images', category: 'Diagnostic', cost: 50 },
  { code: 'D0274', name: 'Bitewings - four radiographic images', category: 'Diagnostic', cost: 75 },
  { code: 'D0330', name: 'Panoramic radiographic image', category: 'Diagnostic', cost: 130 },
  { code: 'D0350', name: '2D cephalometric radiographic image', category: 'Diagnostic', cost: 110 },
  { code: 'D0470', name: 'Diagnostic casts', category: 'Diagnostic', cost: 90 },

  // Preventive (D1000-D1999)
  { code: 'D1110', name: 'Prophylaxis - adult', category: 'Preventive', cost: 120 },
  { code: 'D1120', name: 'Prophylaxis - child', category: 'Preventive', cost: 80 },
  {
    code: 'D1206',
    name: 'Topical application of fluoride varnish',
    category: 'Preventive',
    cost: 40,
  },
  { code: 'D1208', name: 'Topical application of fluoride', category: 'Preventive', cost: 35 },
  {
    code: 'D1310',
    name: 'Nutritional counseling for control of dental disease',
    category: 'Preventive',
    cost: 50,
  },
  {
    code: 'D1320',
    name: 'Tobacco counseling for the control of oral disease',
    category: 'Preventive',
    cost: 50,
  },
  { code: 'D1330', name: 'Oral hygiene instructions', category: 'Preventive', cost: 40 },
  { code: 'D1351', name: 'Sealant - per tooth', category: 'Preventive', cost: 55 },
  { code: 'D1352', name: 'Preventive resin restoration', category: 'Preventive', cost: 70 },
  {
    code: 'D1510',
    name: 'Space maintainer - fixed, unilateral',
    category: 'Preventive',
    cost: 350,
  },
  { code: 'D1515', name: 'Space maintainer - fixed, bilateral', category: 'Preventive', cost: 450 },
  {
    code: 'D1550',
    name: 'Re-cement or re-bond space maintainer',
    category: 'Preventive',
    cost: 75,
  },

  // Restorative (D2000-D2999)
  {
    code: 'D2140',
    name: 'Amalgam - one surface, primary or permanent',
    category: 'Restorative',
    cost: 150,
  },
  {
    code: 'D2150',
    name: 'Amalgam - two surfaces, primary or permanent',
    category: 'Restorative',
    cost: 190,
  },
  {
    code: 'D2160',
    name: 'Amalgam - three surfaces, primary or permanent',
    category: 'Restorative',
    cost: 230,
  },
  {
    code: 'D2161',
    name: 'Amalgam - four or more surfaces, primary or permanent',
    category: 'Restorative',
    cost: 280,
  },
  {
    code: 'D2330',
    name: 'Resin-based composite - one surface, anterior',
    category: 'Restorative',
    cost: 175,
  },
  {
    code: 'D2331',
    name: 'Resin-based composite - two surfaces, anterior',
    category: 'Restorative',
    cost: 220,
  },
  {
    code: 'D2332',
    name: 'Resin-based composite - three surfaces, anterior',
    category: 'Restorative',
    cost: 265,
  },
  {
    code: 'D2335',
    name: 'Resin-based composite - four or more surfaces, anterior',
    category: 'Restorative',
    cost: 310,
  },
  {
    code: 'D2391',
    name: 'Resin-based composite - one surface, posterior',
    category: 'Restorative',
    cost: 190,
  },
  {
    code: 'D2392',
    name: 'Resin-based composite - two surfaces, posterior',
    category: 'Restorative',
    cost: 240,
  },
  {
    code: 'D2393',
    name: 'Resin-based composite - three surfaces, posterior',
    category: 'Restorative',
    cost: 295,
  },
  {
    code: 'D2394',
    name: 'Resin-based composite - four or more surfaces, posterior',
    category: 'Restorative',
    cost: 350,
  },
  {
    code: 'D2740',
    name: 'Crown - porcelain/ceramic substrate',
    category: 'Restorative',
    cost: 1200,
  },
  {
    code: 'D2750',
    name: 'Crown - porcelain fused to high noble metal',
    category: 'Restorative',
    cost: 1350,
  },
  {
    code: 'D2751',
    name: 'Crown - porcelain fused to predominantly base metal',
    category: 'Restorative',
    cost: 1100,
  },
  {
    code: 'D2752',
    name: 'Crown - porcelain fused to noble metal',
    category: 'Restorative',
    cost: 1250,
  },
  {
    code: 'D2790',
    name: 'Crown - full cast high noble metal',
    category: 'Restorative',
    cost: 1400,
  },
  { code: 'D2920', name: 'Re-cement or re-bond crown', category: 'Restorative', cost: 95 },
  {
    code: 'D2930',
    name: 'Prefabricated stainless steel crown - primary tooth',
    category: 'Restorative',
    cost: 280,
  },
  {
    code: 'D2931',
    name: 'Prefabricated stainless steel crown - permanent tooth',
    category: 'Restorative',
    cost: 320,
  },
  { code: 'D2940', name: 'Protective restoration', category: 'Restorative', cost: 120 },
  { code: 'D2950', name: 'Core buildup, including any pins', category: 'Restorative', cost: 350 },
  {
    code: 'D2954',
    name: 'Prefabricated post and core in addition to crown',
    category: 'Restorative',
    cost: 420,
  },

  // Endodontics (D3000-D3999)
  { code: 'D3110', name: 'Pulp cap - direct', category: 'Endodontics', cost: 85 },
  { code: 'D3120', name: 'Pulp cap - indirect', category: 'Endodontics', cost: 75 },
  { code: 'D3220', name: 'Therapeutic pulpotomy', category: 'Endodontics', cost: 195 },
  {
    code: 'D3221',
    name: 'Pulpal debridement, primary and permanent teeth',
    category: 'Endodontics',
    cost: 165,
  },
  {
    code: 'D3230',
    name: 'Pulpal therapy (resorbable filling) - anterior, primary',
    category: 'Endodontics',
    cost: 250,
  },
  {
    code: 'D3240',
    name: 'Pulpal therapy (resorbable filling) - posterior, primary',
    category: 'Endodontics',
    cost: 285,
  },
  { code: 'D3310', name: 'Endodontic therapy, anterior tooth', category: 'Endodontics', cost: 850 },
  { code: 'D3320', name: 'Endodontic therapy, premolar tooth', category: 'Endodontics', cost: 950 },
  { code: 'D3330', name: 'Endodontic therapy, molar tooth', category: 'Endodontics', cost: 1150 },
  {
    code: 'D3346',
    name: 'Retreatment of previous root canal - anterior',
    category: 'Endodontics',
    cost: 950,
  },
  {
    code: 'D3347',
    name: 'Retreatment of previous root canal - premolar',
    category: 'Endodontics',
    cost: 1050,
  },
  {
    code: 'D3348',
    name: 'Retreatment of previous root canal - molar',
    category: 'Endodontics',
    cost: 1250,
  },
  { code: 'D3410', name: 'Apicoectomy - anterior', category: 'Endodontics', cost: 650 },
  {
    code: 'D3421',
    name: 'Apicoectomy - premolar (first root)',
    category: 'Endodontics',
    cost: 750,
  },
  { code: 'D3425', name: 'Apicoectomy - molar (first root)', category: 'Endodontics', cost: 850 },

  // Periodontics (D4000-D4999)
  {
    code: 'D4210',
    name: 'Gingivectomy or gingivoplasty - per quadrant',
    category: 'Periodontics',
    cost: 450,
  },
  {
    code: 'D4211',
    name: 'Gingivectomy or gingivoplasty - per tooth',
    category: 'Periodontics',
    cost: 175,
  },
  {
    code: 'D4240',
    name: 'Gingival flap procedure, per quadrant',
    category: 'Periodontics',
    cost: 850,
  },
  {
    code: 'D4249',
    name: 'Clinical crown lengthening - hard tissue',
    category: 'Periodontics',
    cost: 750,
  },
  { code: 'D4260', name: 'Osseous surgery - per quadrant', category: 'Periodontics', cost: 1250 },
  {
    code: 'D4341',
    name: 'Periodontal scaling and root planing - per quadrant',
    category: 'Periodontics',
    cost: 275,
  },
  {
    code: 'D4342',
    name: 'Periodontal scaling and root planing - 1-3 teeth',
    category: 'Periodontics',
    cost: 175,
  },
  {
    code: 'D4355',
    name: 'Full mouth debridement to enable comprehensive evaluation',
    category: 'Periodontics',
    cost: 225,
  },
  {
    code: 'D4381',
    name: 'Localized delivery of antimicrobial agents',
    category: 'Periodontics',
    cost: 85,
  },
  { code: 'D4910', name: 'Periodontal maintenance', category: 'Periodontics', cost: 165 },
  { code: 'D4921', name: 'Gingival irrigation - per quadrant', category: 'Periodontics', cost: 45 },

  // Prosthodontics (D5000-D5999)
  { code: 'D5110', name: 'Complete denture - maxillary', category: 'Prosthodontics', cost: 1800 },
  { code: 'D5120', name: 'Complete denture - mandibular', category: 'Prosthodontics', cost: 1800 },
  { code: 'D5130', name: 'Immediate denture - maxillary', category: 'Prosthodontics', cost: 2000 },
  { code: 'D5140', name: 'Immediate denture - mandibular', category: 'Prosthodontics', cost: 2000 },
  {
    code: 'D5211',
    name: 'Maxillary partial denture - resin base',
    category: 'Prosthodontics',
    cost: 1400,
  },
  {
    code: 'D5212',
    name: 'Mandibular partial denture - resin base',
    category: 'Prosthodontics',
    cost: 1400,
  },
  {
    code: 'D5213',
    name: 'Maxillary partial denture - cast metal framework',
    category: 'Prosthodontics',
    cost: 1900,
  },
  {
    code: 'D5214',
    name: 'Mandibular partial denture - cast metal framework',
    category: 'Prosthodontics',
    cost: 1900,
  },
  {
    code: 'D5410',
    name: 'Adjust complete denture - maxillary',
    category: 'Prosthodontics',
    cost: 75,
  },
  {
    code: 'D5411',
    name: 'Adjust complete denture - mandibular',
    category: 'Prosthodontics',
    cost: 75,
  },
  {
    code: 'D5510',
    name: 'Repair broken complete denture base',
    category: 'Prosthodontics',
    cost: 195,
  },
  { code: 'D5520', name: 'Replace missing or broken teeth', category: 'Prosthodontics', cost: 175 },
  {
    code: 'D5730',
    name: 'Reline complete maxillary denture (chairside)',
    category: 'Prosthodontics',
    cost: 375,
  },
  {
    code: 'D5731',
    name: 'Reline complete mandibular denture (chairside)',
    category: 'Prosthodontics',
    cost: 375,
  },
  {
    code: 'D5750',
    name: 'Reline complete maxillary denture (laboratory)',
    category: 'Prosthodontics',
    cost: 495,
  },
  {
    code: 'D5751',
    name: 'Reline complete mandibular denture (laboratory)',
    category: 'Prosthodontics',
    cost: 495,
  },

  // Implant Services (D6000-D6999)
  {
    code: 'D6010',
    name: 'Surgical placement of implant body: endosteal implant',
    category: 'Implants',
    cost: 2500,
  },
  { code: 'D6040', name: 'Surgical placement: eposteal implant', category: 'Implants', cost: 3500 },
  {
    code: 'D6050',
    name: 'Surgical placement: transosteal implant',
    category: 'Implants',
    cost: 3000,
  },
  { code: 'D6056', name: 'Prefabricated abutment', category: 'Implants', cost: 650 },
  { code: 'D6057', name: 'Custom fabricated abutment', category: 'Implants', cost: 850 },
  {
    code: 'D6058',
    name: 'Abutment supported porcelain/ceramic crown',
    category: 'Implants',
    cost: 1600,
  },
  {
    code: 'D6059',
    name: 'Abutment supported porcelain fused to metal crown',
    category: 'Implants',
    cost: 1500,
  },
  {
    code: 'D6065',
    name: 'Implant supported porcelain/ceramic crown',
    category: 'Implants',
    cost: 1800,
  },
  {
    code: 'D6066',
    name: 'Implant supported crown - porcelain fused to metal',
    category: 'Implants',
    cost: 1700,
  },
  { code: 'D6080', name: 'Implant maintenance procedures', category: 'Implants', cost: 175 },
  { code: 'D6100', name: 'Implant removal', category: 'Implants', cost: 450 },
  { code: 'D6190', name: 'Radiographic/surgical implant index', category: 'Implants', cost: 250 },

  // Oral and Maxillofacial Surgery (D7000-D7999)
  {
    code: 'D7111',
    name: 'Extraction, coronal remnants - primary tooth',
    category: 'Oral Surgery',
    cost: 95,
  },
  {
    code: 'D7140',
    name: 'Extraction, erupted tooth or exposed root',
    category: 'Oral Surgery',
    cost: 185,
  },
  {
    code: 'D7210',
    name: 'Extraction, erupted tooth requiring elevation of flap',
    category: 'Oral Surgery',
    cost: 295,
  },
  {
    code: 'D7220',
    name: 'Removal of impacted tooth - soft tissue',
    category: 'Oral Surgery',
    cost: 350,
  },
  {
    code: 'D7230',
    name: 'Removal of impacted tooth - partially bony',
    category: 'Oral Surgery',
    cost: 425,
  },
  {
    code: 'D7240',
    name: 'Removal of impacted tooth - completely bony',
    category: 'Oral Surgery',
    cost: 550,
  },
  {
    code: 'D7241',
    name: 'Removal of impacted tooth - completely bony with complications',
    category: 'Oral Surgery',
    cost: 650,
  },
  { code: 'D7250', name: 'Removal of residual tooth roots', category: 'Oral Surgery', cost: 225 },
  {
    code: 'D7270',
    name: 'Tooth reimplantation and/or stabilization',
    category: 'Oral Surgery',
    cost: 550,
  },
  { code: 'D7280', name: 'Exposure of an unerupted tooth', category: 'Oral Surgery', cost: 450 },
  {
    code: 'D7310',
    name: 'Alveoloplasty in conjunction with extractions - per quadrant',
    category: 'Oral Surgery',
    cost: 295,
  },
  {
    code: 'D7320',
    name: 'Alveoloplasty not in conjunction with extractions',
    category: 'Oral Surgery',
    cost: 395,
  },
  { code: 'D7471', name: 'Removal of lateral exostosis', category: 'Oral Surgery', cost: 450 },
  {
    code: 'D7510',
    name: 'Incision and drainage of abscess - intraoral soft tissue',
    category: 'Oral Surgery',
    cost: 295,
  },
  {
    code: 'D7520',
    name: 'Incision and drainage of abscess - extraoral soft tissue',
    category: 'Oral Surgery',
    cost: 395,
  },
  {
    code: 'D7880',
    name: 'Occlusal orthotic device, by report',
    category: 'Oral Surgery',
    cost: 650,
  },
  {
    code: 'D7910',
    name: 'Suture of recent small wounds up to 5 cm',
    category: 'Oral Surgery',
    cost: 295,
  },
  {
    code: 'D7953',
    name: 'Bone replacement graft for ridge preservation',
    category: 'Oral Surgery',
    cost: 750,
  },

  // Orthodontics (D8000-D8999)
  {
    code: 'D8010',
    name: 'Limited orthodontic treatment - primary dentition',
    category: 'Orthodontics',
    cost: 1500,
  },
  {
    code: 'D8020',
    name: 'Limited orthodontic treatment - transitional dentition',
    category: 'Orthodontics',
    cost: 2000,
  },
  {
    code: 'D8030',
    name: 'Limited orthodontic treatment - adolescent dentition',
    category: 'Orthodontics',
    cost: 2500,
  },
  {
    code: 'D8040',
    name: 'Limited orthodontic treatment - adult dentition',
    category: 'Orthodontics',
    cost: 3000,
  },
  {
    code: 'D8070',
    name: 'Comprehensive orthodontic treatment - transitional',
    category: 'Orthodontics',
    cost: 4500,
  },
  {
    code: 'D8080',
    name: 'Comprehensive orthodontic treatment - adolescent',
    category: 'Orthodontics',
    cost: 5500,
  },
  {
    code: 'D8090',
    name: 'Comprehensive orthodontic treatment - adult',
    category: 'Orthodontics',
    cost: 6500,
  },
  { code: 'D8210', name: 'Removable appliance therapy', category: 'Orthodontics', cost: 850 },
  { code: 'D8220', name: 'Fixed appliance therapy', category: 'Orthodontics', cost: 1200 },
  {
    code: 'D8660',
    name: 'Pre-orthodontic treatment examination',
    category: 'Orthodontics',
    cost: 150,
  },
  {
    code: 'D8670',
    name: 'Periodic orthodontic treatment visit',
    category: 'Orthodontics',
    cost: 85,
  },
  { code: 'D8680', name: 'Orthodontic retention', category: 'Orthodontics', cost: 650 },
  {
    code: 'D8681',
    name: 'Removable orthodontic retainer adjustment',
    category: 'Orthodontics',
    cost: 75,
  },
  {
    code: 'D8695',
    name: 'Removal of fixed orthodontic appliances',
    category: 'Orthodontics',
    cost: 350,
  },

  // Adjunctive General Services (D9000-D9999)
  {
    code: 'D9110',
    name: 'Palliative (emergency) treatment of dental pain',
    category: 'Adjunctive General',
    cost: 125,
  },
  {
    code: 'D9120',
    name: 'Fixed partial denture sectioning',
    category: 'Adjunctive General',
    cost: 150,
  },
  {
    code: 'D9210',
    name: 'Local anesthesia not in conjunction with procedures',
    category: 'Adjunctive General',
    cost: 55,
  },
  { code: 'D9211', name: 'Regional block anesthesia', category: 'Adjunctive General', cost: 65 },
  {
    code: 'D9212',
    name: 'Trigeminal division block anesthesia',
    category: 'Adjunctive General',
    cost: 75,
  },
  {
    code: 'D9215',
    name: 'Local anesthesia in conjunction with procedures',
    category: 'Adjunctive General',
    cost: 45,
  },
  {
    code: 'D9222',
    name: 'Deep sedation/general anesthesia - first 15 minutes',
    category: 'Adjunctive General',
    cost: 350,
  },
  {
    code: 'D9223',
    name: 'Deep sedation/general anesthesia - each additional 15 min',
    category: 'Adjunctive General',
    cost: 175,
  },
  {
    code: 'D9230',
    name: 'Inhalation of nitrous oxide/anxiolysis',
    category: 'Adjunctive General',
    cost: 75,
  },
  {
    code: 'D9239',
    name: 'Intravenous moderate sedation - each additional 15 min',
    category: 'Adjunctive General',
    cost: 150,
  },
  {
    code: 'D9310',
    name: 'Consultation - diagnostic service by another dentist',
    category: 'Adjunctive General',
    cost: 125,
  },
  {
    code: 'D9430',
    name: 'Office visit for observation (no other services)',
    category: 'Adjunctive General',
    cost: 45,
  },
  {
    code: 'D9440',
    name: 'Office visit - after regularly scheduled hours',
    category: 'Adjunctive General',
    cost: 125,
  },
  { code: 'D9450', name: 'Case presentation', category: 'Adjunctive General', cost: 75 },
  {
    code: 'D9910',
    name: 'Application of desensitizing medicament',
    category: 'Adjunctive General',
    cost: 45,
  },
  {
    code: 'D9930',
    name: 'Treatment of complications (post-surgical)',
    category: 'Adjunctive General',
    cost: 150,
  },
  { code: 'D9940', name: 'Occlusal guard, by report', category: 'Adjunctive General', cost: 495 },
  {
    code: 'D9951',
    name: 'Occlusal adjustment - limited',
    category: 'Adjunctive General',
    cost: 85,
  },
  {
    code: 'D9952',
    name: 'Occlusal adjustment - complete',
    category: 'Adjunctive General',
    cost: 350,
  },
];

// Helper function to search procedures
export const searchProcedures = (query) => {
  const searchLower = query.toLowerCase();
  return procedures.filter(
    (proc) =>
      proc.code.toLowerCase().includes(searchLower) ||
      proc.name.toLowerCase().includes(searchLower) ||
      proc.category.toLowerCase().includes(searchLower)
  );
};

// Get procedures by category
export const getProceduresByCategory = (category) => {
  return procedures.filter((proc) => proc.category === category);
};

// Get category color
export const getCategoryColor = (category) => {
  const cat = procedureCategories.find((c) => c.name === category);
  return cat ? cat.color : 'text.secondary';
};

// Map CDT procedure code ranges to dental chart condition IDs
const PROCEDURE_CONDITION_MAP = [
  { range: [2140, 2399], condition: 'filling' }, // Restorative fillings (amalgam + composite)
  { range: [2740, 2799], condition: 'crown' }, // Crowns
  { range: [2920, 2931], condition: 'crown' }, // Re-cement/prefab crowns
  { range: [3110, 3999], condition: 'rootCanal' }, // Endodontics
  { range: [6010, 6199], condition: 'implant' }, // Implant placement + components
  { range: [7111, 7250], condition: 'extraction' }, // Extractions
];

export const getChartCondition = (procedureCode, chartConditionOverride) => {
  if (chartConditionOverride) return chartConditionOverride;
  if (!procedureCode) return null;
  const num = parseInt(procedureCode.replace(/^D/i, ''), 10);
  if (isNaN(num)) return null;
  const match = PROCEDURE_CONDITION_MAP.find((m) => num >= m.range[0] && num <= m.range[1]);
  return match ? match.condition : null;
};

// Cache: procedure code → category color (populated from DB templates)
const procedureColorCache = {};

// Register procedure templates so custom codes get correct category colors
export const registerProcedureColors = (templates) => {
  if (!Array.isArray(templates)) return;
  templates.forEach((t) => {
    if (t.code && t.category) {
      procedureColorCache[t.code] = getCategoryColor(t.category);
    }
  });
};

export const getColorByProcedureCode = (code) => {
  if (!code || typeof code !== 'string' || code.length < 2) return '#64748b';
  // Check cache first (handles custom codes with correct category)
  if (procedureColorCache[code]) return procedureColorCache[code];
  // Fallback to CDT digit-based color for standard codes
  const digit = code[1]; // 'D1110' → '1'
  const colorMap = {
    0: '#3b82f6', // Diagnostic
    1: '#10b981', // Preventive
    2: '#f59e0b', // Restorative
    3: '#ef4444', // Endodontics
    4: '#8b5cf6', // Periodontics
    5: '#06b6d4', // Prosthodontics
    6: '#ec4899', // Implants
    7: '#f43f5e', // Oral Surgery
    8: '#14b8a6', // Orthodontics
    9: '#64748b', // Adjunctive General
  };
  return colorMap[digit] || '#64748b';
};

export default procedures;
