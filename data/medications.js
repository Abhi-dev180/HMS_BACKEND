// Master list of common clinical medications with standard dosages, forms, and instructions
const COMMON_MEDICATIONS = [
  {
    name: 'Paracetamol',
    brand: 'Dolo 650 / Calpol',
    form: 'Tablet',
    strength: '650mg',
    defaultFrequency: '1-0-1',
    defaultTiming: 'After Food',
    defaultDuration: '3-5 days',
    category: 'Analgesic / Antipyretic',
    instructions: 'Take for fever or mild-to-moderate body pain.'
  },
  {
    name: 'Amoxicillin + Clavulanic Acid',
    brand: 'Augmentin 625',
    form: 'Tablet',
    strength: '625mg',
    defaultFrequency: '1-0-1',
    defaultTiming: 'After Food',
    defaultDuration: '5-7 days',
    category: 'Antibiotic',
    instructions: 'Complete full course. Take after meals to avoid stomach upset.'
  },
  {
    name: 'Azithromycin',
    brand: 'Azee 500 / Azithral',
    form: 'Tablet',
    strength: '500mg',
    defaultFrequency: '1-0-0',
    defaultTiming: 'Before Food',
    defaultDuration: '3-5 days',
    category: 'Antibiotic (Macrolide)',
    instructions: 'Take 1 hour before or 2 hours after meals once daily.'
  },
  {
    name: 'Pantoprazole',
    brand: 'Pan 40 / Pantocid',
    form: 'Tablet',
    strength: '40mg',
    defaultFrequency: '1-0-0',
    defaultTiming: 'Before Food',
    defaultDuration: '7-14 days',
    category: 'Antacid / PPI',
    instructions: 'Take early morning on an empty stomach with plain water.'
  },
  {
    name: 'Omeprazole',
    brand: 'Omez 20',
    form: 'Capsule',
    strength: '20mg',
    defaultFrequency: '1-0-0',
    defaultTiming: 'Before Food',
    defaultDuration: '7-14 days',
    category: 'Antacid / PPI',
    instructions: 'Take 30 minutes before breakfast.'
  },
  {
    name: 'Cetirizine',
    brand: 'Cetzine 10 / Alerid',
    form: 'Tablet',
    strength: '10mg',
    defaultFrequency: '0-0-1',
    defaultTiming: 'After Food',
    defaultDuration: '5 days',
    category: 'Antihistamine',
    instructions: 'May cause mild drowsiness; preferable at bedtime.'
  },
  {
    name: 'Montelukast + Levocetirizine',
    brand: 'Montair LC',
    form: 'Tablet',
    strength: '10mg / 5mg',
    defaultFrequency: '0-0-1',
    defaultTiming: 'After Food',
    defaultDuration: '7-10 days',
    category: 'Anti-allergic / Bronchodilator',
    instructions: 'Take at night for allergic rhinitis or nighttime coughing.'
  },
  {
    name: 'Ibuprofen + Paracetamol',
    brand: 'Combiflam',
    form: 'Tablet',
    strength: '400mg / 325mg',
    defaultFrequency: '1-0-1',
    defaultTiming: 'After Food',
    defaultDuration: '3 days',
    category: 'NSAID / Pain Relief',
    instructions: 'Strictly after food. Avoid if having active stomach ulcer.'
  },
  {
    name: 'Metformin',
    brand: 'Glycomet 500',
    form: 'Tablet',
    strength: '500mg',
    defaultFrequency: '1-0-1',
    defaultTiming: 'With Food',
    defaultDuration: '30 days',
    category: 'Antidiabetic',
    instructions: 'Take with or immediately after meals.'
  },
  {
    name: 'Amlodipine',
    brand: 'Amlong 5',
    form: 'Tablet',
    strength: '5mg',
    defaultFrequency: '1-0-0',
    defaultTiming: 'After Food',
    defaultDuration: '30 days',
    category: 'Antihypertensive',
    instructions: 'Take regularly at the same time every morning.'
  },
  {
    name: 'Telmisartan',
    brand: 'Telma 40',
    form: 'Tablet',
    strength: '40mg',
    defaultFrequency: '1-0-0',
    defaultTiming: 'After Food',
    defaultDuration: '30 days',
    category: 'Antihypertensive',
    instructions: 'Maintain daily blood pressure log during treatment.'
  },
  {
    name: 'Atorvastatin',
    brand: 'Atorva 10 / Lipitor',
    form: 'Tablet',
    strength: '10mg',
    defaultFrequency: '0-0-1',
    defaultTiming: 'After Food',
    defaultDuration: '30 days',
    category: 'Lipid Lowering / Statin',
    instructions: 'Take after dinner at bedtime.'
  },
  {
    name: 'Oral Rehydration Salts (ORS)',
    brand: 'Electral',
    form: 'Powder / Sachet',
    strength: '21.8g Sachet',
    defaultFrequency: 'SOS',
    defaultTiming: 'With Food',
    defaultDuration: '3 days',
    category: 'Electrolyte Replenisher',
    instructions: 'Mix 1 sachet in 1 liter clean drinking water; sip frequently.'
  },
  {
    name: 'Ondansetron',
    brand: 'Emeset 4 / Zofran',
    form: 'Tablet',
    strength: '4mg',
    defaultFrequency: 'SOS',
    defaultTiming: 'Before Food',
    defaultDuration: '2-3 days',
    category: 'Antiemetic',
    instructions: 'Take 30 minutes before food for nausea or vomiting.'
  },
  {
    name: 'Dextromethorphan + Chlorpheniramine',
    brand: 'Ascoril D / Benadryl DR',
    form: 'Syrup',
    strength: '10ml',
    defaultFrequency: '1-1-1',
    defaultTiming: 'After Food',
    defaultDuration: '5 days',
    category: 'Cough Suppressant',
    instructions: 'Shake bottle well before use. Do not drink water immediately after.'
  },
  {
    name: 'Ciprofloxacin',
    brand: 'Cifran 500',
    form: 'Tablet',
    strength: '500mg',
    defaultFrequency: '1-0-1',
    defaultTiming: 'After Food',
    defaultDuration: '5-7 days',
    category: 'Fluoroquinolone Antibiotic',
    instructions: 'Drink plenty of water throughout the day.'
  },
  {
    name: 'Metronidazole',
    brand: 'Flagyl 400',
    form: 'Tablet',
    strength: '400mg',
    defaultFrequency: '1-0-1',
    defaultTiming: 'After Food',
    defaultDuration: '5 days',
    category: 'Antiprotozoal / Antibiotic',
    instructions: 'Avoid alcohol completely during course of treatment.'
  },
  {
    name: 'Vitamin D3 (Cholecalciferol)',
    brand: 'Calcirol 60K',
    form: 'Sachet / Capsule',
    strength: '60,000 IU',
    defaultFrequency: 'Once Weekly',
    defaultTiming: 'After Food',
    defaultDuration: '8 weeks',
    category: 'Vitamin Supplement',
    instructions: 'Take once weekly dissolved in warm milk after meal.'
  },
  {
    name: 'Multivitamin with Zinc',
    brand: 'Becadexamin / Supradyn',
    form: 'Capsule',
    strength: 'Standard',
    defaultFrequency: '1-0-0',
    defaultTiming: 'After Food',
    defaultDuration: '30 days',
    category: 'Nutritional Supplement',
    instructions: 'Take once daily in morning with water.'
  }
];

module.exports = {
  COMMON_MEDICATIONS
};
