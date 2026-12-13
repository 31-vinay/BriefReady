const PROJECT_BANDS = [
  { pattern: /\b(e-?commerce|online store|shopping cart|checkout)\b/i, low: 80000, high: 180000 },
  { pattern: /\b(mobile|ios|android|native)\s+(app|application)\b/i, low: 150000, high: 300000 },
  { pattern: /\b(web app|web application|portal|dashboard|platform)\b/i, low: 90000, high: 190000 },
  { pattern: /\bwebsite\b/i, low: 40000, high: 90000 },
  { pattern: /\b(app|application)\b/i, low: 90000, high: 200000 },
];

const OPTIONAL_SCOPE = [
  { pattern: /\b(payment|payments|checkout|gateway)\b/i, label: 'Payment processing', low: 15000, high: 30000 },
  { pattern: /\b(booking|appointment|reservation)\b/i, label: 'Booking or reservations', low: 12000, high: 25000 },
  { pattern: /\b(authentication|login|user accounts|sign in)\b/i, label: 'User accounts and sign-in', low: 10000, high: 20000 },
  { pattern: /\b(integration|integrate|third.party|api)\b/i, label: 'External/API integration', low: 15000, high: 35000 },
];

const BUILD_COMPONENTS = [
  { label: 'Project planning & requirements', share: 0.1 },
  { label: 'UI/UX design', share: 0.15 },
  { label: 'Frontend development', share: 0.3 },
  { label: 'Backend & API development', share: 0.2 },
  { label: 'Database & security setup', share: 0.1 },
  { label: 'Testing & quality assurance', share: 0.1 },
  { label: 'Deployment & launch', share: 0.05 },
];

export function estimateProjectCost(analysis, brief) {
  const projectDescription = `${brief?.project_type || ''} ${brief?.objective || ''} ${(brief?.deliverables || []).join(' ')}`.trim();
  const projectBand = PROJECT_BANDS.find(({ pattern }) => pattern.test(projectDescription)) || {
    low: 35000,
    high: 80000,
  };
  const featureCount = Math.max(
    (brief?.features || []).filter((feature) => feature.trim()).length,
    (analysis?.requirements || []).filter((item) => item.category === 'feature' && item.status !== 'missing').length,
  );
  const extraFeatures = Math.max(0, featureCount - 3);
  const scopeText = `${projectDescription} ${(brief?.features || []).join(' ')} ${(analysis?.requirements || [])
    .filter((item) => item.status !== 'missing')
    .map((item) => item.label)
    .join(' ')}`;
  let allocatedLow = 0;
  let allocatedHigh = 0;
  const breakdown = BUILD_COMPONENTS.map((component, index) => {
    const isLast = index === BUILD_COMPONENTS.length - 1;
    const low = isLast ? projectBand.low - allocatedLow : Math.round(projectBand.low * component.share);
    const high = isLast ? projectBand.high - allocatedHigh : Math.round(projectBand.high * component.share);
    allocatedLow += low;
    allocatedHigh += high;
    return { label: component.label, low, high };
  });
  if (extraFeatures > 0) {
    breakdown.push({
      label: `Additional features (${extraFeatures})`,
      low: extraFeatures * 8000,
      high: extraFeatures * 15000,
    });
  }
  breakdown.push(...OPTIONAL_SCOPE
    .filter(({ pattern }) => pattern.test(scopeText))
    .map(({ label, low, high }) => ({ label, low, high })));

  return {
    low: breakdown.reduce((total, item) => total + item.low, 0),
    high: breakdown.reduce((total, item) => total + item.high, 0),
    breakdown,
  };
}

export function formatEstimateAmount(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}
