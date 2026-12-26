import { HistoricalMerchantRecord, AppSettings, DEFAULT_CUSTOM_FIELDS } from '../types';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  midValidationStrict: true,
  posMidPrefix: '2',
  soundBoxMidPrefix: '6',
  posOutletMidPrefix: '1',
  soundBoxOutletMidPrefix: '1',
  batteryLifespanMonths: 24,
  batteryWarningMonths: 21,
  batterySerialPrefix: '160525A',
  posSerialPrefix: 'WP5400PQ',
  soundBoxSerialPrefix: 'SB-',
  maxBranchReserveUnits: 15,
  minBranchReserveUnits: 1,
  autoAlertOnBatteryExpiry: true,
  requireStaffSignature: true,
  sessionTimeoutMinutes: 30,
  bankInstitutionName: 'Merchant Acquiring & POS Terminal Operations',
  slaStockDispatchHours: 24,
  slaMerchantInstallHours: 48,
  slaConfiguringMaxHours: 12,
  slaRmaReturnDays: 7,
  slaWarningThresholdPercent: 80,
  slaEnforceStrictBreachAlerts: true,
  customFields: DEFAULT_CUSTOM_FIELDS,
  customLogoUrl: '',
  customLogoTitle: 'In-Store Management Portal',
  customLogoSubtitle: 'Branch Operations Portal',
  phoneReviewScope: 'PHNOM_PENH',
  logoPresetId: 'quantum-sound',
};

export const INITIAL_HISTORICAL_MERCHANTS: HistoricalMerchantRecord[] = [];
