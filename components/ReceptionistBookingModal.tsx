import React, { useState, useMemo, useEffect } from 'react';
import { 
    X, Check, Car, User, Phone, Mail, MapPin, Calendar, Clock, 
    Sparkles, ShieldCheck, ChevronRight, ChevronLeft, ChevronDown, Plus, Copy, 
    CheckCircle2, AlertTriangle, ArrowRight, DollarSign, Wrench, 
    Volume2, CheckSquare, Square, Layers, Info, Headphones, UserPlus, Search,
    CheckCircle, MessageSquare, Bell, FileText, Gauge, CalendarCheck, AlertCircle, RefreshCw, Eye, Send,
    Settings, Trash2, RotateCcw, Zap
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useData } from '../core/state/DataContext';
import { useApp } from '../core/state/AppContext';
import { Customer, Vehicle, ServicePackage, Job, Estimate, EstimateLineItem, TaxRate, JobSegment } from '../types';
import { formatDate, getTodayISOString, getFutureDateISOString, dateStringToDate, addDays, splitJobIntoSegments, findNextAvailableDate, formatReadableDate } from '../core/utils/dateUtils';
import { getMotTesterAvailabilityForDate, MotTesterDayAvailability } from '../core/utils/motAvailabilityUtils';
import { formatCurrency, formatTitleCase } from '../utils/formatUtils';
import { generateEstimateNumber, generateJobId } from '../core/utils/numberGenerators';
import { generateCustomerId, getCustomerDisplayName } from '../core/utils/customerUtils';
import { lookupVehicleByVRM } from '../services/vehicleLookupService';
import { lookupAddressByPostcode, AddressDetails } from '../services/postcodeLookupService';
import { getScoredServicePackages } from '../utils/servicePackageScoring';
import { CAPACITY_THRESHOLD_WARNING } from '../constants';
import { sendOutboundEmail } from '../core/services/emailService';
import { generateEstimateBookingEmailHtml } from '../utils/estimateBookingEmailTemplate';
import { 
    getBookingAssistantConfig, 
    saveBookingAssistantConfig,
    interpolateScript, 
    resolveBookingConfigForEntity,
    BookingAssistantConfig, 
    DEFAULT_BOOKING_ASSISTANT_CONFIG, 
    BookingScriptAddon,
    BookingQuickRequirement
} from '../core/services/bookingAssistantConfigService';

export interface ReceptionistBookingModalProps {
    isOpen: boolean;
    onClose: () => void;
    initialMode?: 'receptionist' | 'online';
    initialDate?: string | null;
    onJobCreate?: (jobData: Job, estimateData?: Estimate) => void;
    onVehicleAndJobCreate?: (customer: Customer, vehicle: Vehicle, jobData: Job, estimateData?: Estimate) => void;
    onEstimateCreate?: (estimateData: Estimate) => void;
    onVehicleAndEstimateCreate?: (customer: Customer, vehicle: Vehicle, estimateData: Estimate) => void;
}

interface BundleAddon {
    id: string;
    name: string;
    description: string;
    standalonePrice: number;
    bundledPrice: number;
    laborHours: number;
    isLabor: boolean;
    reason: string;
    script: string;
    recommendedIf?: (age: number, mileage: number, fuelType?: string) => boolean;
}

const BUNDLE_ADDONS: BundleAddon[] = [
    {
        id: 'brake-fluid',
        name: 'Brake Fluid System Flush',
        description: 'Complete high-temp DOT4 fluid pressure flush & bleed',
        standalonePrice: 95.00,
        bundledPrice: 75.00,
        laborHours: 0.8,
        isLabor: true,
        reason: 'Wheels & undertrays are already removed during service, saving 20% in labor time.',
        script: 'We normally charge £95 for a standalone Brake Fluid Change, but if we do it today alongside your service, we can bundle it together for just £75 because the wheels are already off.',
        recommendedIf: (age) => age >= 2,
    },
    {
        id: 'mot-test',
        name: 'Official DVSA MOT Test (Class 4)',
        description: 'Official annual safety, roadworthiness & emissions inspection',
        standalonePrice: 54.85,
        bundledPrice: 45.00,
        laborHours: 1.0,
        isLabor: true,
        reason: 'Combining MOT with servicing minimizes vehicle downtime and diagnostic prep.',
        script: 'Would you like us to carry out the MOT at the same time? We can bundle the MOT inspection alongside your service today for only £45.',
        recommendedIf: (age) => age >= 3,
    },
    {
        id: 'air-con-regas',
        name: 'Air Con Anti-Bacterial Sanitisation & Regas',
        description: 'Deep cabin evaporator sanitise, gas top-up & refrigerant pressure test',
        standalonePrice: 99.00,
        bundledPrice: 79.00,
        laborHours: 0.6,
        isLabor: true,
        reason: 'Protects compressor health and eliminates cabin odours while pollen filter is changed.',
        script: 'We also recommend our Air Conditioning deep cleanse and regas. It is normally £99, but we can do it alongside your cabin filter service for just £79.',
        recommendedIf: (age) => age >= 2,
    },
    {
        id: 'coolant-flush',
        name: 'Engine Coolant & Antifreeze Flush',
        description: 'Full cooling system drain, reverse flush & long-life OAT coolant renewal',
        standalonePrice: 89.00,
        bundledPrice: 69.00,
        laborHours: 0.8,
        isLabor: true,
        reason: 'Engine is already up to operating temp on the ramp; saves setup time.',
        script: 'Coolant corrosion inhibitors break down every 3 to 4 years. We can flush and renew your long-life antifreeze today for just £69 instead of £89.',
        recommendedIf: (age) => age >= 4,
    },
    {
        id: 'wiper-blades',
        name: 'Bosch Aerotwin Wiper Blades (Front Pair)',
        description: 'Premium OEM silicone wipers fitted and washer jets recalibrated',
        standalonePrice: 45.00,
        bundledPrice: 35.00,
        laborHours: 0.1,
        isLabor: false,
        reason: 'Fitted free of labor charges when combined with scheduled service.',
        script: 'We can fit a brand-new set of Bosch Aerotwin front wiper blades today for just £35 all-in with zero fitting charge.',
        recommendedIf: (age) => age >= 1,
    }
];

export const ReceptionistBookingModal: React.FC<ReceptionistBookingModalProps> = ({
    isOpen,
    onClose,
    initialMode = 'receptionist',
    initialDate = null,
    onJobCreate,
    onVehicleAndJobCreate,
    onEstimateCreate,
    onVehicleAndEstimateCreate
}) => {
    const { customers, vehicles, servicePackages, jobs, estimates, businessEntities, taxRates, absenceRequests, engineers } = useData();
    const { selectedEntityId, currentUser, users } = useApp();
    const [activeBookingEntityId, setActiveBookingEntityId] = useState<string>(selectedEntityId || '');

    useEffect(() => {
        if (isOpen) {
            setActiveBookingEntityId(selectedEntityId || '');
        }
    }, [isOpen, selectedEntityId]);

    const selectedEntity = useMemo(() => 
        businessEntities.find(e => e.id === activeBookingEntityId) ||
        businessEntities.find(e => e.id === selectedEntityId) ||
        businessEntities[0] ||
        { id: 'default', name: 'Brookspeed', shortCode: 'BRK', laborRate: 95, dailyCapacityHours: 40 },
        [businessEntities, activeBookingEntityId, selectedEntityId]
    );

    const resolvedEntityLogoUrl = useMemo(() => {
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://intelligent-scheduling-v801.web.app';
        const raw = (selectedEntity as any).logoUrl || '/logo.png';
        if (raw.startsWith('http')) return raw;
        if (raw.startsWith('/')) return `${origin}${raw}`;
        return `${origin}/${raw}`;
    }, [selectedEntity]);

    const standardTaxRateObj = useMemo(() => 
        taxRates.find(t => t.code === 'T1') || taxRates.find(t => t.id === 'tax_2') || taxRates[0],
        [taxRates]
    );
    const standardTaxRateId = standardTaxRateObj?.id || 'tax_2';
    const standardTaxRate = standardTaxRateObj?.rate ?? 20;

    // Navigation & Mode
    const [mode, setMode] = useState<'receptionist' | 'online'>((initialMode as 'receptionist' | 'online') || 'receptionist');
    const [isSimplifiedMode, setIsSimplifiedMode] = useState<boolean>(() => {
        try {
            return localStorage.getItem('brooks_booking_simplified_mode') === 'true';
        } catch {
            return false;
        }
    });
    const toggleSimplifiedMode = () => {
        setIsSimplifiedMode(prev => {
            const next = !prev;
            try { localStorage.setItem('brooks_booking_simplified_mode', String(next)); } catch {}
            return next;
        });
    };
    const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);

    // Step 1: Customer & Vehicle State
    const [clientType, setClientType] = useState<'existing' | 'new'>('existing');
    const [customerSearch, setCustomerSearch] = useState('');
    const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
    const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);

    // New Client fields
    const [newTitle, setNewTitle] = useState('Mr');
    const [newForename, setNewForename] = useState('');
    const [newSurname, setNewSurname] = useState('');
    const [newPhone, setNewPhone] = useState('');
    const [newMobile, setNewMobile] = useState('');
    const [newEmail, setNewEmail] = useState('');
    const [newPostcode, setNewPostcode] = useState('');
    const [newAddressLine1, setNewAddressLine1] = useState('');
    const [newCity, setNewCity] = useState('');
    const [addressOptions, setAddressOptions] = useState<AddressDetails[]>([]);
    const [isPostcodeLoading, setIsPostcodeLoading] = useState(false);

    // GDPR & Communication Preferences State
    const [serviceReminderConsent, setServiceReminderConsent] = useState(true);
    const [marketingConsent, setMarketingConsent] = useState(false);
    const [declinedCommunication, setDeclinedCommunication] = useState(false);
    const [communicationPreference, setCommunicationPreference] = useState<'Email' | 'SMS' | 'WhatsApp' | 'Phone' | 'None'>('Email');

    // Vehicle fields (New or Lookup)
    const [vrmInput, setVrmInput] = useState('');
    const [isVrmLoading, setIsVrmLoading] = useState(false);
    const [vrmLookupError, setVrmLookupError] = useState('');
    const [vrmMatchMessage, setVrmMatchMessage] = useState<{ type: 'existing' | 'dvla'; title: string; text: string } | null>(null);
    const [vehicleDetails, setVehicleDetails] = useState<Partial<Vehicle>>({});
    const [currentMileage, setCurrentMileage] = useState<number>(36000);

    // Step 2: Service Matching & Real DMS Database State
    const [serviceSourceTab, setServiceSourceTab] = useState<'matched' | 'all-dms' | 'custom'>('matched');
    const [selectedPackageIds, setSelectedPackageIds] = useState<string[]>([]);
    const selectedPackageId = selectedPackageIds[0] || '';
    const setSelectedPackageId = (id: string | null) => setSelectedPackageIds(id ? [id] : []);
    const togglePackageSelection = (id: string) => {
        setIsCustomManualPackage(false);
        setSelectedPackageIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    };
    const [packageSearchTerm, setPackageSearchTerm] = useState('');
    const [tierFilter, setTierFilter] = useState<'all' | 'bronze' | 'silver' | 'gold' | 'minor' | 'major'>('all');
    const [showOtherMakePackages, setShowOtherMakePackages] = useState(false);
    const [filterCompatibleOnly, setFilterCompatibleOnly] = useState<boolean>(true);
    const [customManualName, setCustomManualName] = useState<string>('');
    const [customManualPrice, setCustomManualPrice] = useState<number>(250);
    const [customManualHours, setCustomManualHours] = useState<number>(2.0);
    const [isCustomManualPackage, setIsCustomManualPackage] = useState<boolean>(false);

    // Step 3: Bundle & Upsell State
    const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
    const [appliedPackageSavings, setAppliedPackageSavings] = useState<number>(0);
    const [includedOtherEntityIds, setIncludedOtherEntityIds] = useState<string[]>([]);

    // Step 4: Scheduler & Capacity State
    const [bookingDate, setBookingDate] = useState<string>(() => {
        if (initialDate) return initialDate;
        const d = new Date();
        d.setDate(d.getDate() + 1);
        return formatDate(d);
    });
    const [calendarDisplayMonth, setCalendarDisplayMonth] = useState<Date>(() => dateStringToDate(initialDate || getTodayISOString()));

    useEffect(() => {
        if (isOpen && initialDate) {
            setBookingDate(initialDate);
            setCalendarDisplayMonth(dateStringToDate(initialDate));
        }
    }, [isOpen, initialDate]);
    const [allowOverbooking, setAllowOverbooking] = useState(false);
    const [clientRequirement, setClientRequirement] = useState('');
    const [bookingNotes, setBookingNotes] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [copiedScript, setCopiedScript] = useState<string | null>(null);

    // Managed Data Configuration (Scripts, Bundles, Email Templates)
    const [scriptConfig, setScriptConfig] = useState<BookingAssistantConfig>(DEFAULT_BOOKING_ASSISTANT_CONFIG);
    const [sendEmailConfirmation, setSendEmailConfirmation] = useState<boolean>(true);
    const [customerConfirmationEmail, setCustomerConfirmationEmail] = useState<string>('');
    const [showEmailPreview, setShowEmailPreview] = useState<boolean>(false);
    const [isSendingDirectEmail, setIsSendingDirectEmail] = useState<boolean>(false);
    const [isConfiguringQuickReqs, setIsConfiguringQuickReqs] = useState<boolean>(false);
    const [newQuickReqLabel, setNewQuickReqLabel] = useState<string>('');
    const [newQuickReqTag, setNewQuickReqTag] = useState<string>('');
    const [isSavingQuickReqs, setIsSavingQuickReqs] = useState<boolean>(false);

    const effectiveConfig = useMemo(
        () => resolveBookingConfigForEntity(scriptConfig, selectedEntity),
        [scriptConfig, selectedEntity]
    );

    const activeQuickRequirements = useMemo(() => {
        return effectiveConfig.quickRequirements && effectiveConfig.quickRequirements.length > 0
            ? effectiveConfig.quickRequirements
            : DEFAULT_BOOKING_ASSISTANT_CONFIG.quickRequirements;
    }, [effectiveConfig.quickRequirements]);

    const persistQuickRequirements = async (nextList: BookingQuickRequirement[], successMsg: string) => {
        setIsSavingQuickReqs(true);
        try {
            const nextConfig: BookingAssistantConfig = {
                ...scriptConfig,
                quickRequirements: nextList
            };
            await saveBookingAssistantConfig(nextConfig);
            setScriptConfig(nextConfig);
            toast.success(successMsg);
        } catch (err) {
            console.error('Failed to save quick requirements:', err);
            toast.error('Failed to save quick requirements list.');
        } finally {
            setIsSavingQuickReqs(false);
        }
    };

    const handleAddQuickRequirement = async () => {
        const label = newQuickReqLabel.trim();
        const tag = (newQuickReqTag.trim() || label).trim();
        if (!label) {
            toast.warn('Enter a button label (or select a service package).');
            return;
        }
        if (activeQuickRequirements.some(q => q.tag.toLowerCase() === tag.toLowerCase())) {
            toast.warn('That requirement tag is already in the list.');
            return;
        }
        const nextList: BookingQuickRequirement[] = [
            ...activeQuickRequirements,
            { id: `qr_${Date.now()}`, label, tag }
        ];
        await persistQuickRequirements(nextList, 'Added to Quick Select list');
        setNewQuickReqLabel('');
        setNewQuickReqTag('');
    };

    const handleRemoveQuickRequirement = async (id: string) => {
        const nextList = activeQuickRequirements.filter(q => q.id !== id);
        if (nextList.length === 0) {
            toast.warn('Keep at least one quick requirement or use Restore Defaults.');
            return;
        }
        await persistQuickRequirements(nextList, 'Removed from Quick Select list');
    };

    const handleRestoreDefaultQuickRequirements = async () => {
        await persistQuickRequirements(
            DEFAULT_BOOKING_ASSISTANT_CONFIG.quickRequirements,
            'Restored default Quick Select list'
        );
    };

    // Reset when modal opens
    useEffect(() => {
        if (isOpen) {
            setMode((initialMode as 'receptionist' | 'online') || 'receptionist');
            setCurrentStep(1);
            setClientType('existing');
            setCustomerSearch('');
            setSelectedCustomer(null);
            setSelectedVehicle(null);
            setVrmInput('');
            setVehicleDetails({});
            setClientRequirement('');
            setSelectedPackageId('');
            setIsCustomManualPackage(false);
            setCustomManualName('');
            setSelectedAddonIds([]);
            setAppliedPackageSavings(0);
            setIncludedOtherEntityIds([]);
            setVrmLookupError('');
            setVrmMatchMessage(null);
            setServiceReminderConsent(true);
            setMarketingConsent(false);
            setDeclinedCommunication(false);
            setCommunicationPreference('Email');
            setShowEmailPreview(false);

            // Fetch live managed data configuration
            getBookingAssistantConfig().then(cfg => {
                setScriptConfig(cfg);
                setSendEmailConfirmation(cfg.emailConfirmation?.autoSendDefault ?? true);
            }).catch(err => {
                console.error('Error fetching booking assistant config:', err);
            });
        }
    }, [isOpen, initialMode]);

    // Synchronize customer email for confirmation sending
    useEffect(() => {
        if (selectedCustomer?.email) {
            setCustomerConfirmationEmail(selectedCustomer.email);
        } else if (newEmail) {
            setCustomerConfirmationEmail(newEmail);
        }
    }, [selectedCustomer, newEmail]);

    // Computed customer search matches
    const customerSearchResults = useMemo(() => {
        if (!customerSearch.trim() || customerSearch.length < 2) return [];
        const term = customerSearch.toLowerCase();
        return customers.filter(c => {
            const name = `${c.forename || ''} ${c.surname || ''}`.toLowerCase();
            const phone = (c.phone || c.mobile || '').toLowerCase();
            const email = (c.email || '').toLowerCase();
            return name.includes(term) || phone.includes(term) || email.includes(term);
        }).slice(0, 6);
    }, [customerSearch, customers]);

    // Computed vehicles for selected customer
    const customerVehicles = useMemo(() => {
        if (!selectedCustomer) return [];
        return vehicles.filter(v => v.customerId === selectedCustomer.id);
    }, [selectedCustomer, vehicles]);

    // Active vehicle representation
    const activeVehicle = useMemo(() => {
        if (clientType === 'existing' && selectedVehicle) {
            return selectedVehicle;
        }
        return {
            ...vehicleDetails,
            registration: vrmInput.toUpperCase().replace(/\s/g, ''),
            mileage: currentMileage
        } as Partial<Vehicle>;
    }, [clientType, selectedVehicle, vehicleDetails, vrmInput, currentMileage]);

    // Vehicle age calculation
    const vehicleAge = useMemo(() => {
        const year = activeVehicle?.year || (activeVehicle?.manufactureDate ? new Date(activeVehicle.manufactureDate).getFullYear() : null);
        if (!year) return 3;
        const currentYear = new Date().getFullYear();
        return Math.max(0, currentYear - year);
    }, [activeVehicle]);

    // Quick fuel type switcher/override helper
    const handleFuelTypeOverride = (newFuel: string) => {
        if (!newFuel) return;
        setVehicleDetails(prev => ({ ...prev, fuelType: newFuel }));
        if (selectedVehicle) {
            setSelectedVehicle(prev => prev ? ({ ...prev, fuelType: newFuel }) : null);
        }
        toast.success(`Vehicle fuel type set to: ${newFuel}`);
    };

    // REVERSE LOOKUP: REGISTRATION -> VEHICLE -> CLIENT DETAILS (Supports forceDvla for live refresh)
    const handleVrmLookup = async (vrmToLookup?: string, forceDvla: boolean = false) => {
        const rawVrm = (vrmToLookup || vrmInput).trim().toUpperCase();
        const vrm = rawVrm.replace(/\s/g, '');
        if (!vrm) {
            toast.error('Please enter a vehicle registration.');
            return;
        }
        setIsVrmLoading(true);
        setVrmLookupError('');
        setVrmMatchMessage(null);
        // Reset previous package selection so new vehicle gets accurate matching
        setSelectedPackageId(null);
        setIsCustomManualPackage(false);

        try {
            // 1. CHECK IF VEHICLE ALREADY EXISTS IN SYSTEM (Unless forceDvla is explicitly requested)
            const existingVeh = vehicles.find(v => v.registration?.toUpperCase().replace(/\s/g, '') === vrm);

            if (existingVeh && !forceDvla) {
                setSelectedVehicle(existingVeh);
                setVehicleDetails(existingVeh);
                setVrmInput(existingVeh.registration);
                if (existingVeh.mileage) setCurrentMileage(existingVeh.mileage);

                // Pull through the linked customer record
                const linkedCustomer = customers.find(c => c.id === existingVeh.customerId);
                if (linkedCustomer) {
                    setSelectedCustomer(linkedCustomer);
                    setClientType('existing');
                    setCustomerSearch(getCustomerDisplayName(linkedCustomer));

                    // Pre-fill existing GDPR preferences
                    setServiceReminderConsent(linkedCustomer.serviceReminderConsent ?? true);
                    setMarketingConsent(linkedCustomer.marketingConsent ?? false);
                    setDeclinedCommunication(linkedCustomer.declinedCommunication ?? false);
                    setCommunicationPreference((linkedCustomer.communicationPreference as any) || 'Email');

                    setVrmMatchMessage({
                        type: 'existing',
                        title: 'Existing Vehicle & Client Record Found',
                        text: `Vehicle ${existingVeh.registration} (${existingVeh.make} ${existingVeh.model}${existingVeh.fuelType ? ` • ${existingVeh.fuelType}` : ''}) is registered to ${getCustomerDisplayName(linkedCustomer)}. Client details loaded below.`
                    });
                    toast.success(`Matched record: ${getCustomerDisplayName(linkedCustomer)} (${existingVeh.registration})`);
                    return;
                } else {
                    setVrmMatchMessage({
                        type: 'existing',
                        title: 'Existing Vehicle Found in System',
                        text: `Vehicle ${existingVeh.registration} (${existingVeh.make} ${existingVeh.model}${existingVeh.fuelType ? ` • ${existingVeh.fuelType}` : ''}) is currently in your system.`
                    });
                    return;
                }
            }

            // 2. PERFORM UK DVLA LOOKUP (Live UKVD / DVLA verification)
            const lookup = await lookupVehicleByVRM(vrm, true);
            setVehicleDetails(prev => ({
                ...prev,
                ...lookup,
                fuelType: lookup.fuelType || prev.fuelType || ''
            }));
            setVrmInput(vrm);

            if (existingVeh && forceDvla) {
                // Updating existing vehicle record with live DVLA verified data
                setSelectedVehicle(prev => prev ? ({ ...prev, ...lookup, fuelType: lookup.fuelType || prev.fuelType || '' }) : null);
                setVrmMatchMessage({
                    type: 'dvla',
                    title: 'Live DVLA Verified Details Refreshed',
                    text: `Official DVLA data refreshed for ${lookup.make} ${lookup.model} (${lookup.year || 'N/A'}${lookup.cc ? `, ${(lookup.cc / 1000).toFixed(1)}L` : ''}${lookup.fuelType ? ` • ${lookup.fuelType}` : ''}).`
                });
                toast.success(`DVLA Refresh: ${lookup.make} ${lookup.model} (${lookup.fuelType || 'Verified'})`);
            } else {
                setClientType('new');
                setSelectedCustomer(null);
                setSelectedVehicle(null);
                setVrmMatchMessage({
                    type: 'dvla',
                    title: 'New Vehicle (DVLA Lookup Verified)',
                    text: `${lookup.make} ${lookup.model} (${lookup.year || 'N/A'}${lookup.cc ? `, ${(lookup.cc / 1000).toFixed(1)}L` : ''}${lookup.fuelType ? ` • ${lookup.fuelType}` : ''}) verified via live DVLA lookup. Please enter customer details & GDPR consent below.`
                });
                toast.success(`DVLA Match: ${lookup.make} ${lookup.model} (${lookup.year || 'N/A'}${lookup.fuelType ? ` • ${lookup.fuelType}` : ''})`);
            }

        } catch (err: any) {
            console.error('VRM Lookup failed:', err);
            setVrmLookupError('Vehicle lookup failed or registration not found. You can enter details manually.');
        } finally {
            setIsVrmLoading(false);
        }
    };

    // Handle Postcode Lookup
    const handlePostcodeLookup = async () => {
        const pc = newPostcode.trim();
        if (!pc) return;
        setIsPostcodeLoading(true);
        try {
            const results = await lookupAddressByPostcode(pc);
            setAddressOptions(results);
            if (results.length === 1) {
                setNewAddressLine1(results[0].street || results[0].summaryAddress);
                setNewCity(results[0].postTown || '');
            } else if (results.length > 1) {
                toast.info(`Found ${results.length} addresses. Please select from the dropdown.`);
            }
        } catch (err: any) {
            console.error('Postcode lookup failed:', err);
            toast.error('Postcode lookup failed. Please enter the address manually.');
        } finally {
            setIsPostcodeLoading(false);
        }
    };

    // Copy to clipboard helper for receptionist scripts
    const handleCopyScript = (text: string, id: string) => {
        navigator.clipboard.writeText(text);
        setCopiedScript(id);
        toast.success('Script copied to clipboard!');
        setTimeout(() => setCopiedScript(null), 2500);
    };

    // Handle GDPR checkbox toggles
    const handleConsentToggle = (field: 'serviceReminder' | 'marketing' | 'declined') => {
        if (field === 'declined') {
            const next = !declinedCommunication;
            setDeclinedCommunication(next);
            if (next) {
                setMarketingConsent(false);
                setServiceReminderConsent(false);
            }
        } else if (field === 'marketing') {
            const next = !marketingConsent;
            setMarketingConsent(next);
            if (next) setDeclinedCommunication(false);
        } else if (field === 'serviceReminder') {
            const next = !serviceReminderConsent;
            setServiceReminderConsent(next);
            if (next) setDeclinedCommunication(false);
        }
    };

    // =========================================================================
    // 1. DMS SERVICE PACKAGE MATCHING ENGINE (Strict Vehicle Compatibility)
    // =========================================================================
    const isV8 = useMemo(() => {
        const str = `${activeVehicle?.make || ''} ${activeVehicle?.model || ''}`.toLowerCase();
        const cc = activeVehicle?.cc ? Number(activeVehicle.cc) : 0;
        return /v8|8\s*cyl|4\.4|5\.0/i.test(str) || cc >= 3800;
    }, [activeVehicle]);

    // Strict package compatibility helper: ensures an Audi package is NEVER matched to a Land Rover, Porsche, etc.
    const isPackageCompatible = useMemo(() => {
        const clean = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const vMake = clean(activeVehicle?.make || '');
        const isLandRoverRangeRover = vMake.includes('landrover') || vMake.includes('rangerover');

        const KNOWN_MAKES = [
            'audi', 'porsche', 'bmw', 'mercedes', 'ferrari', 'lamborghini', 
            'mclaren', 'bentley', 'aston', 'landrover', 'rangerover', 'jaguar', 
            'volkswagen', 'vw', 'volvo', 'ford', 'toyota', 'honda', 'nissan', 'peugeot', 'renault'
        ];

        return (pkg: ServicePackage): boolean => {
            if (!vMake) return true;
            const pMake = clean(pkg.applicableMake || '');
            const pName = (pkg.name || '').toLowerCase();

            // 1. If package has applicableMake explicitly set
            if (pMake && pMake !== 'all' && pMake !== 'generic') {
                const makeMatches = vMake.includes(pMake) || pMake.includes(vMake);
                const lrMatches = isLandRoverRangeRover && (pMake.includes('landrover') || pMake.includes('rangerover'));
                if (!makeMatches && !lrMatches) {
                    return false; // Explicitly different manufacturer
                }
            }

            // 2. If package name explicitly mentions another manufacturer
            for (const makeName of KNOWN_MAKES) {
                const isCurrentMake = vMake.includes(makeName) || (isLandRoverRangeRover && (makeName === 'landrover' || makeName === 'rangerover'));
                if (!isCurrentMake && pName.includes(makeName)) {
                    return false; // Package explicitly mentions another car brand
                }
            }

            return true;
        };
    }, [activeVehicle]);
    // =========================================================================
    // Entity-scoped package visibility:
    // By default show only packages for the active business entity (+ universal/unassigned packages),
    // plus any additional entities the advisor explicitly toggled in on Step 2.
    const entityVisiblePackages = useMemo(() => {
        const includedSet = new Set(includedOtherEntityIds);
        const selectedSet = new Set(selectedPackageIds);
        return (servicePackages || []).filter(pkg => {
            if (selectedSet.has(pkg.id)) return true;
            if (pkg.isActive === false) return false;
            if (!pkg.entityId || pkg.entityId === 'all') return true;
            if (pkg.entityId === selectedEntity.id) return true;
            return includedSet.has(pkg.entityId);
        });
    }, [servicePackages, selectedEntity.id, includedOtherEntityIds, selectedPackageIds]);

    const scoredPackages = useMemo(() => {
        return getScoredServicePackages(entityVisiblePackages, activeVehicle, clientRequirement);
    }, [entityVisiblePackages, activeVehicle, clientRequirement]);

    // Map package ID to its calculated relevance score
    const scoreMap = useMemo(() => {
        const map = new Map<string, number>();
        scoredPackages.forEach(sp => map.set(sp.pkg.id, sp.score));
        return map;
    }, [scoredPackages]);

    // Categorize actual real packages from servicePackages in database using graded scoring
    const { 
        exactMatchedPackages, 
        modelMatchedPackages, 
        otherMakePackages, 
        makeMatchedPackages, 
        universalPackages, 
        allCompatiblePackages 
    } = useMemo(() => {
        const exact: ServicePackage[] = [];
        const model: ServicePackage[] = [];
        const otherMakeGraded: ServicePackage[] = [];
        const makeAll: ServicePackage[] = [];
        const universalGraded: ServicePackage[] = [];
        const compatibleAll: ServicePackage[] = [];

        scoredPackages.forEach(sp => {
            if (sp.grade === 'exact') {
                exact.push(sp.pkg);
                makeAll.push(sp.pkg);
                compatibleAll.push(sp.pkg);
            } else if (sp.grade === 'model') {
                model.push(sp.pkg);
                makeAll.push(sp.pkg);
                compatibleAll.push(sp.pkg);
            } else if (sp.grade === 'make') {
                otherMakeGraded.push(sp.pkg);
                makeAll.push(sp.pkg);
                compatibleAll.push(sp.pkg);
            } else if (sp.grade === 'generic') {
                universalGraded.push(sp.pkg);
                compatibleAll.push(sp.pkg);
            }
        });

        return {
            exactMatchedPackages: exact,
            modelMatchedPackages: model,
            otherMakePackages: otherMakeGraded,
            makeMatchedPackages: makeAll,
            universalPackages: universalGraded,
            allCompatiblePackages: compatibleAll
        };
    }, [scoredPackages]);

    // Active selected packages from real database (supports multiple packages on Step 2)
    const selectedPackages = useMemo(() => {
        return (servicePackages || []).filter(p => selectedPackageIds.includes(p.id));
    }, [servicePackages, selectedPackageIds]);
    const selectedPackage = selectedPackages[0] || null;

    // Auto-select top matching database package based on vehicle & client requirement narrative
    useEffect(() => {
        const hasVehicle = !!(activeVehicle?.registration || selectedVehicle?.id || vrmInput.trim());
        // Do not auto-select if no vehicle is identified yet on Step 1
        if (!hasVehicle && currentStep === 1) {
            if (selectedPackageId) setSelectedPackageId(null);
            return;
        }

        if (!isCustomManualPackage) {
            const topMatch = allCompatiblePackages[0];
            if (!selectedPackageId && topMatch) {
                setSelectedPackageId(topMatch.id);
            } else if (selectedPackageId && topMatch && (scoreMap.get(topMatch.id) || 0) >= 10 && (scoreMap.get(selectedPackageId) || 0) < 5) {
                // If user entered a specific requirement (like "minor service"), switch to highest match
                setSelectedPackageId(topMatch.id);
            }
        }
    }, [activeVehicle?.registration, selectedVehicle?.id, vrmInput, currentStep, allCompatiblePackages, selectedPackageId, isCustomManualPackage, scoreMap]);

    // When vehicle changes and selected package is no longer compatible, clear it so fresh match is selected
    useEffect(() => {
        if (selectedPackage && !isPackageCompatible(selectedPackage)) {
            setSelectedPackageId(null);
        }
    }, [activeVehicle, selectedPackage, isPackageCompatible]);

    const extractLaborHours = (pkg?: ServicePackage | null, fallback: number = 1.5) => {
        if (!pkg?.costItems || pkg.costItems.length === 0) return fallback;
        const laborSum = pkg.costItems
            .filter(item => item.isLabor || item.type === 'labor' || item.partNumber === 'LABOUR' || /labour|labor/i.test(item.description || ''))
            .reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);
        return laborSum > 0 ? laborSum : fallback;
    };

    const extractHighlights = (pkg?: ServicePackage | null, fallback: string[] = []): string[] => {
        if (!pkg?.costItems || pkg.costItems.length === 0) {
            if (pkg?.description) return [pkg.description];
            return fallback;
        }
        return pkg.costItems.slice(0, 6).map(item => {
            const qtyStr = item.quantity && item.quantity > 1 ? `${item.quantity}x ` : '';
            return `${qtyStr}${item.description || item.partNumber || 'Service Item'}`;
        });
    };

    // Active selected tier or custom DMS package
    const currentTierData = useMemo(() => {
        if (isCustomManualPackage) {
            return {
                id: 'custom-manual',
                name: customManualName.trim() || `${activeVehicle.make || 'Vehicle'} Custom Service`,
                subtitle: 'Manual Quote',
                priceGross: customManualPrice || 0,
                hours: customManualHours || 1.5,
                tag: 'Custom Service Quote',
                tagColor: 'bg-purple-100 text-purple-950 border-purple-400 font-bold',
                isDmsPackage: false,
                dmsPackage: null,
                highlights: ['Agreed bespoke workshop items with customer']
            };
        }

        if (selectedPackages.length > 0) {
            return {
                id: selectedPackages.map(p => p.id).join('+'),
                name: selectedPackages.map(p => p.name).join(' + '),
                subtitle: selectedPackages.length > 1
                    ? `${selectedPackages.length} Service Packages Selected`
                    : (selectedPackages[0].description || `Database Package #${selectedPackages[0].id}`),
                priceGross: selectedPackages.reduce((sum, p) => sum + (p.totalPrice || 0), 0),
                hours: selectedPackages.reduce((sum, p) => sum + extractLaborHours(p, 1.5), 0),
                tag: selectedPackages.length > 1 ? `${selectedPackages.length} DMS Packages` : 'DMS Package',
                tagColor: 'bg-emerald-100 text-emerald-950 border-emerald-400 font-bold',
                isDmsPackage: true,
                dmsPackage: selectedPackages[0],
                dmsPackages: selectedPackages,
                highlights: selectedPackages.flatMap(p => extractHighlights(p, [p.description || 'Full Workshop Service Package']))
            };
        }

        return {
            id: 'none',
            name: 'No Package Selected',
            subtitle: 'Please select an available package from your workshop database',
            priceGross: 0,
            hours: 0,
            tag: 'None Selected',
            tagColor: 'bg-slate-100 text-slate-500',
            isDmsPackage: false,
            dmsPackage: null,
            dmsPackages: [] as ServicePackage[],
            highlights: []
        };
    }, [isCustomManualPackage, customManualName, customManualPrice, customManualHours, selectedPackages, activeVehicle]);

    const availableUpsellBundles = useMemo(() => {
        const baseList = effectiveConfig.bundles && effectiveConfig.bundles.length > 0
            ? effectiveConfig.bundles
            : BUNDLE_ADDONS;
        const contextText = `${activeVehicle.make || ''} ${activeVehicle.model || ''} ${clientRequirement || ''}`.toLowerCase();
        return [...baseList].sort((a, b) => {
            const aMatch = (a as BookingScriptAddon).matchKeywords?.some(kw => contextText.includes(kw.toLowerCase())) ? 1 : 0;
            const bMatch = (b as BookingScriptAddon).matchKeywords?.some(kw => contextText.includes(kw.toLowerCase())) ? 1 : 0;
            return bMatch - aMatch;
        });
    }, [effectiveConfig.bundles, activeVehicle.make, activeVehicle.model, clientRequirement]);

    const activeAddons = useMemo(() => 
        availableUpsellBundles.filter(addon => selectedAddonIds.includes(addon.id)),
        [availableUpsellBundles, selectedAddonIds]
    );

    // Pricing calculation
    const pricingSummary = useMemo(() => {
        const tierGross = currentTierData.priceGross;
        const addonsGross = activeAddons.reduce((sum, a) => sum + a.bundledPrice, 0);
        const totalGross = tierGross + addonsGross;

        const standaloneAddons = activeAddons.reduce((sum, a) => sum + a.standalonePrice, 0);
        const totalSavings = Math.max(0, (standaloneAddons - addonsGross) + appliedPackageSavings);

        const vatFactor = 1 + (standardTaxRate / 100);
        const totalNet = totalGross / vatFactor;
        const totalVat = totalGross - totalNet;

        const totalHours = currentTierData.hours + activeAddons.reduce((sum, a) => sum + a.laborHours, 0);

        return {
            tierGross,
            addonsGross,
            totalGross,
            totalNet,
            totalVat,
            totalSavings,
            totalHours
        };
    }, [currentTierData, activeAddons, standardTaxRate, appliedPackageSavings]);

    // Smart Package Upgrade Optimizer:
    // Checks if a higher-tier compatible package (e.g. Silver or Gold) already includes
    // one or more selected add-ons (or secondary selected packages) on top of a base service package
    // for a lower combined total, while preserving any unrelated selected packages/add-ons.
    const bestUpgradeRecommendation = useMemo(() => {
        if (selectedPackages.length === 0 || isCustomManualPackage) return null;

        const getPkgHaystack = (pkg: ServicePackage) => [
            pkg.name || '',
            pkg.description || '',
            ...(pkg.costItems || []).map(ci => ci.description || '')
        ].join(' ').toLowerCase();

        const isServicePkg = (pkg: ServicePackage) =>
            /\b(service|bronze|silver|gold|minor|interim|major|inspection)\b/i.test(pkg.name || '');

        const getTierRank = (pkg: ServicePackage): number => {
            const n = (pkg.name || '').toLowerCase();
            if (n.includes('gold') || n.includes('major')) return 3;
            if (n.includes('silver') || n.includes('interim')) return 2;
            if (n.includes('bronze') || n.includes('minor')) return 1;
            return 0;
        };

        const addonMatchesPackage = (addon: BookingScriptAddon, haystack: string): boolean => {
            const idNorm = (addon.id || '').toLowerCase();
            if (idNorm.includes('brake-fluid') && haystack.includes('brake fluid')) return true;
            if (idNorm.includes('mot') && /\bmot\b/.test(haystack)) return true;
            if (idNorm.includes('air-con') && (haystack.includes('air con') || haystack.includes('aircon') || haystack.includes('regas'))) return true;
            if (idNorm.includes('coolant') && (haystack.includes('coolant') || haystack.includes('antifreeze'))) return true;
            if (idNorm.includes('wiper') && haystack.includes('wiper')) return true;

            const keywords = (addon.name || '')
                .toLowerCase()
                .replace(/[^a-z0-9\s]/g, ' ')
                .split(/\s+/)
                .filter(w => w.length >= 4 && !['service', 'system', 'front', 'pair', 'official', 'bosch'].includes(w));

            if (keywords.length === 0) return false;
            const hits = keywords.filter(kw => haystack.includes(kw)).length;
            return hits >= Math.min(2, keywords.length);
        };

        const pkgIsCoveredBy = (subPkg: ServicePackage, candidateHaystack: string): boolean => {
            const subName = (subPkg.name || '').toLowerCase();
            if (subName.includes('brake fluid') && candidateHaystack.includes('brake fluid')) return true;
            if (subName.includes('spark plug') && candidateHaystack.includes('spark plug')) return true;
            if (subName.includes('coolant') && (candidateHaystack.includes('coolant') || candidateHaystack.includes('antifreeze'))) return true;
            if (subName.includes('air con') && (candidateHaystack.includes('air con') || candidateHaystack.includes('regas'))) return true;
            if (/\bmot\b/.test(subName) && /\bmot\b/.test(candidateHaystack)) return true;
            return false;
        };

        const selectedIdSet = new Set(selectedPackages.map(p => p.id));
        const baseServicePkgs = selectedPackages.filter(isServicePkg);
        if (baseServicePkgs.length === 0) return null;

        let best: {
            pkg: ServicePackage;
            replacedPackageIds: string[];
            includedAddons: BookingScriptAddon[];
            upgradedTotal: number;
            savings: number;
        } | null = null;

        for (const candidate of allCompatiblePackages) {
            if (selectedIdSet.has(candidate.id)) continue;
            if (!isServicePkg(candidate)) continue;
            if (candidate.entityId && selectedEntity?.id && candidate.entityId !== selectedEntity.id) continue;

            const candidateHaystack = getPkgHaystack(candidate);
            const candidateTier = getTierRank(candidate);

            // Candidate must legitimately upgrade at least one selected service package
            // (higher or equal tier & price >= base service price)
            const upgradedBaseService = baseServicePkgs.find(bp => {
                const bpTier = getTierRank(bp);
                const tierOk = bpTier > 0 && candidateTier > 0 ? candidateTier >= bpTier : true;
                return tierOk && (candidate.totalPrice || 0) >= (bp.totalPrice || 0);
            });
            if (!upgradedBaseService) continue;

            // Also find any secondary selected packages (e.g. Brake Fluid, Spark Plugs) covered by candidate
            const secondaryCovered = selectedPackages.filter(
                p => p.id !== upgradedBaseService.id && pkgIsCoveredBy(p, candidateHaystack)
            );
            const replacedPackages = [upgradedBaseService, ...secondaryCovered];
            const replacedIds = new Set(replacedPackages.map(p => p.id));

            const includedAddons = activeAddons.filter(a => addonMatchesPackage(a, candidateHaystack));

            // Must actually absorb at least one selected add-on OR secondary selected package
            if (includedAddons.length === 0 && secondaryCovered.length === 0) continue;

            const keptPackagesTotal = selectedPackages
                .filter(p => !replacedIds.has(p.id))
                .reduce((sum, p) => sum + (p.totalPrice || 0), 0);
            const remainingAddonsTotal = activeAddons
                .filter(a => !includedAddons.some(inc => inc.id === a.id))
                .reduce((sum, a) => sum + a.bundledPrice, 0);

            const upgradedTotal = (candidate.totalPrice || 0) + keptPackagesTotal + remainingAddonsTotal;
            const savings = pricingSummary.totalGross - upgradedTotal;

            if (savings > 0.5 && (!best || savings > best.savings)) {
                best = {
                    pkg: candidate,
                    replacedPackageIds: Array.from(replacedIds),
                    includedAddons,
                    upgradedTotal,
                    savings
                };
            }
        }

        return best;
    }, [selectedPackages, isCustomManualPackage, activeAddons, allCompatiblePackages, selectedEntity, pricingSummary.totalGross]);

    // Direct Silver / Gold / Major tier upgrade options available right on Step 3
    const tierUpgradeOptions = useMemo(() => {
        if (isCustomManualPackage) return [];
        const selectedIdSet = new Set(selectedPackages.map(p => p.id));
        const baseServiceIds = selectedPackages
            .filter(p => /\b(service|bronze|silver|gold|minor|interim|major|inspection)\b/i.test(p.name || ''))
            .map(p => p.id);

        const getRank = (name: string) => {
            const n = name.toLowerCase();
            if (n.includes('gold') || n.includes('major')) return 3;
            if (n.includes('silver') || n.includes('interim')) return 2;
            if (n.includes('bronze') || n.includes('minor')) return 1;
            return 0;
        };

        const currentMaxRank = selectedPackages.reduce((max, p) => Math.max(max, getRank(p.name || '')), 0);

        return allCompatiblePackages
            .filter(pkg => {
                if (selectedIdSet.has(pkg.id)) return false;
                if (pkg.entityId && selectedEntity?.id && pkg.entityId !== selectedEntity.id) return false;
                const rank = getRank(pkg.name || '');
                return rank >= 2 && rank >= currentMaxRank;
            })
            .slice(0, 4)
            .map(pkg => ({ pkg, baseServiceIds }));
    }, [selectedPackages, isCustomManualPackage, allCompatiblePackages, selectedEntity]);

    // Prospective Estimate Number for real-time preview before commit
    const prospectiveEstimateNumber = useMemo(() => {
        const entityShortCode = selectedEntity?.shortCode || 'BRK';
        return generateEstimateNumber(estimates, entityShortCode);
    }, [estimates, selectedEntity]);

    // Computed Estimate & Booking Confirmation Email Content (Formatted like Online & PDF Estimates)
    const generatedEmailContent = useMemo(() => {
        const custName = selectedCustomer 
            ? getCustomerDisplayName(selectedCustomer) 
            : `${newTitle} ${newForename} ${newSurname}`.trim() || 'Valued Customer';

        const vrm = (activeVehicle.registration || vrmInput || 'REG').toUpperCase().trim();
        const formattedDate = formatReadableDate(bookingDate);
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://intelligent-scheduling-v801.web.app';
        const onlineViewLink = `${origin}/?estimateId=${prospectiveEstimateNumber}&view=customer`;

        const subject = interpolateScript(
            scriptConfig.emailConfirmation?.subjectTemplate || "Estimate & Booking Confirmation: {vehicleReg} - {companyName}",
            {
                customerName: custName,
                companyName: selectedEntity.name,
                vehicleReg: vrm,
                bookingDate: formattedDate,
                estimateNumber: prospectiveEstimateNumber
            }
        );

        const htmlBody = generateEstimateBookingEmailHtml({
            estimateNumber: prospectiveEstimateNumber,
            estimateId: `EST-${prospectiveEstimateNumber}`,
            bookingDate: formattedDate,
            bookingNotes,
            entity: {
                name: selectedEntity.name,
                addressLine1: (selectedEntity as any).addressLine1 || (selectedEntity as any).addressline1,
                addressLine2: (selectedEntity as any).addressLine2,
                city: (selectedEntity as any).city,
                postcode: (selectedEntity as any).postcode,
                phone: (selectedEntity as any).phone || '02380 000000',
                email: selectedEntity.email || 'info@brookspeed.com',
                vatNumber: (selectedEntity as any).vatNumber || (selectedEntity as any).vatRegistrationNumber,
                logoUrl: resolvedEntityLogoUrl
            },
            customer: {
                name: custName,
                companyName: selectedCustomer?.companyName,
                address: selectedCustomer?.address || (newAddressLine1 ? `${newAddressLine1}, ${newCity} ${newPostcode}`.trim() : undefined),
                phone: selectedCustomer?.phone || newPhone,
                mobile: selectedCustomer?.mobile || newMobile,
                email: customerConfirmationEmail || selectedCustomer?.email || newEmail
            },
            vehicle: {
                registration: vrm,
                make: activeVehicle.make,
                model: activeVehicle.model,
                year: activeVehicle.year,
                mileage: currentMileage || activeVehicle.mileage,
                fuelType: activeVehicle.fuelType
            },
            tierData: currentTierData,
            activeAddons,
            pricingSummary,
            standardTaxRate,
            onlineViewLink
        });

        return { subject, body: htmlBody };
    }, [selectedCustomer, newTitle, newForename, newSurname, activeVehicle, vrmInput, bookingDate, currentTierData, activeAddons, pricingSummary, selectedEntity, bookingNotes, scriptConfig, prospectiveEstimateNumber, customerConfirmationEmail, newAddressLine1, newCity, newPostcode, newPhone, newMobile, newEmail, currentMileage, standardTaxRate]);

    // Computed Spoken Call Scripts from Managed Data (Entity Context-Aware)
    const step1SpokenScript = useMemo(() => {
        if (selectedCustomer) {
            return interpolateScript(effectiveConfig.scripts?.step1GreetingExisting || DEFAULT_BOOKING_ASSISTANT_CONFIG.scripts.step1GreetingExisting, {
                companyName: selectedEntity.name,
                staffName: currentUser.name || 'Reception',
                customerName: getCustomerDisplayName(selectedCustomer),
                vehicleMake: activeVehicle.make || '',
                vehicleModel: activeVehicle.model || '',
                customerAddress: selectedCustomer.address || selectedCustomer.postcode || ''
            });
        }
        return interpolateScript(effectiveConfig.scripts?.step1GreetingNew || DEFAULT_BOOKING_ASSISTANT_CONFIG.scripts.step1GreetingNew, {
            companyName: selectedEntity.name,
            staffName: currentUser.name || 'Reception'
        });
    }, [selectedCustomer, effectiveConfig, selectedEntity, currentUser, activeVehicle]);

    const step2SpokenScript = useMemo(() => {
        return interpolateScript(effectiveConfig.scripts?.step2Presentation || DEFAULT_BOOKING_ASSISTANT_CONFIG.scripts.step2Presentation, {
            companyName: selectedEntity.name,
            vehicleMake: activeVehicle.make || 'vehicle',
            vehicleModel: activeVehicle.model || '',
            tierName: currentTierData.name,
            tierPrice: formatCurrency(currentTierData.priceGross),
            mileage: currentMileage.toLocaleString()
        });
    }, [effectiveConfig, selectedEntity, activeVehicle, currentTierData, currentMileage]);

    const step4SpokenScript = useMemo(() => {
        return interpolateScript(effectiveConfig.scripts?.step4Closing || DEFAULT_BOOKING_ASSISTANT_CONFIG.scripts.step4Closing, {
            companyName: selectedEntity.name,
            bookingDate: formatReadableDate(bookingDate),
            vehicleMake: activeVehicle.make || 'vehicle',
            vehicleModel: activeVehicle.model || '',
            tierName: currentTierData.name,
            bundleList: activeAddons.length > 0 ? ` with the bundled ${activeAddons.map(a => a.name).join(', ')}` : '',
            communicationPreference
        });
    }, [effectiveConfig, selectedEntity, bookingDate, activeVehicle, currentTierData, activeAddons, communicationPreference]);

    const recommendedTier = useMemo(() => {
        if (vehicleAge >= 4 || currentMileage >= 40000) return 'gold';
        if (vehicleAge >= 2 || currentMileage >= 20000) return 'silver';
        return 'bronze';
    }, [vehicleAge, currentMileage]);

    const toggleAddon = (id: string) => {
        setSelectedAddonIds(prev => 
            prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
        );
    };

    // =========================================================================
    // 2. WORKSHOP SCHEDULER & CAPACITY INTEGRATION
    // =========================================================================
    const absencesByDate = useMemo(() => {
        const map = new Map<string, number>();
        (absenceRequests || []).forEach(req => {
            const reqAsAny = req as any;
            if (reqAsAny.status === 'Approved' || reqAsAny.status === 'Pending') {
                let currentDate = dateStringToDate(reqAsAny.startDate);
                const endDate = dateStringToDate(reqAsAny.endDate);
                while(currentDate <= endDate) {
                    const dateStr = formatDate(currentDate);
                    map.set(dateStr, (map.get(dateStr) || 0) + 8);
                    currentDate = addDays(currentDate, 1);
                }
            }
        });
        return map;
    }, [absenceRequests]);

    const jobsForEntity = useMemo(() => {
        return (jobs || []).filter(j =>
            j.entityId === selectedEntity.id &&
            j.status !== 'Cancelled' &&
            j.status !== 'Archived' &&
            j.status !== 'Paused'
        );
    }, [jobs, selectedEntity]);

    const maxDailyCapacity = useMemo(() => {
        return (selectedEntity as any)?.dailyCapacityHours || 40;
    }, [selectedEntity]);

    // Capacity breakdown helper for any date
    const getCapacityForDate = (dateStr: string, addedHours: number = 0) => {
        const absenceHours = absencesByDate.get(dateStr) || 0;
        const effectiveCapacity = Math.max(0, maxDailyCapacity - absenceHours);

        const currentBookedHours = (jobsForEntity.flatMap(j => Array.isArray(j.segments) ? j.segments : []))
            .filter(s => s.date === dateStr && s.status !== 'Cancelled' && s.status !== 'Paused')
            .reduce((sum, s) => sum + (Number(s.duration) || 0), 0);

        const targetDateObj = dateStringToDate(dateStr);
        const dayOfWeek = targetDateObj.getUTCDay();
        const isSunday = dayOfWeek === 0;
        const isSaturday = dayOfWeek === 6;

        const projectedHours = currentBookedHours + addedHours;
        const remainingCapacity = Math.max(0, effectiveCapacity - projectedHours);
        const loadRatio = effectiveCapacity > 0 ? (currentBookedHours + addedHours) / effectiveCapacity : (projectedHours > 0 ? 1.5 : 0);

        let status: 'Normal' | 'High Load' | 'Overloaded' | 'Closed' = 'Normal';
        let badgeColor = 'bg-emerald-100 text-emerald-800 border-emerald-300';

        if (isSunday) {
            status = 'Closed';
            badgeColor = 'bg-slate-100 text-slate-500 border-slate-200';
        } else if (loadRatio > 1.0) {
            status = 'Overloaded';
            badgeColor = 'bg-rose-100 text-rose-800 border-rose-300';
        } else if (loadRatio >= CAPACITY_THRESHOLD_WARNING) {
            status = 'High Load';
            badgeColor = 'bg-amber-100 text-amber-800 border-amber-300';
        }

        return {
            dateStr,
            currentBookedHours,
            projectedHours,
            effectiveCapacity,
            remainingCapacity,
            absenceHours,
            loadRatio,
            status,
            badgeColor,
            isWeekend: isSunday || isSaturday,
            isClosed: isSunday
        };
    };

    // Selected Date Live Capacity Metrics
    const selectedDateCapacity = useMemo(() => {
        return getCapacityForDate(bookingDate, pricingSummary.totalHours);
    }, [bookingDate, pricingSummary.totalHours, jobsForEntity, maxDailyCapacity, absencesByDate]);

    const bookingIncludesMot = useMemo(() => {
        if (isCustomManualPackage) {
            return /\bmot\b/i.test(customManualName || '');
        }
        return selectedPackages.some(
            p => /\bmot\b/i.test(p.name || '') || /\bmot\b/i.test(p.description || '')
        );
    }, [isCustomManualPackage, customManualName, selectedPackages]);

    const selectedDateMotAvailability = useMemo(
        () => getMotTesterAvailabilityForDate(bookingDate, selectedEntity.id, users, engineers, absenceRequests),
        [bookingDate, selectedEntity.id, users, engineers, absenceRequests]
    );

    // Next Available Date Suggestion if current date is full
    const suggestedNextAvailableDate = useMemo(() => {
        if (selectedDateCapacity.status === 'Overloaded' || selectedDateCapacity.isClosed) {
            return findNextAvailableDate(bookingDate, pricingSummary.totalHours, jobsForEntity, maxDailyCapacity, absencesByDate);
        }
        return null;
    }, [selectedDateCapacity, bookingDate, pricingSummary.totalHours, jobsForEntity, maxDailyCapacity, absencesByDate]);

    // Step 4: Submission Handlers
    const handleConfirmBooking = async (createMode: 'job' | 'estimate') => {
        if (!selectedCustomer && clientType === 'existing') {
            toast.error('Please select an existing customer or switch to New Client.');
            return;
        }

        if (clientType === 'new' && (!newForename.trim() || !newSurname.trim())) {
            toast.error('Please provide the client name.');
            return;
        }

        // GDPR Validation Check
        if (clientType === 'new' && !serviceReminderConsent && !marketingConsent && !declinedCommunication) {
            toast.error('Please record the GDPR consent: select Service Reminders, Marketing, or Customer Declined.');
            return;
        }

        const vrm = (activeVehicle.registration || vrmInput).toUpperCase().replace(/\s/g, '');
        if (!vrm) {
            toast.error('Please enter a valid vehicle registration.');
            return;
        }

        if (createMode === 'job' && bookingIncludesMot && !selectedDateMotAvailability.hasAvailableTester) {
            toast.error('Cannot book an MOT on this date — no MOT Tester is on site.');
            return;
        }

        setIsSaving(true);
        try {
            const entityShortCode = selectedEntity.shortCode || 'BRK';

            // Resolve or create Customer
            let finalCustomer: Customer;
            let isNewCustomer = false;

            if (clientType === 'existing' && selectedCustomer) {
                finalCustomer = {
                    ...selectedCustomer,
                    phone: newPhone.trim() || selectedCustomer.phone,
                    mobile: newMobile.trim() || selectedCustomer.mobile,
                    email: newEmail.trim() || selectedCustomer.email,
                    marketingConsent,
                    serviceReminderConsent,
                    declinedCommunication,
                    communicationPreference
                };
            } else {
                isNewCustomer = true;
                const newCustId = generateCustomerId(newSurname.trim(), customers);
                finalCustomer = {
                    id: newCustId,
                    title: newTitle,
                    forename: formatTitleCase(newForename.trim()),
                    surname: formatTitleCase(newSurname.trim()),
                    phone: newPhone.trim() || newMobile.trim(),
                    mobile: newMobile.trim(),
                    email: newEmail.trim(),
                    address: newAddressLine1.trim(),
                    addressLine1: newAddressLine1.trim(),
                    city: formatTitleCase(newCity.trim()),
                    postcode: newPostcode.toUpperCase().trim(),
                    createdDate: getTodayISOString(),
                    marketingConsent,
                    serviceReminderConsent,
                    declinedCommunication,
                    communicationPreference,
                    searchField: `${newForename} ${newSurname} ${newPhone} ${newMobile} ${newEmail} ${newPostcode}`.toLowerCase()
                };
            }

            // Resolve or create Vehicle
            let finalVehicle: Vehicle;
            let isNewVehicle = false;

            if (clientType === 'existing' && selectedVehicle) {
                finalVehicle = {
                    ...selectedVehicle,
                    fuelType: activeVehicle.fuelType || selectedVehicle.fuelType || '',
                    mileage: currentMileage || selectedVehicle.mileage
                };
            } else {
                isNewVehicle = true;
                finalVehicle = {
                    id: `VEH-${vrm}-${Date.now().toString().slice(-4)}`,
                    registration: vrm,
                    customerId: finalCustomer.id,
                    make: formatTitleCase(activeVehicle.make || 'Unknown Make'),
                    model: formatTitleCase(activeVehicle.model || 'Unknown Model'),
                    year: activeVehicle.year || new Date().getFullYear(),
                    cc: activeVehicle.cc,
                    fuelType: activeVehicle.fuelType || '',
                    colour: activeVehicle.colour || '',
                    vin: activeVehicle.vin || '',
                    mileage: currentMileage,
                    nextMotDate: activeVehicle.nextMotDate || '',
                    searchField: `${vrm} ${activeVehicle.make || ''} ${activeVehicle.model || ''}`.toLowerCase()
                };
            }

            // Capacity & Overbooking check
            if (createMode === 'job') {
                if (selectedDateCapacity.isClosed) {
                    toast.error(`The workshop is closed on ${formatReadableDate(bookingDate)}. Please choose another working day.`);
                    setIsSaving(false);
                    return;
                }
                if (selectedDateCapacity.status === 'Overloaded' && !allowOverbooking) {
                    toast.error(`Workshop is overloaded on ${formatReadableDate(bookingDate)} (+${(selectedDateCapacity.projectedHours - selectedDateCapacity.effectiveCapacity).toFixed(1)}h over limit). Please tick "Authorize Workshop Overtime" or pick an alternative date.`);
                    setIsSaving(false);
                    return;
                }
            }

            // Build Line Items
            const lineItems: EstimateLineItem[] = [];
            const dmsPackagesToAdd: (ServicePackage | null)[] =
                (currentTierData as any).dmsPackages && (currentTierData as any).dmsPackages.length > 0
                    ? (currentTierData as any).dmsPackages
                    : [currentTierData.dmsPackage];

            dmsPackagesToAdd.forEach((dmsPkg) => {
                const packageId = dmsPkg?.id || `pkg_${Date.now()}`;
                const packageName = dmsPkg?.name || currentTierData.name;
                const pkgGross = dmsPkg ? (dmsPkg.totalPrice || 0) : currentTierData.priceGross;
                const pkgHours = dmsPkg ? extractLaborHours(dmsPkg, 1.5) : currentTierData.hours;
                const packageNetPrice = Math.round((pkgGross / (1 + (standardTaxRate / 100))) * 100) / 100;
                const packageCost = (dmsPkg?.costItems || []).reduce(
                    (sum, ci) => sum + ((ci.unitCost || 0) * (ci.quantity || 1)),
                    0
                ) || Math.round(pkgHours * 45 * 100) / 100;

                // 1. Service Package Header (Top-level)
                lineItems.push({
                    id: crypto.randomUUID(),
                    description: packageName,
                    quantity: 1,
                    unitPrice: packageNetPrice,
                    unitCost: packageCost,
                    isLabor: false,
                    taxCodeId: dmsPkg?.taxCodeId || standardTaxRateId,
                    servicePackageId: packageId,
                    servicePackageName: packageName,
                    isPackageComponent: false,
                    isOptional: false
                });

                // 2. Child Cost Items (Parts & Labor included in package rate)
                if (dmsPkg?.costItems && dmsPkg.costItems.length > 0) {
                    dmsPkg.costItems.forEach(item => {
                        lineItems.push({
                            ...item,
                            id: crypto.randomUUID(),
                            unitPrice: 0,
                            unitCost: item.unitCost || 0,
                            taxCodeId: item.taxCodeId || dmsPkg?.taxCodeId || standardTaxRateId,
                            servicePackageId: packageId,
                            servicePackageName: packageName,
                            isPackageComponent: true,
                            isOptional: false
                        });
                    });
                }
            });

            // 2. Bundled Addons
            activeAddons.forEach(addon => {
                const netAddonPrice = Math.round((addon.bundledPrice / (1 + (standardTaxRate / 100))) * 100) / 100;
                lineItems.push({
                    id: crypto.randomUUID(),
                    description: `[Done Together Bundle] ${addon.name}`,
                    quantity: 1,
                    unitPrice: netAddonPrice,
                    isLabor: addon.isLabor,
                    isOptional: false,
                    notes: `Discounted bundle price (£${addon.bundledPrice.toFixed(2)} vs £${addon.standalonePrice.toFixed(2)} standalone)`
                } as any);
            });

            // Create Estimate
            const newEstimateNumber = generateEstimateNumber(estimates, entityShortCode);
            const newEstimate: Estimate = {
                id: `EST-${newEstimateNumber}`,
                estimateNumber: newEstimateNumber,
                vehicleId: finalVehicle.id,
                customerId: finalCustomer.id,
                entityId: selectedEntity.id,
                issueDate: getTodayISOString(),
                expiryDate: getFutureDateISOString(30),
                status: createMode === 'job' ? 'Converted to Job' : 'Draft',
                lineItems,
                description: `${currentTierData.name} + ${activeAddons.length} Bundle Items`,
                notes: bookingNotes ? `${bookingNotes}\n\n[Booking Assistant: Created via ${mode === 'receptionist' ? 'Receptionist' : 'Customer'} flow]` : `[Booking Assistant: Created via ${mode === 'receptionist' ? 'Receptionist' : 'Customer'} flow]`,
                createdByUserId: currentUser.id
            };

            // If Job Mode, Create Job with Real Scheduler Segments
            if (createMode === 'job') {
                const newJobId = generateJobId(jobs, entityShortCode);
                let finalNotes = bookingNotes;
                if (selectedDateCapacity.status === 'Overloaded' && allowOverbooking) {
                    const overbookTag = `[Overbooked - Workshop Overtime Authorized for ${formatReadableDate(bookingDate)}]`;
                    finalNotes = finalNotes ? `${finalNotes}\n\n${overbookTag}` : overbookTag;
                }

                const newJob: Job = {
                    id: newJobId,
                    entityId: selectedEntity.id,
                    vehicleId: finalVehicle.id,
                    customerId: finalCustomer.id,
                    description: `${currentTierData.name} (${finalVehicle.make} ${finalVehicle.model} - ${finalVehicle.registration})`,
                    estimatedHours: pricingSummary.totalHours,
                    scheduledDate: bookingDate,
                    status: 'Booked In',
                    createdAt: getTodayISOString(),
                    createdByUserId: currentUser.id,
                    estimateId: newEstimate.id,
                    notes: finalNotes,
                    mileage: currentMileage,
                    segments: []
                };

                // Split into segments so the job immediately populates onto the Booking Calendar and Dispatch views
                newJob.segments = splitJobIntoSegments({
                    description: newJob.description,
                    estimatedHours: newJob.estimatedHours,
                    scheduledDate: newJob.scheduledDate
                });

                if (isNewVehicle && onVehicleAndJobCreate) {
                    onVehicleAndJobCreate(finalCustomer, finalVehicle, newJob, newEstimate);
                } else if (onJobCreate) {
                    onJobCreate(newJob, newEstimate);
                }
                toast.success(`Booking confirmed for ${formatReadableDate(bookingDate)}! Job ${newJobId} created and scheduled.`);
            } else {
                if (isNewVehicle && onVehicleAndEstimateCreate) {
                    onVehicleAndEstimateCreate(finalCustomer, finalVehicle, newEstimate);
                } else if (onEstimateCreate) {
                    onEstimateCreate(newEstimate);
                }
                toast.success(`Formal Estimate ${newEstimate.id} created successfully.`);
            }

            // Send Outbound Confirmation Email if Selected
            if (sendEmailConfirmation && customerConfirmationEmail) {
                try {
                    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://intelligent-scheduling-v801.web.app';
                    const onlineViewLink = `${origin}/?estimateId=${newEstimate.estimateNumber}&view=customer`;
                    const formattedDate = formatReadableDate(bookingDate);
                    const emailHtml = generateEstimateBookingEmailHtml({
                        estimateNumber: newEstimate.estimateNumber,
                        estimateId: newEstimate.id,
                        bookingDate: formattedDate,
                        bookingNotes,
                        entity: {
                            name: selectedEntity.name,
                            addressLine1: (selectedEntity as any).addressLine1 || (selectedEntity as any).addressline1,
                            addressLine2: (selectedEntity as any).addressLine2,
                            city: (selectedEntity as any).city,
                            postcode: (selectedEntity as any).postcode,
                            phone: (selectedEntity as any).phone || '02380 000000',
                            email: selectedEntity.email || 'info@brookspeed.com',
                            vatNumber: (selectedEntity as any).vatNumber || (selectedEntity as any).vatRegistrationNumber,
                            logoUrl: resolvedEntityLogoUrl
                        },
                        customer: {
                            name: getCustomerDisplayName(finalCustomer),
                            companyName: finalCustomer.companyName,
                            address: finalCustomer.address,
                            phone: finalCustomer.phone,
                            mobile: finalCustomer.mobile,
                            email: customerConfirmationEmail || finalCustomer.email
                        },
                        vehicle: {
                            registration: finalVehicle.registration,
                            make: finalVehicle.make,
                            model: finalVehicle.model,
                            year: finalVehicle.year,
                            mileage: currentMileage || finalVehicle.mileage,
                            fuelType: finalVehicle.fuelType
                        },
                        tierData: currentTierData,
                        activeAddons,
                        pricingSummary,
                        standardTaxRate,
                        onlineViewLink
                    });

                    await sendOutboundEmail({
                        to: customerConfirmationEmail,
                        fromName: selectedEntity.name,
                        fromEmail: selectedEntity.email || 'info@brookspeed.com',
                        subject: generatedEmailContent.subject,
                        body: emailHtml
                    });
                    toast.success(`Booking details and estimate sent to ${customerConfirmationEmail}!`);
                } catch (mailErr: any) {
                    console.warn('Failed to send confirmation email:', mailErr);
                    toast.warn(`Booking created, but confirmation email could not be delivered: ${mailErr.message}`);
                }
            }

            onClose();
        } catch (err: any) {
            console.error('Failed to create booking/estimate:', err);
            toast.error('An error occurred while creating the record.');
        } finally {
            setIsSaving(false);
        }
    };

    const handleSendDirectEmail = async () => {
        if (!customerConfirmationEmail) {
            toast.error('Please enter a customer email address.');
            return;
        }
        setIsSendingDirectEmail(true);
        try {
            await sendOutboundEmail({
                to: customerConfirmationEmail,
                fromName: selectedEntity.name,
                fromEmail: selectedEntity.email || 'info@brookspeed.com',
                subject: generatedEmailContent.subject,
                body: generatedEmailContent.body
            });
            toast.success(`Confirmation email successfully sent to ${customerConfirmationEmail}!`);
        } catch (err: any) {
            console.error('Email send failed:', err);
            toast.error(`Failed to send email: ${err.message}`);
        } finally {
            setIsSendingDirectEmail(false);
        }
    };

    // Calendar Days Generator for Step 4 Interactive Capacity Calendar
    const calendarMonthDays = useMemo(() => {
        const start = new Date(Date.UTC(calendarDisplayMonth.getUTCFullYear(), calendarDisplayMonth.getUTCMonth(), 1));
        const end = new Date(Date.UTC(calendarDisplayMonth.getUTCFullYear(), calendarDisplayMonth.getUTCMonth() + 1, 0));
        const todayStr = formatDate(new Date());

        const days: Array<{ key: string; isPlaceholder: boolean; day?: number; dateStr?: string; isToday?: boolean; isSelected?: boolean; capInfo?: any; motAvail?: MotTesterDayAvailability }> = [];

        // Empty start padding
        for (let i = 0; i < start.getUTCDay(); i++) {
            days.push({ key: `empty-start-${i}`, isPlaceholder: true });
        }

        for (let day = 1; day <= end.getUTCDate(); day++) {
            const d = new Date(Date.UTC(calendarDisplayMonth.getUTCFullYear(), calendarDisplayMonth.getUTCMonth(), day));
            const dateStr = formatDate(d);
            const capInfo = getCapacityForDate(dateStr, dateStr === bookingDate ? pricingSummary.totalHours : 0);
            const motAvail = !capInfo.isClosed
                ? getMotTesterAvailabilityForDate(dateStr, selectedEntity.id, users, engineers, absenceRequests)
                : undefined;
            days.push({
                key: dateStr,
                isPlaceholder: false,
                day,
                dateStr,
                isToday: dateStr === todayStr,
                isSelected: dateStr === bookingDate,
                capInfo,
                motAvail
            });
        }

        while (days.length % 7 !== 0) {
            days.push({ key: `empty-end-${days.length}`, isPlaceholder: true });
        }

        return days;
    }, [calendarDisplayMonth, bookingDate, pricingSummary.totalHours, jobsForEntity, maxDailyCapacity, absencesByDate, selectedEntity.id, users, engineers, absenceRequests]);

    const handleMonthOffset = (offset: number) => {
        setCalendarDisplayMonth(prev => {
            const next = new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth(), 1));
            next.setUTCMonth(next.getUTCMonth() + offset);
            return next;
        });
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-2 sm:p-4 md:p-6 overflow-y-auto">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-[96vw] xl:max-w-[1480px] h-[95vh] flex flex-col overflow-hidden border border-slate-300 text-slate-800">
                
                {/* LARGER, HIGHER-CONTRAST MODAL HEADER */}
                <header className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white px-6 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-4 border-b border-indigo-900 flex-shrink-0">
                    <div className="flex items-center gap-4">
                        <div className="p-3 bg-indigo-600/40 rounded-2xl border border-indigo-400/30 text-indigo-200">
                            <Headphones size={28} className="text-indigo-200" />
                        </div>
                        <div>
                            <div className="flex items-center gap-3">
                                <h2 className="text-2xl font-black tracking-tight text-white">Intelligent Booking Assistant</h2>
                                <span className={`text-xs font-black uppercase tracking-wider px-3 py-1 rounded-full ${
                                    mode === 'receptionist' ? 'bg-amber-400 text-amber-950 shadow-sm' : 'bg-emerald-400 text-emerald-950 shadow-sm'
                                }`}>
                                    {mode === 'receptionist' ? 'Receptionist Mode' : 'Customer Mode'}
                                </span>
                            </div>
                            <p className="text-sm text-indigo-200 mt-0.5">
                                {mode === 'receptionist' 
                                    ? 'Internal call scripting, reverse VRM customer lookup, and "Done Together" upselling strategy' 
                                    : 'Frictionless, customer-facing package selection and booking portal'}
                            </p>
                        </div>
                    </div>

                    {/* Mode Toggle Switch */}
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={toggleSimplifiedMode}
                            className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 border cursor-pointer ${
                                isSimplifiedMode
                                    ? 'bg-sky-500 text-white border-sky-400 shadow-md'
                                    : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:text-white hover:border-slate-500'
                            }`}
                            title="Toggle simplified quick-capture view without phone scripts & narrative"
                        >
                            <Zap size={14} />
                            <span>{isSimplifiedMode ? 'Simplified: ON' : 'Simplified View'}</span>
                        </button>
                        <div className="bg-slate-800/90 p-1.5 rounded-2xl border border-slate-700 flex items-center shadow-inner">
                            <button
                                onClick={() => setMode('receptionist')}
                                className={`px-4 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                                    mode === 'receptionist' 
                                        ? 'bg-amber-400 text-slate-950 shadow-md font-black' 
                                        : 'text-slate-300 hover:text-white'
                                }`}
                            >
                                <Headphones size={16} />
                                Receptionist Mode
                            </button>
                            <button
                                onClick={() => setMode('online')}
                                className={`px-4 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                                    mode === 'online' 
                                        ? 'bg-emerald-500 text-white shadow-md font-black' 
                                        : 'text-slate-300 hover:text-white'
                                }`}
                            >
                                <User size={16} />
                                Online Customer Mode
                            </button>
                        </div>

                        <button 
                            type="button"
                            onClick={onClose}
                            className="px-3.5 py-2 rounded-xl border border-rose-400/40 bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 hover:text-white font-bold text-xs transition-colors flex items-center gap-1.5 shadow-xs"
                            title="Cancel booking and close"
                        >
                            <X size={16} />
                            <span>Cancel</span>
                        </button>
                    </div>
                </header>

                {/* WORKFLOW STEPPER BAR (EXPANDED FONT) */}
                <div className="bg-slate-100 border-b border-slate-200 px-6 sm:px-8 py-3 flex items-center justify-between text-sm font-medium text-slate-600 flex-shrink-0">
                    <div className="flex items-center gap-2 sm:gap-4">
                        {[
                            { num: 1, title: '1. Vehicle & Client Verification' },
                            { num: 2, title: '2. Service Matching' },
                            { num: 3, title: '3. Upsell & Bundles' },
                            { num: 4, title: '4. Date & Confirm' }
                        ].map((s, idx) => (
                            <React.Fragment key={s.num}>
                                <button
                                    onClick={() => setCurrentStep(s.num as any)}
                                    className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all flex items-center gap-2 ${
                                        currentStep === s.num 
                                            ? 'bg-indigo-600 text-white shadow-sm' 
                                            : currentStep > s.num
                                                ? 'bg-indigo-100 text-indigo-800 hover:bg-indigo-200'
                                                : 'text-slate-500 hover:bg-slate-200'
                                    }`}
                                >
                                    {currentStep > s.num ? <Check size={16} className="text-indigo-600" /> : null}
                                    {s.title}
                                </button>
                                {idx < 3 && <ChevronRight size={16} className="text-slate-400" />}
                            </React.Fragment>
                        ))}
                    </div>

                    {activeVehicle?.registration && (
                        <div className="hidden sm:flex items-center gap-2.5 bg-yellow-300/40 text-yellow-950 border border-yellow-400 px-3 py-1.5 rounded-lg font-mono text-sm font-black shadow-xs">
                            <Car size={16} />
                            <span>{activeVehicle.registration}</span>
                            {activeVehicle.make && <span>• {activeVehicle.make} {activeVehicle.model}</span>}
                        </div>
                    )}
                </div>

                {/* 2-COLUMN BODY: SCROLLABLE FORM (LEFT) + PERSISTENT ACTION SIDEBAR (RIGHT) */}
                <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0 bg-slate-50/60">
                    <main className="flex-1 overflow-y-auto p-5 sm:p-6 lg:p-8 space-y-6">

                    {/* ======================================================== */}
                    {/* STEP 1: CLIENT IDENTIFICATION & VEHICLE VERIFICATION     */}
                    {/* ======================================================== */}
                    {currentStep === 1 && (
                        <div className="space-y-4 max-w-[1440px] mx-auto">
                            {businessEntities.length > 1 && (
                                <div className="bg-white px-4 py-2.5 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-600">
                                        <Layers size={14} className="text-indigo-600" />
                                        <span>Booking Division / Context:</span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {businessEntities.map(ent => {
                                            const isActive = ent.id === selectedEntity.id;
                                            return (
                                                <button
                                                    key={ent.id}
                                                    type="button"
                                                    onClick={() => {
                                                        setActiveBookingEntityId(ent.id);
                                                        setSelectedPackageIds([]);
                                                        setSelectedAddonIds([]);
                                                    }}
                                                    className={`px-3 py-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                                        isActive
                                                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                                    }`}
                                                >
                                                    {ent.name}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                                <div className="xl:col-span-5 space-y-4">

                            {/* 1. COLUMN 1: CUSTOMER REQUIREMENT & WORK REQUESTED */}
                            <div className="bg-white p-4 rounded-2xl border-2 border-indigo-200/90 shadow-sm space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5">
                                        <div className="p-2.5 bg-indigo-100 text-indigo-700 rounded-xl">
                                            <FileText size={20} />
                                        </div>
                                        <div>
                                            <h3 className="font-black text-slate-900 text-base">
                                                Customer Requirement & Work Requested
                                            </h3>
                                            <p className="text-xs text-slate-500">
                                                Type what the customer is asking for (e.g. Minor Service, Major Service - Bronze, MOT, brake fluid). This automatically prioritises and matches the most appropriate service packages.
                                            </p>
                                        </div>
                                    </div>
                                    {mode === 'receptionist' && !isSimplifiedMode && (
                                        <span className="text-xs text-indigo-700 font-serif italic hidden md:inline">
                                            Script: &ldquo;What service or repairs can we take care of for your vehicle today?&rdquo;
                                        </span>
                                    )}
                                </div>

                                <div className="relative">
                                    <textarea
                                        value={clientRequirement}
                                        onChange={e => setClientRequirement(e.target.value)}
                                        placeholder="e.g. Customer is looking for a minor service (Bronze), MOT test, check brake pads..."
                                        rows={2}
                                        className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-sm font-medium focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none leading-relaxed"
                                    />
                                    {clientRequirement && (
                                        <button
                                            type="button"
                                            onClick={() => setClientRequirement('')}
                                            className="absolute right-3 top-3 text-[11px] font-bold text-slate-500 hover:text-slate-800 bg-slate-200 hover:bg-slate-300 px-2 py-0.5 rounded-lg transition"
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>

                                {/* Preset Requirement Quick Chips */}
                                <div>
                                    <div className="flex items-center justify-between mb-2 gap-2">
                                        <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                                            Quick Select Common Requirements:
                                        </span>
                                        <div className="flex items-center gap-2">
                                            <span className="text-[11px] text-slate-400 hidden sm:inline">Click to toggle or combine</span>
                                            <button
                                                type="button"
                                                onClick={() => setIsConfiguringQuickReqs(prev => !prev)}
                                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                                                    isConfiguringQuickReqs
                                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                                        : 'bg-white text-slate-600 hover:text-indigo-700 border-slate-300 hover:border-indigo-300'
                                                }`}
                                            >
                                                <Settings size={12} />
                                                <span>{isConfiguringQuickReqs ? 'Done' : 'Configure'}</span>
                                            </button>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {activeQuickRequirements.map(chip => {
                                            const isActive = clientRequirement.toLowerCase().includes(chip.tag.toLowerCase());
                                            return (
                                                <div key={chip.id || chip.tag} className="inline-flex items-center">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            if (isActive) {
                                                                const regex = new RegExp(`(,\\s*)?${chip.tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|${chip.tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(,\\s*)?`, 'gi');
                                                                const updated = clientRequirement.replace(regex, '').trim().replace(/^,\s*|,\s*$/g, '');
                                                                setClientRequirement(updated);
                                                            } else {
                                                                setClientRequirement(prev => prev.trim() ? `${prev.trim()}, ${chip.tag}` : chip.tag);
                                                            }
                                                        }}
                                                        className={`px-3 py-1.5 ${isConfiguringQuickReqs ? 'rounded-l-xl border-r-0' : 'rounded-xl'} text-xs font-bold transition flex items-center gap-1.5 border ${
                                                            isActive
                                                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs ring-2 ring-indigo-500/20'
                                                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                                                        }`}
                                                    >
                                                        {isActive && <Check size={13} />}
                                                        <span>{chip.label}</span>
                                                    </button>
                                                    {isConfiguringQuickReqs && (
                                                        <button
                                                            type="button"
                                                            disabled={isSavingQuickReqs}
                                                            title={`Remove "${chip.label}"`}
                                                            onClick={() => handleRemoveQuickRequirement(chip.id)}
                                                            className="px-2 py-1.5 rounded-r-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-xs font-bold transition disabled:opacity-50"
                                                        >
                                                            <Trash2 size={12} />
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {isConfiguringQuickReqs && (
                                        <div className="mt-3 p-3.5 bg-slate-50 border border-indigo-200 rounded-xl space-y-3">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-bold text-indigo-950">Tune Frequently Used Service Packages</span>
                                                <button
                                                    type="button"
                                                    disabled={isSavingQuickReqs}
                                                    onClick={handleRestoreDefaultQuickRequirements}
                                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-indigo-700 transition disabled:opacity-50"
                                                >
                                                    <RotateCcw size={11} />
                                                    <span>Restore Defaults</span>
                                                </button>
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-600 mb-1">Quick-Pick from Existing Service Packages (optional)</label>
                                                <select
                                                    value=""
                                                    onChange={(e) => {
                                                        const pkgName = e.target.value;
                                                        if (!pkgName) return;
                                                        setNewQuickReqLabel(pkgName);
                                                        setNewQuickReqTag(pkgName);
                                                    }}
                                                    className="w-full p-2 border border-slate-300 rounded-lg text-xs bg-white"
                                                >
                                                    <option value="">-- Select a Service Package to pre-fill --</option>
                                                    {Array.from(new Set((servicePackages || []).map(p => p.name).filter(Boolean)))
                                                        .sort((a, b) => a.localeCompare(b))
                                                        .map(name => (
                                                            <option key={name} value={name}>{name}</option>
                                                        ))}
                                                </select>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                <input
                                                    type="text"
                                                    value={newQuickReqLabel}
                                                    onChange={e => setNewQuickReqLabel(e.target.value)}
                                                    placeholder="Button Label (e.g. Porsche Major Service)"
                                                    className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                                                />
                                                <div className="flex gap-2">
                                                    <input
                                                        type="text"
                                                        value={newQuickReqTag}
                                                        onChange={e => setNewQuickReqTag(e.target.value)}
                                                        placeholder="Match Tag (defaults to label)"
                                                        className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                                                    />
                                                    <button
                                                        type="button"
                                                        disabled={isSavingQuickReqs || !newQuickReqLabel.trim()}
                                                        onClick={handleAddQuickRequirement}
                                                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition disabled:opacity-50"
                                                    >
                                                        <Plus size={13} />
                                                        <span>Add</span>
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                                </div>

                                {/* COLUMN 2: SCRIPT + VEHICLE DATA + CUSTOMER DATA STACKED */}
                                <div className="xl:col-span-7 space-y-4">
                            {/* RECEPTIONIST SCRIPT / GUIDANCE HEADER AT TOP OF COL 2 */}
                            {mode === 'receptionist' && !isSimplifiedMode && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {/* What to Say */}
                                    <div className="bg-amber-50/80 border-2 border-amber-300 rounded-2xl p-4 shadow-sm relative">
                                        <div className="flex items-center justify-between mb-1.5">
                                            <span className="text-[11px] font-black uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                                                <Volume2 size={16} className="text-amber-700" />
                                                [What to Say to Customer]
                                            </span>
                                            <button 
                                                onClick={() => handleCopyScript(step1SpokenScript, 'step1-script')}
                                                className="text-amber-800 hover:text-amber-950 px-2 py-0.5 text-[11px] font-bold flex items-center gap-1 hover:bg-amber-200 rounded-lg transition"
                                                title="Copy script"
                                            >
                                                {copiedScript === 'step1-script' ? <Check size={14} className="text-emerald-700" /> : <Copy size={14} />}
                                                <span>Copy</span>
                                            </button>
                                        </div>
                                        <p className="text-sm italic text-amber-950 leading-relaxed font-serif">
                                            &ldquo;{step1SpokenScript}&rdquo;
                                        </p>
                                    </div>

                                    {/* Behind the Scenes Action */}
                                    <div className="bg-blue-50/80 border-2 border-blue-200 rounded-2xl p-4 shadow-sm">
                                        <span className="text-[11px] font-black uppercase tracking-wider text-blue-900 flex items-center gap-1.5 mb-1.5">
                                            <Wrench size={15} className="text-blue-700" />
                                            [Behind the Scenes - Action Required]
                                        </span>
                                        <ul className="text-xs text-blue-950 space-y-1 list-disc pl-4">
                                            <li><strong>Enter Reg:</strong> Scans DMS vehicles &amp; retrieves client record automatically.</li>
                                            <li><strong>Existing:</strong> Confirm address, mobile, and GDPR preferences.</li>
                                            <li><strong>New:</strong> Runs DVLA check, creates profile &amp; captures GDPR consent.</li>
                                        </ul>
                                    </div>
                                </div>
                            )}

                            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                                <div className="flex items-center justify-between">
                                    <h3 className="font-black text-slate-900 text-base flex items-center gap-2.5">
                                        <Car size={22} className="text-amber-500" />
                                        Vehicle Registration & Automatic Client Lookup
                                    </h3>
                                    {activeVehicle.year && (
                                        <span className="text-sm bg-amber-50 text-amber-900 border border-amber-300 px-3 py-1 rounded-lg font-mono font-bold">
                                            Age: {vehicleAge} {vehicleAge === 1 ? 'Year' : 'Years'} Old
                                        </span>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-4">
                                    <div className="relative">
                                        <input 
                                            type="text" 
                                            placeholder="ENTER REG" 
                                            value={vrmInput}
                                            onChange={e => setVrmInput(e.target.value.toUpperCase())}
                                            onKeyDown={e => { if (e.key === 'Enter') handleVrmLookup(); }}
                                            className="px-4 py-3 bg-yellow-300/40 text-slate-950 border-2 border-yellow-400 font-mono font-black text-lg uppercase rounded-xl w-52 tracking-widest outline-none focus:ring-4 focus:ring-yellow-400/40 shadow-xs"
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleVrmLookup()}
                                        disabled={isVrmLoading || !vrmInput.trim()}
                                        className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md transition disabled:opacity-50 flex items-center gap-2"
                                    >
                                        <Search size={18} />
                                        {isVrmLoading ? 'Looking up Vehicle & Client...' : 'Lookup Vehicle'}
                                    </button>
                                </div>

                                {vrmLookupError && (
                                    <p className="text-sm text-red-700 bg-red-50 p-3 rounded-xl border border-red-200">
                                        {vrmLookupError}
                                    </p>
                                )}

                                {/* REVERSE LOOKUP BANNER */}
                                {vrmMatchMessage && (
                                    <div className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                        vrmMatchMessage.type === 'existing' 
                                            ? 'bg-emerald-50 border-emerald-300 text-emerald-950' 
                                            : 'bg-indigo-50 border-indigo-300 text-indigo-950'
                                    }`}>
                                        <div className="flex items-start gap-3">
                                            <CheckCircle2 size={22} className={`flex-shrink-0 mt-0.5 ${
                                                vrmMatchMessage.type === 'existing' ? 'text-emerald-600' : 'text-indigo-600'
                                            }`} />
                                            <div>
                                                <h4 className="font-bold text-sm">{vrmMatchMessage.title}</h4>
                                                <p className="text-sm leading-relaxed">{vrmMatchMessage.text}</p>
                                            </div>
                                        </div>
                                        {vrmMatchMessage.type === 'existing' && (
                                            <button
                                                type="button"
                                                onClick={() => handleVrmLookup(vrmInput, true)}
                                                disabled={isVrmLoading}
                                                className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 border border-emerald-400 text-emerald-900 rounded-lg text-xs font-bold transition shadow-xs whitespace-nowrap self-start sm:self-center"
                                                title="Query live DVLA / UKVD database to verify fuel type, MOT, and engine size"
                                            >
                                                <RefreshCw size={13} className={isVrmLoading ? 'animate-spin' : ''} />
                                                <span>Re-verify with Live DVLA</span>
                                            </button>
                                        )}
                                    </div>
                                )}

                                {/* Live Vehicle Profile Preview */}
                                {(activeVehicle.make || activeVehicle.model) && (
                                    <div className="bg-slate-50 rounded-2xl p-5 border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                                        <div>
                                            <span className="text-slate-400 block text-xs font-bold uppercase">Make & Model</span>
                                            <span className="font-bold text-slate-900 text-base">{activeVehicle.make} {activeVehicle.model}</span>
                                        </div>
                                        <div>
                                            <span className="text-slate-400 block text-xs font-bold uppercase">Year / Engine</span>
                                            <span className="font-semibold text-slate-800">{activeVehicle.year || 'N/A'} • {activeVehicle.cc ? `${(activeVehicle.cc / 1000).toFixed(1)}L (${activeVehicle.cc}cc)` : 'N/A'}</span>
                                        </div>
                                        <div>
                                            <span className="text-slate-400 block text-xs font-bold uppercase mb-1">Fuel Type</span>
                                            <div className="flex flex-col items-start gap-1.5">
                                                <span className={`font-bold text-xs px-2 py-0.5 rounded-md border ${
                                                    activeVehicle.fuelType === 'Diesel' ? 'bg-amber-100 text-amber-950 border-amber-300' :
                                                    activeVehicle.fuelType === 'Petrol' ? 'bg-blue-100 text-blue-950 border-blue-300' :
                                                    activeVehicle.fuelType === 'Hybrid' ? 'bg-emerald-100 text-emerald-950 border-emerald-300' :
                                                    activeVehicle.fuelType === 'Electric' ? 'bg-purple-100 text-purple-950 border-purple-300' :
                                                    'bg-slate-100 text-slate-700 border-slate-300'
                                                }`}>
                                                    {activeVehicle.fuelType || 'Not Specified'}
                                                </span>
                                                <select
                                                    value={activeVehicle.fuelType || ''}
                                                    onChange={e => handleFuelTypeOverride(e.target.value)}
                                                    className="text-[11px] bg-white border border-slate-300 rounded px-1.5 py-0.5 text-slate-700 font-semibold hover:border-slate-400 cursor-pointer outline-none"
                                                    title="Override or confirm fuel type (Diesel / Petrol / Hybrid / Electric)"
                                                >
                                                    <option value="">Select...</option>
                                                    <option value="Diesel">Diesel</option>
                                                    <option value="Petrol">Petrol</option>
                                                    <option value="Hybrid">Hybrid</option>
                                                    <option value="Electric">Electric</option>
                                                </select>
                                            </div>
                                        </div>
                                        <div>
                                            <span className="text-slate-400 block text-xs font-bold uppercase">MOT Status</span>
                                            <span className="font-semibold text-slate-800">{activeVehicle.nextMotDate ? `Due ${activeVehicle.nextMotDate}` : 'Valid'}</span>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* STACKED IN COLUMN 2: CLIENT DETAILS & VERIFICATION */}
                            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                                <div className="flex items-center justify-between">
                                    <h3 className="font-black text-slate-900 text-base flex items-center gap-2.5">
                                        <User size={22} className="text-indigo-600" />
                                        Client Record & Verification
                                    </h3>
                                    <div className="flex bg-slate-100 p-1.5 rounded-xl border border-slate-200">
                                        <button
                                            type="button"
                                            onClick={() => setClientType('existing')}
                                            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition ${clientType === 'existing' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                                        >
                                            Existing Client
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setClientType('new');
                                                setSelectedCustomer(null);
                                            }}
                                            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition ${clientType === 'new' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                                        >
                                            + Add New Client
                                        </button>
                                    </div>
                                </div>

                                {clientType === 'existing' ? (
                                    <div className="space-y-4">
                                        <div className="relative">
                                            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
                                            <input 
                                                type="text"
                                                placeholder="Search customer by name, telephone, or email..."
                                                value={customerSearch}
                                                onChange={(e) => setCustomerSearch(e.target.value)}
                                                className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                                            />
                                        </div>

                                        {customerSearchResults.length > 0 && (
                                            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-56 overflow-y-auto">
                                                {customerSearchResults.map(cust => (
                                                    <div 
                                                        key={cust.id}
                                                        onClick={() => {
                                                            setSelectedCustomer(cust);
                                                            setCustomerSearch(getCustomerDisplayName(cust));
                                                            setServiceReminderConsent(cust.serviceReminderConsent ?? true);
                                                            setMarketingConsent(cust.marketingConsent ?? false);
                                                            setDeclinedCommunication(cust.declinedCommunication ?? false);
                                                            setCommunicationPreference((cust.communicationPreference as any) || 'Email');

                                                            const v = vehicles.find(veh => veh.customerId === cust.id);
                                                            if (v) {
                                                                setSelectedVehicle(v);
                                                                setVrmInput(v.registration);
                                                                if (v.mileage) setCurrentMileage(v.mileage);
                                                            }
                                                        }}
                                                        className={`p-3.5 cursor-pointer hover:bg-indigo-50/70 flex items-center justify-between transition ${selectedCustomer?.id === cust.id ? 'bg-indigo-50 font-semibold' : ''}`}
                                                    >
                                                        <div>
                                                            <div className="text-sm font-bold text-slate-800">{getCustomerDisplayName(cust)}</div>
                                                            <div className="text-xs text-slate-500">{cust.phone || cust.mobile || 'No phone'} • {cust.email || 'No email'} • {cust.postcode || 'No postcode'}</div>
                                                        </div>
                                                        {selectedCustomer?.id === cust.id && <CheckCircle2 size={20} className="text-indigo-600" />}
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {selectedCustomer && (
                                            <div className="bg-emerald-50/70 border-2 border-emerald-300 rounded-xl p-4 text-sm text-emerald-950 flex flex-wrap items-center justify-between gap-4">
                                                <div>
                                                    <span className="font-bold text-base block text-emerald-900">{getCustomerDisplayName(selectedCustomer)}</span>
                                                    <span>{selectedCustomer.address || selectedCustomer.addressLine1 || 'No address'}, {selectedCustomer.postcode}</span>
                                                    <span className="mx-2">•</span>
                                                    <span>Tel: {selectedCustomer.phone || selectedCustomer.mobile || 'N/A'}</span>
                                                    <span className="mx-2">•</span>
                                                    <span>Email: {selectedCustomer.email || 'N/A'}</span>
                                                </div>
                                                <span className="bg-emerald-200 text-emerald-900 px-3 py-1 rounded-lg font-bold text-xs">
                                                    Verified Client on File
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    /* NEW CLIENT FORM WITH ENLARGED INPUTS */
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                        <div className="sm:col-span-1">
                                            <label className="block text-xs font-bold text-slate-700 mb-1">Title</label>
                                            <select 
                                                value={newTitle}
                                                onChange={e => setNewTitle(e.target.value)}
                                                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                                            >
                                                <option value="Mr">Mr</option>
                                                <option value="Mrs">Mrs</option>
                                                <option value="Ms">Ms</option>
                                                <option value="Miss">Miss</option>
                                                <option value="Dr">Dr</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">First Name *</label>
                                            <input 
                                                type="text" 
                                                value={newForename} 
                                                onChange={e => setNewForename(e.target.value)}
                                                placeholder="e.g. John" 
                                                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">Surname *</label>
                                            <input 
                                                type="text" 
                                                value={newSurname} 
                                                onChange={e => setNewSurname(e.target.value)}
                                                placeholder="e.g. Smith" 
                                                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">Mobile Phone *</label>
                                            <input 
                                                type="tel" 
                                                value={newMobile} 
                                                onChange={e => setNewMobile(e.target.value)}
                                                placeholder="e.g. 07700 900123" 
                                                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">Landline / Alternative Phone</label>
                                            <input 
                                                type="tel" 
                                                value={newPhone} 
                                                onChange={e => setNewPhone(e.target.value)}
                                                placeholder="e.g. 02380 000000" 
                                                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">Email Address *</label>
                                            <input 
                                                type="email" 
                                                value={newEmail} 
                                                onChange={e => setNewEmail(e.target.value)}
                                                placeholder="e.g. john.smith@example.com" 
                                                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                            />
                                        </div>

                                        {/* Postcode and Street Address */}
                                        <div className="sm:col-span-3 bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                                            <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                                                Address & Postcode Lookup
                                            </label>
                                            <div className="flex gap-3">
                                                <input 
                                                    type="text" 
                                                    value={newPostcode} 
                                                    onChange={e => setNewPostcode(e.target.value.toUpperCase())}
                                                    placeholder="POSTCODE" 
                                                    className="w-40 uppercase font-mono px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={handlePostcodeLookup}
                                                    disabled={isPostcodeLoading || !newPostcode.trim()}
                                                    className="px-5 py-2.5 bg-slate-800 text-white rounded-xl text-xs font-bold hover:bg-slate-900 disabled:opacity-50"
                                                >
                                                    {isPostcodeLoading ? 'Looking up...' : 'Find Address'}
                                                </button>
                                            </div>

                                            {addressOptions.length > 0 && (
                                                <select
                                                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                                                    onChange={(e) => {
                                                        const idx = parseInt(e.target.value, 10);
                                                        if (!isNaN(idx) && addressOptions[idx]) {
                                                            const addr = addressOptions[idx];
                                                            setNewAddressLine1(addr.street || addr.summaryAddress);
                                                            setNewCity(addr.postTown || '');
                                                        }
                                                    }}
                                                >
                                                    <option value="">Select address from {addressOptions.length} results...</option>
                                                    {addressOptions.map((opt, i) => (
                                                        <option key={i} value={i}>{opt.summaryAddress}</option>
                                                    ))}
                                                </select>
                                            )}

                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <input 
                                                    type="text" 
                                                    value={newAddressLine1} 
                                                    onChange={e => setNewAddressLine1(e.target.value)}
                                                    placeholder="Street Address (Line 1)" 
                                                    className="px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white"
                                                />
                                                <input 
                                                    type="text" 
                                                    value={newCity} 
                                                    onChange={e => setNewCity(e.target.value)}
                                                    placeholder="Town / City" 
                                                    className="px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm bg-white"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                                </div>
                            </div>

                                {/* GDPR & COMMUNICATION CONSENT BOX (FULL-WIDTH EQUAL-SIZE CARDS) */}
                                <div className="bg-slate-50 border-2 border-indigo-200/80 rounded-2xl p-4 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                                        <div className="flex items-center gap-2 text-indigo-950 font-bold text-sm">
                                            <ShieldCheck size={20} className="text-indigo-600" />
                                            <span>GDPR Compliance &amp; Communication Preferences</span>
                                        </div>
                                        {mode === 'receptionist' && !isSimplifiedMode && (
                                            <span className="text-xs text-indigo-700 italic font-serif">
                                                Script: &ldquo;May I confirm your preferred method for booking confirmations and annual MOT/service reminders?&rdquo;
                                            </span>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
                                        <div className="h-full min-h-[72px] p-3 bg-white rounded-xl border border-slate-200 flex flex-col justify-center">
                                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                                Preferred Channel
                                            </label>
                                            <select
                                                value={communicationPreference}
                                                onChange={e => setCommunicationPreference(e.target.value as any)}
                                                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-slate-50 font-semibold"
                                            >
                                                <option value="Email">Email</option>
                                                <option value="SMS">SMS</option>
                                                <option value="WhatsApp">WhatsApp</option>
                                                <option value="Phone">Phone Call</option>
                                                <option value="None">None</option>
                                            </select>
                                        </div>

                                        <div 
                                            onClick={() => handleConsentToggle('serviceReminder')}
                                            className="h-full min-h-[72px] flex items-center gap-3 p-3 bg-white rounded-xl border border-slate-200 cursor-pointer hover:border-indigo-400 select-none"
                                        >
                                            <input 
                                                type="checkbox" 
                                                checked={serviceReminderConsent} 
                                                onChange={() => {}} 
                                                className="w-4 h-4 text-indigo-600 rounded cursor-pointer shrink-0" 
                                            />
                                            <div className="min-w-0">
                                                <span className="text-xs font-bold text-slate-800 block leading-tight">Service &amp; MOT Reminders</span>
                                                <span className="text-[10px] text-slate-500 block leading-tight mt-0.5">Crucial safety &amp; due-date alerts</span>
                                            </div>
                                        </div>

                                        <div 
                                            onClick={() => handleConsentToggle('marketing')}
                                            className="h-full min-h-[72px] flex items-center gap-3 p-3 bg-white rounded-xl border border-slate-200 cursor-pointer hover:border-indigo-400 select-none"
                                        >
                                            <input 
                                                type="checkbox" 
                                                checked={marketingConsent} 
                                                onChange={() => {}} 
                                                className="w-4 h-4 text-indigo-600 rounded cursor-pointer shrink-0" 
                                            />
                                            <div className="min-w-0">
                                                <span className="text-xs font-bold text-slate-800 block leading-tight">Marketing &amp; Seasonal Offers</span>
                                                <span className="text-[10px] text-slate-500 block leading-tight mt-0.5">Workshop updates &amp; clinics</span>
                                            </div>
                                        </div>

                                        <div 
                                            onClick={() => handleConsentToggle('declined')}
                                            className="h-full min-h-[72px] flex items-center gap-3 p-3 bg-white rounded-xl border border-slate-200 cursor-pointer hover:border-red-400 select-none"
                                        >
                                            <input 
                                                type="checkbox" 
                                                checked={declinedCommunication} 
                                                onChange={() => {}} 
                                                className="w-4 h-4 text-red-600 rounded cursor-pointer shrink-0" 
                                            />
                                            <div className="min-w-0">
                                                <span className="text-xs font-bold text-red-800 block leading-tight">Declined Contact</span>
                                                <span className="text-[10px] text-red-500 block leading-tight mt-0.5">Opt out of all alerts</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>



                            {/* NEXT STEP BUTTON */}
                            <div className="flex justify-end pt-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (!bookingNotes && clientRequirement) {
                                            setBookingNotes(clientRequirement);
                                        }
                                        setCurrentStep(2);
                                    }}
                                    className="px-8 py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-black text-base shadow-lg transition flex items-center gap-3"
                                >
                                    Proceed to Service Matching
                                    <ArrowRight size={20} />
                                </button>
                            </div>
                        </div>
                    )}


                    {/* ======================================================== */}
                    {/* STEP 2: VEHICLE-SPECIFIC SERVICE MATCHING                */}
                    {/* ======================================================== */}
                    {currentStep === 2 && (
                        <div className="space-y-6 max-w-5xl mx-auto">

                            {/* RECEPTIONIST SCRIPT FOR PRESENTING TIERS (LARGER FONT) */}
                            {mode === 'receptionist' && !isSimplifiedMode && (
                                <div className="bg-amber-50/80 border-2 border-amber-300 rounded-2xl p-5 shadow-sm">
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-xs font-black uppercase tracking-wider text-amber-900 flex items-center gap-2">
                                            <Volume2 size={18} className="text-amber-700" />
                                            [What to Say: Baseline Presentation Strategy]
                                        </span>
                                        <button 
                                            onClick={() => handleCopyScript(step2SpokenScript, 'step2-script')}
                                            className="text-amber-800 hover:text-amber-950 px-2.5 py-1 text-xs font-bold flex items-center gap-1.5 hover:bg-amber-200 rounded-lg transition"
                                        >
                                            {copiedScript === 'step2-script' ? <Check size={16} className="text-emerald-700" /> : <Copy size={16} />}
                                            <span>Copy Script</span>
                                        </button>
                                    </div>
                                    <p className="text-base sm:text-lg italic text-amber-950 font-serif leading-relaxed">
                                        &ldquo;{step2SpokenScript}&rdquo;
                                    </p>
                                </div>
                            )}

                            {/* SERVICE SOURCE SELECTION TABS */}
                            <div>
                                <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                                    <div className="flex items-center gap-3">
                                        <div className="p-2.5 bg-indigo-100 text-indigo-700 rounded-xl">
                                            <Layers size={22} />
                                        </div>
                                        <div>
                                            <h3 className="font-black text-slate-900 text-xl">Service Packages from Database</h3>
                                            <span className="text-xs text-slate-500">
                                                Active Vehicle: <strong className="text-slate-800">{activeVehicle.make || 'Vehicle'} {activeVehicle.model || ''}</strong>
                                            </span>
                                        </div>
                                    </div>

                                    <div className="flex bg-slate-200/80 p-1.5 rounded-2xl border border-slate-300 shadow-inner">
                                        <button
                                            type="button"
                                            onClick={() => setServiceSourceTab('matched')}
                                            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                                                serviceSourceTab === 'matched'
                                                    ? 'bg-white text-indigo-950 shadow-sm'
                                                    : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                        >
                                            <Sparkles size={15} />
                                            Matched & Universal ({makeMatchedPackages.length + universalPackages.length})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setServiceSourceTab('all-dms')}
                                            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                                                serviceSourceTab === 'all-dms'
                                                    ? 'bg-white text-indigo-950 shadow-sm'
                                                    : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                        >
                                            <Wrench size={15} />
                                            All Database Packages ({servicePackages.length})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setServiceSourceTab('custom')}
                                            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                                                serviceSourceTab === 'custom'
                                                    ? 'bg-white text-indigo-950 shadow-sm'
                                                    : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                        >
                                            <Plus size={15} />
                                            Custom / Manual Quote
                                        </button>
                                    </div>
                                </div>

                                {/* Cross-Entity Package Visibility Bar */}
                                {businessEntities.filter(e => e.id !== selectedEntity.id).length > 0 && (
                                    <div className="mb-4 p-3 bg-white border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-bold text-slate-600">
                                                Showing <strong className="text-slate-900">{selectedEntity.name}</strong> packages. Add other entity:
                                            </span>
                                            {businessEntities
                                                .filter(e => e.id !== selectedEntity.id)
                                                .map(ent => {
                                                    const isIncluded = includedOtherEntityIds.includes(ent.id);
                                                    return (
                                                        <button
                                                            key={ent.id}
                                                            type="button"
                                                            onClick={() =>
                                                                setIncludedOtherEntityIds(prev =>
                                                                    prev.includes(ent.id)
                                                                        ? prev.filter(id => id !== ent.id)
                                                                        : [...prev, ent.id]
                                                                )
                                                            }
                                                            className={`px-2.5 py-1 rounded-lg font-bold border transition flex items-center gap-1 ${
                                                                isIncluded
                                                                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                                                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                                                            }`}
                                                        >
                                                            {isIncluded ? <Check size={12} /> : <Plus size={12} />}
                                                            <span>{ent.name}</span>
                                                        </button>
                                                    );
                                                })}
                                        </div>
                                        {includedOtherEntityIds.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => setIncludedOtherEntityIds([])}
                                                className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline"
                                            >
                                                Reset to {selectedEntity.shortCode || selectedEntity.name} only
                                            </button>
                                        )}
                                    </div>
                                )}

                                {clientRequirement.trim() && (
                                    <div className="mb-4 p-3.5 bg-indigo-50/90 border border-indigo-200 rounded-2xl flex items-center justify-between gap-3 text-xs shadow-xs">
                                        <div className="flex items-center gap-2.5">
                                            <div className="p-1.5 bg-indigo-600 text-white rounded-lg">
                                                <Sparkles size={14} />
                                            </div>
                                            <span className="text-slate-700">
                                                Packages prioritised for customer requirement: <strong className="text-indigo-950 font-bold">&ldquo;{clientRequirement}&rdquo;</strong>
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setClientRequirement('')}
                                            className="text-xs text-indigo-700 hover:text-indigo-950 font-bold underline px-2 py-1"
                                        >
                                            Show All Packages
                                        </button>
                                    </div>
                                )}

                                {/* TAB 1: MATCHED & UNIVERSAL PACKAGES */}
                                {serviceSourceTab === 'matched' && (() => {
                                    const filterPackageBySearchAndTier = (pkg: ServicePackage) => {
                                        if (packageSearchTerm.trim()) {
                                            const term = packageSearchTerm.toLowerCase();
                                            const text = `${pkg.name || ''} ${pkg.description || ''} ${pkg.applicableModel || ''} ${pkg.applicableVariant || ''}`.toLowerCase();
                                            if (!text.includes(term)) return false;
                                        }
                                        if (tierFilter !== 'all') {
                                            const text = `${pkg.name || ''} ${pkg.description || ''}`.toLowerCase();
                                            if (!text.includes(tierFilter)) return false;
                                        }
                                        return true;
                                    };

                                    const renderPackageCard = (pkg: ServicePackage) => {
                                        const isSelected = selectedPackageIds.includes(pkg.id) && !isCustomManualPackage;
                                        const laborHours = extractLaborHours(pkg, 1.5);
                                        const highlights = extractHighlights(pkg, [pkg.description || 'Full Workshop Service Package']);
                                        const spMatch = scoredPackages.find(s => s.pkg.id === pkg.id);
                                        const isNarrativeMatch = spMatch?.narrativeMatched;

                                        return (
                                            <div
                                                key={pkg.id}
                                                onClick={() => togglePackageSelection(pkg.id)}
                                                className={`rounded-3xl p-5 border-2 cursor-pointer transition-all flex flex-col justify-between ${
                                                    isSelected
                                                        ? 'border-indigo-600 bg-indigo-50/70 shadow-lg ring-4 ring-indigo-500/20'
                                                        : isNarrativeMatch
                                                            ? 'border-emerald-400 bg-emerald-50/30 hover:border-emerald-500 ring-2 ring-emerald-400/20'
                                                            : 'border-slate-200 bg-white hover:border-slate-300'
                                                }`}
                                            >
                                                <div>
                                                    <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded border ${spMatch?.badgeColor || 'bg-slate-100 text-slate-800 border-slate-300'}`}>
                                                                {spMatch?.gradeLabel || (pkg.applicableMake ? `Verified ${pkg.applicableMake}` : 'Universal')}
                                                            </span>
                                                            {pkg.entityId && pkg.entityId !== 'all' && pkg.entityId !== selectedEntity.id && (
                                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-purple-50 text-purple-800 border-purple-200">
                                                                    {businessEntities.find(e => e.id === pkg.entityId)?.name || 'Other Entity'}
                                                                </span>
                                                            )}
                                                            {isNarrativeMatch && (
                                                                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-indigo-600 text-white shadow-2xs">
                                                                    ★ Matched Requirement
                                                                </span>
                                                            )}
                                                        </div>
                                                        <span className="text-xs text-slate-500 font-bold">{laborHours} hrs</span>
                                                    </div>
                                                    {spMatch?.fuelConflict && (
                                                        <div className="mb-2 p-1.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold flex items-center gap-1.5">
                                                            <AlertTriangle size={13} className="text-amber-600 flex-shrink-0" />
                                                            <span>{spMatch.fuelConflictNotice || 'Fuel type mismatch with vehicle'}</span>
                                                        </div>
                                                    )}
                                                    <h4 className="font-black text-lg text-slate-900 mt-1">{pkg.name}</h4>
                                                    <p className="text-xs text-slate-500 mb-3">{pkg.description || `Package #${pkg.id}`}</p>

                                                    <div className="text-2xl font-black text-slate-900 mb-4 font-mono">
                                                        {formatCurrency(pkg.totalPrice || 0)}
                                                        <span className="text-xs font-normal text-slate-500 ml-1">inc VAT</span>
                                                    </div>

                                                    <div className="space-y-1.5 text-xs text-slate-700">
                                                        {highlights.map((h, i) => (
                                                            <div key={i} className="flex items-start gap-2">
                                                                <Check size={14} className="text-emerald-600 mt-0.5 flex-shrink-0" />
                                                                <span className="line-clamp-1">{h}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>

                                                <button
                                                    type="button"
                                                    className={`mt-6 w-full py-2.5 rounded-xl text-xs font-black transition ${
                                                        isSelected
                                                            ? 'bg-indigo-600 text-white shadow-md'
                                                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                                    }`}
                                                >
                                                    {isSelected ? 'Selected Package' : 'Select Package'}
                                                </button>
                                            </div>
                                        );
                                    };

                                    const displayedExactPkgs = exactMatchedPackages.filter(filterPackageBySearchAndTier);
                                    const displayedModelPkgs = modelMatchedPackages.filter(filterPackageBySearchAndTier);
                                    const displayedOtherPkgs = otherMakePackages.filter(filterPackageBySearchAndTier);
                                    const displayedMakePkgs = makeMatchedPackages.filter(filterPackageBySearchAndTier);
                                    const displayedUniversalPkgs = universalPackages.filter(filterPackageBySearchAndTier);

                                    return (
                                        <div className="space-y-6">
                                            {/* SEARCH AND TIER FILTER CONTROLS */}
                                            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                                                <div className="relative flex-1">
                                                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                                                    <input
                                                        type="text"
                                                        placeholder="Search matching packages by name, tier, or keyword..."
                                                        value={packageSearchTerm}
                                                        onChange={e => setPackageSearchTerm(e.target.value)}
                                                        className="w-full pl-10 pr-16 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500"
                                                    />
                                                    {packageSearchTerm && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setPackageSearchTerm('')}
                                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 hover:text-slate-600 font-bold"
                                                        >
                                                            Clear
                                                        </button>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                                                    {[
                                                        { id: 'all', label: 'All Tiers' },
                                                        { id: 'bronze', label: '🥉 Bronze' },
                                                        { id: 'silver', label: '🥈 Silver' },
                                                        { id: 'gold', label: '🥇 Gold' },
                                                        { id: 'minor', label: 'Minor' },
                                                        { id: 'major', label: 'Major' }
                                                    ].map(t => (
                                                        <button
                                                            key={t.id}
                                                            type="button"
                                                            onClick={() => setTierFilter(t.id as any)}
                                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition ${
                                                                tierFilter === t.id
                                                                    ? 'bg-indigo-600 text-white shadow-2xs'
                                                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                                            }`}
                                                        >
                                                            {t.label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>

                                            {/* GRADE 1: EXACT MODEL & VARIANT MATCHES (100% SPEC COMPATIBILITY) */}
                                            {displayedExactPkgs.length > 0 && (
                                                <div className="space-y-4">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-xs font-black uppercase tracking-wider text-emerald-950 bg-emerald-100 px-3 py-1 rounded-lg border border-emerald-400 shadow-2xs flex items-center gap-1.5">
                                                                <Sparkles size={13} className="text-emerald-700" />
                                                                ★ Exact Matches for {activeVehicle.make} {activeVehicle.model || ''} {activeVehicle.fuelType ? `(${activeVehicle.fuelType})` : ''}
                                                            </span>
                                                            <span className="text-xs text-slate-500 font-bold">
                                                                ({displayedExactPkgs.length} packages verified)
                                                            </span>
                                                        </div>
                                                        {clientRequirement && (
                                                            <span className="text-xs text-indigo-700 font-semibold hidden md:inline">
                                                                Prioritised for: &ldquo;{clientRequirement}&rdquo;
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                                        {displayedExactPkgs.map(renderPackageCard)}
                                                    </div>
                                                </div>
                                            )}

                                            {/* GRADE 2: CLOSE MODEL MATCHES (DIFFERENT TRIM / FUEL SPECIFICATION) */}
                                            {displayedModelPkgs.length > 0 && (
                                                <div className="space-y-4 pt-3 border-t border-slate-200">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-xs font-black uppercase tracking-wider text-blue-950 bg-blue-100 px-3 py-1 rounded-lg border border-blue-400 shadow-2xs">
                                                                Model Matches ({activeVehicle.make} {activeVehicle.model || ''})
                                                            </span>
                                                            <span className="text-xs text-slate-500 font-semibold">
                                                                ({displayedModelPkgs.length} alternative trim or fuel variants)
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                                        {displayedModelPkgs.map(renderPackageCard)}
                                                    </div>
                                                </div>
                                            )}

                                            {/* GRADE 3: OTHER MAKE PACKAGES (COLLAPSIBLE TO AVOID CLUTTERING VIEW) */}
                                            {otherMakePackages.length > 0 && (
                                                <div className="pt-3 border-t border-slate-200">
                                                    <div className="flex items-center justify-between mb-3">
                                                        <button
                                                            type="button"
                                                            onClick={() => setShowOtherMakePackages(prev => !prev)}
                                                            className="flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3.5 py-2 rounded-xl transition"
                                                        >
                                                            {showOtherMakePackages ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                                            <span>{showOtherMakePackages ? 'Hide' : 'Show'} Other {activeVehicle.make} Models ({displayedOtherPkgs.length})</span>
                                                        </button>
                                                        <span className="text-[11px] text-slate-400">
                                                            Other models in {activeVehicle.make} catalog
                                                        </span>
                                                    </div>

                                                    {showOtherMakePackages && (
                                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                                            {displayedOtherPkgs.map(renderPackageCard)}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {/* FALLBACK IF NO EXACT OR MODEL MATCHES FOUND */}
                                            {displayedExactPkgs.length === 0 && displayedModelPkgs.length === 0 && (
                                                displayedMakePkgs.length > 0 ? (
                                                    /* FALLBACK MAKE PACKAGES (IF VEHICLE MODEL IS UNKNOWN/GENERIC) */
                                                    <div className="space-y-3">
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-xs font-black uppercase tracking-wider text-emerald-800 bg-emerald-100 px-2.5 py-1 rounded-md border border-emerald-300">
                                                                Matched to {activeVehicle.make}
                                                            </span>
                                                            <span className="text-xs text-slate-500 font-semibold">
                                                                ({displayedMakePkgs.length} packages found in database)
                                                            </span>
                                                        </div>

                                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                                            {displayedMakePkgs.map(renderPackageCard)}
                                                        </div>
                                                    </div>
                                                ) : (
                                                <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-amber-950">
                                                    <div className="flex items-start gap-3">
                                                        <AlertCircle size={20} className="text-amber-600 mt-0.5 flex-shrink-0" />
                                                        <div>
                                                            <span className="font-bold text-sm block">
                                                                No make-specific service packages in database for {activeVehicle.make || 'this make'}
                                                            </span>
                                                            <span className="text-xs text-amber-800">
                                                                Packages are not fabricated or made up. You can choose from your universal workshop packages below, browse all catalogue packages, or quote a custom service.
                                                            </span>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setServiceSourceTab('all-dms')}
                                                        className="px-3.5 py-2 bg-amber-700 hover:bg-amber-800 text-white rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center gap-1.5 shadow-sm"
                                                    >
                                                        <Search size={14} />
                                                        Browse All Packages
                                                    </button>
                                                </div>
                                                )
                                            )}

                                            {/* UNIVERSAL PACKAGES */}
                                            {universalPackages.length > 0 && (
                                                <div className="space-y-3 pt-2">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-xs font-black uppercase tracking-wider text-slate-700 bg-slate-200 px-2.5 py-1 rounded-md">
                                                            Universal Workshop Packages
                                                        </span>
                                                        <span className="text-xs text-slate-500 font-semibold">
                                                            (Applicable to all vehicles)
                                                        </span>
                                                    </div>

                                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                                        {universalPackages.filter(filterPackageBySearchAndTier).map(renderPackageCard)}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}

                                {/* TAB 2: ALL WORKSHOP PACKAGES CATALOGUE */}
                                {serviceSourceTab === 'all-dms' && (
                                    <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <div className="relative flex-1 min-w-[240px]">
                                                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                                                <input 
                                                    type="text" 
                                                    placeholder="Search database packages by name, make, model..."
                                                    value={packageSearchTerm}
                                                    onChange={e => setPackageSearchTerm(e.target.value)}
                                                    className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                                />
                                            </div>

                                            <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700 select-none bg-slate-100 hover:bg-slate-200 px-3.5 py-2.5 rounded-xl border border-slate-200 transition">
                                                <input 
                                                    type="checkbox"
                                                    checked={filterCompatibleOnly}
                                                    onChange={e => setFilterCompatibleOnly(e.target.checked)}
                                                    className="w-4 h-4 text-indigo-600 rounded"
                                                />
                                                <span>Filter: {activeVehicle.make || 'Compatible'} Only</span>
                                            </label>

                                            <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
                                                Showing {scoredPackages.filter(sp => (!filterCompatibleOnly || isPackageCompatible(sp.pkg)) && (!packageSearchTerm || (sp.pkg.name || '').toLowerCase().includes(packageSearchTerm.toLowerCase()))).length} Packages
                                            </span>
                                        </div>

                                        <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto border border-slate-200 rounded-2xl">
                                            {scoredPackages
                                                .filter(sp => (!filterCompatibleOnly || isPackageCompatible(sp.pkg)) && (!packageSearchTerm || (sp.pkg.name || '').toLowerCase().includes(packageSearchTerm.toLowerCase())))
                                                .map(({ pkg, score, matchType, color }) => {
                                                    const isSelected = selectedPackageIds.includes(pkg.id) && !isCustomManualPackage;
                                                    return (
                                                        <div 
                                                            key={pkg.id}
                                                            onClick={() => togglePackageSelection(pkg.id)}
                                                            className={`p-4 flex flex-wrap items-center justify-between gap-4 cursor-pointer hover:bg-indigo-50/60 transition ${
                                                                isSelected ? 'bg-indigo-50/90 border-l-4 border-indigo-600' : ''
                                                            }`}
                                                        >
                                                            <div className="flex-1 min-w-[200px]">
                                                                <div className="flex items-center gap-2 mb-1">
                                                                    <h4 className="font-bold text-slate-900 text-sm">{pkg.name}</h4>
                                                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${color}`}>
                                                                        {matchType}
                                                                    </span>
                                                                </div>
                                                                <p className="text-xs text-slate-500 line-clamp-1">{pkg.description || 'Full Workshop Service Package'}</p>
                                                                <div className="text-[11px] text-slate-400 mt-1">
                                                                    {pkg.costItems?.length ? `${pkg.costItems.length} items included` : 'Package flat rate'} • Bay: {pkg.applicableMake || 'All Makes'} • <span className="font-bold text-slate-600">Labour: {extractLaborHours(pkg, 1.5)} hrs</span>
                                                                </div>
                                                            </div>

                                                            <div className="flex items-center gap-4">
                                                                <div className="text-right">
                                                                    <span className="text-lg font-black text-slate-900 font-mono block">
                                                                        {formatCurrency(pkg.totalPrice || 0)}
                                                                    </span>
                                                                    <span className="text-[10px] text-slate-400">inc VAT</span>
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                                                                        isSelected ? 'bg-indigo-600 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                                                    }`}
                                                                >
                                                                    {isSelected ? 'Selected' : 'Select'}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                        </div>
                                    </div>
                                )}

                                {/* TAB 3: CUSTOM / MANUAL QUOTE */}
                                {serviceSourceTab === 'custom' && (
                                    <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
                                        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                                            <Plus size={20} className="text-purple-600" />
                                            <div>
                                                <h4 className="font-bold text-slate-900 text-base">Custom Service Quote</h4>
                                                <p className="text-xs text-slate-500">
                                                    Enter a bespoke or uncatalogued service agreed with the customer.
                                                </p>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                            <div className="sm:col-span-2">
                                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                                    Service Description
                                                </label>
                                                <input 
                                                    type="text"
                                                    value={customManualName}
                                                    onChange={e => setCustomManualName(e.target.value)}
                                                    placeholder={`e.g. ${activeVehicle.make || 'Vehicle'} Annual Service & Health Check`}
                                                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-purple-500"
                                                />
                                            </div>

                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                                    Gross Price (inc VAT)
                                                </label>
                                                <div className="relative">
                                                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">£</span>
                                                    <input 
                                                        type="number"
                                                        value={customManualPrice || ''}
                                                        onChange={e => setCustomManualPrice(Number(e.target.value))}
                                                        placeholder="250"
                                                        className="w-full pl-8 pr-3 py-2.5 border border-slate-300 rounded-xl text-sm font-mono font-bold outline-none focus:ring-2 focus:ring-purple-500"
                                                    />
                                                </div>
                                            </div>

                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                                    Estimated Workshop Labor Hours
                                                </label>
                                                <input 
                                                    type="number"
                                                    step="0.5"
                                                    value={customManualHours || ''}
                                                    onChange={e => setCustomManualHours(Number(e.target.value))}
                                                    placeholder="2.0"
                                                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-mono font-bold outline-none focus:ring-2 focus:ring-purple-500"
                                                />
                                            </div>
                                        </div>

                                        <div className="pt-2 flex justify-end">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setIsCustomManualPackage(true);
                                                    setSelectedPackageId('');
                                                    toast.success('Custom service quote set!');
                                                }}
                                                className={`px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                                                    isCustomManualPackage
                                                        ? 'bg-purple-600 text-white shadow-md'
                                                        : 'bg-purple-100 text-purple-900 hover:bg-purple-200'
                                                }`}
                                            >
                                                <Check size={16} />
                                                {isCustomManualPackage ? 'Custom Service Active' : 'Use This Custom Quote'}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* NAVIGATION BUTTONS */}
                            <div className="flex justify-between pt-4">
                                <button
                                    type="button"
                                    onClick={() => setCurrentStep(1)}
                                    className="px-6 py-3 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl font-bold text-sm transition flex items-center gap-2"
                                >
                                    <ChevronLeft size={18} />
                                    Back to Client
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setCurrentStep(3)}
                                    className="px-8 py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-black text-base shadow-lg transition flex items-center gap-2"
                                >
                                    Proceed to Upsells & Bundles
                                    <ArrowRight size={20} />
                                </button>
                            </div>
                        </div>
                    )}


                    {/* ======================================================== */}
                    {/* STEP 3: UPSELL & BUNDLE LOGIC (EXPANDED GUIDANCE)        */}
                    {/* ======================================================== */}
                    {currentStep === 3 && (
                        <div className="space-y-6 max-w-5xl mx-auto">
                            
                            {/* EXPLICIT [RECEPTIONIST UPSELL GUIDANCE] BLOCK */}
                            {mode === 'receptionist' && !isSimplifiedMode && (
                                <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-950 text-white rounded-3xl p-6 border-2 border-indigo-700/60 shadow-2xl space-y-5">
                                    <div className="flex items-center justify-between border-b border-indigo-800 pb-3">
                                        <div className="flex items-center gap-3">
                                            <Sparkles className="text-amber-400" size={24} />
                                            <h3 className="font-black text-amber-300 text-lg uppercase tracking-wider">
                                                [RECEPTIONIST UPSELL GUIDANCE]
                                            </h3>
                                        </div>
                                        <span className="text-xs font-mono text-indigo-300 bg-indigo-900/60 px-3 py-1 rounded-full border border-indigo-700">
                                            Internal Strategy • Maximise Order Value
                                        </span>
                                    </div>

                                    {/* 1. Age & Mileage Triggers */}
                                    <div className="bg-indigo-900/40 border border-indigo-700/50 rounded-2xl p-4 space-y-2">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-2">
                                                <Clock size={16} />
                                                1. Age & Mileage Trigger Pitch
                                            </span>
                                            <button 
                                                onClick={() => handleCopyScript(`"Based on your vehicle being ${vehicleAge} years old with ${currentMileage.toLocaleString()} miles, it is critically due for a ${recommendedTier.toUpperCase()} service interval because spark plugs, microfilters, and air elements reach strict manufacturer lifespan thresholds."`, 'trigger-script')}
                                                className="text-indigo-200 hover:text-white px-2 py-1 text-xs font-bold flex items-center gap-1 hover:bg-indigo-800 rounded transition"
                                            >
                                                {copiedScript === 'trigger-script' ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                                                <span>Copy Script</span>
                                            </button>
                                        </div>
                                        <p className="text-sm sm:text-base text-indigo-100 italic font-serif leading-relaxed">
                                            &ldquo;Based on this vehicle being <strong>{vehicleAge} years old / {currentMileage.toLocaleString()} miles</strong>, it is due for a <strong>{recommendedTier.toUpperCase()}</strong> service because spark plugs and cabin microfilters are critically required at this interval to safeguard fuel efficiency.&rdquo;
                                        </p>
                                    </div>

                                    {/* 2. Done Together Bundle Efficiencies */}
                                    <div className="bg-indigo-900/40 border border-indigo-700/50 rounded-2xl p-4 space-y-2">
                                        <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-2">
                                            <Wrench size={16} />
                                            2. The &ldquo;Done Together&rdquo; Bundle Discount Rationale
                                        </span>
                                        <p className="text-xs sm:text-sm text-indigo-100 leading-relaxed">
                                            Highlight bundle labor efficiencies: When a car is already elevated on a two-post lift with undertrays and wheels off for brake inspection, bleeding the brake fluid or conducting an MOT takes half the logistical setup time. Offer the discounted rate (£75 vs £95) as an exclusive reward for booking together today.
                                        </p>
                                    </div>

                                    {/* 3. Preventative Maintenance Wear-and-Tear Checks */}
                                    <div className="bg-indigo-900/40 border border-indigo-700/50 rounded-2xl p-4 space-y-2">
                                        <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-2">
                                            <AlertTriangle size={16} />
                                            3. Preventative Maintenance Recommendations
                                        </span>
                                        <ul className="text-xs sm:text-sm text-indigo-200 space-y-1.5 list-disc pl-5">
                                            {vehicleAge >= 5 && (
                                                <li><strong className="text-white">Timing / Auxiliary Belts:</strong> Vehicle is {vehicleAge} years old; remind client of rubber degradation and catastrophic valve clash risk.</li>
                                            )}
                                            <li><strong className="text-white">Brake Fluid Moisture:</strong> Fluid is hygroscopic; absorbs 2-3% water every 24 months, which drops the boiling point and lengthens stopping distances.</li>
                                            <li><strong className="text-white">Coolant Additives:</strong> Organic acid technology (OAT) corrosion inhibitors exhaust over 4 years; recommend flush to preserve radiator and water pump seals.</li>
                                        </ul>
                                    </div>
                                </div>
                            )}

                            {/* DIRECT SILVER / GOLD UPGRADE SWITCHER ON STEP 3 */}
                            {effectiveConfig.showServiceTierUpgrade && tierUpgradeOptions.length > 0 && (
                                <div className="bg-amber-50/90 border-2 border-amber-300 rounded-3xl p-4 sm:p-5 shadow-sm space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-xs font-black uppercase tracking-wider text-amber-950 flex items-center gap-2">
                                            <Sparkles size={16} className="text-amber-600" />
                                            Switch Base Service to Silver / Gold (If Client Accepts Pitch)
                                        </span>
                                        <span className="text-[11px] font-semibold text-amber-800">
                                            Replaces current base service while keeping any other selected items
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {tierUpgradeOptions.map(({ pkg, baseServiceIds }) => (
                                            <button
                                                key={pkg.id}
                                                type="button"
                                                onClick={() => {
                                                    const replaceSet = new Set(baseServiceIds);
                                                    setSelectedPackageIds(prev => [
                                                        ...prev.filter(id => !replaceSet.has(id)),
                                                        pkg.id
                                                    ]);
                                                    toast.success(`Switched base service to ${pkg.name} (${formatCurrency(pkg.totalPrice || 0)})`);
                                                }}
                                                className="inline-flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-amber-100 border-2 border-amber-400 text-amber-950 rounded-xl text-xs font-black shadow-xs transition"
                                            >
                                                <span>Switch to {pkg.name}</span>
                                                <span className="px-1.5 py-0.5 bg-amber-200/80 rounded text-[11px] font-mono">
                                                    {formatCurrency(pkg.totalPrice || 0)} • {extractLaborHours(pkg, 1.5)}h
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* SMART PACKAGE UPGRADE RECOMMENDATION (SILVER / GOLD OPTIMIZER) */}
                            {bestUpgradeRecommendation && (
                                <div className="bg-emerald-50 border-2 border-emerald-400 rounded-3xl p-5 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
                                    <div className="space-y-1">
                                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-black uppercase tracking-wider">
                                            <Sparkles size={12} />
                                            Better Bundle Detected • Save {formatCurrency(bestUpgradeRecommendation.savings)}
                                        </div>
                                        <h4 className="text-base font-black text-emerald-950">
                                            Upgrade to {bestUpgradeRecommendation.pkg.name} ({formatCurrency(bestUpgradeRecommendation.pkg.totalPrice || 0)})
                                        </h4>
                                        <p className="text-xs sm:text-sm text-emerald-900">
                                            Already includes{' '}
                                            <strong>
                                                {[
                                                    ...selectedPackages
                                                        .filter(p => bestUpgradeRecommendation.replacedPackageIds.includes(p.id))
                                                        .slice(1)
                                                        .map(p => p.name),
                                                    ...bestUpgradeRecommendation.includedAddons.map(a => a.name)
                                                ].join(' & ') || 'your selected service items'}
                                            </strong>{' '}
                                            — total drops from{' '}
                                            <span className="line-through font-semibold">{formatCurrency(pricingSummary.totalGross)}</span> to{' '}
                                            <strong className="text-emerald-950">{formatCurrency(bestUpgradeRecommendation.upgradedTotal)}</strong>!
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const replacedSet = new Set(bestUpgradeRecommendation.replacedPackageIds);
                                            const includedIds = new Set(bestUpgradeRecommendation.includedAddons.map(a => a.id));
                                            setSelectedPackageIds(prev => [
                                                ...prev.filter(id => !replacedSet.has(id)),
                                                bestUpgradeRecommendation.pkg.id
                                            ]);
                                            setSelectedAddonIds(prev => prev.filter(id => !includedIds.has(id)));
                                            setAppliedPackageSavings(prev => prev + bestUpgradeRecommendation.savings);
                                            toast.success(`Upgraded to ${bestUpgradeRecommendation.pkg.name} — saved ${formatCurrency(bestUpgradeRecommendation.savings)}!`);
                                        }}
                                        className="px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black text-xs sm:text-sm shadow-md transition whitespace-nowrap flex items-center gap-2 self-start md:self-center"
                                    >
                                        <CheckCircle2 size={16} />
                                        <span>Switch &amp; Save {formatCurrency(bestUpgradeRecommendation.savings)}</span>
                                    </button>
                                </div>
                            )}

                            {/* BUNDLE ADD-ON CHECKLIST */}
                            <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-5">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h3 className="font-black text-slate-900 text-xl flex items-center gap-2.5">
                                            <Sparkles size={24} className="text-amber-500" />
                                            {effectiveConfig.upsellSectionTitle}
                                        </h3>
                                        <p className="text-sm text-slate-500 mt-0.5">
                                            {effectiveConfig.upsellSectionSubtitle}
                                        </p>
                                    </div>
                                    {pricingSummary.totalSavings > 0 && (
                                        <span className="bg-emerald-100 text-emerald-900 border border-emerald-300 px-4 py-1.5 rounded-full text-sm font-black shadow-xs">
                                            Customer Saves £{pricingSummary.totalSavings.toFixed(2)}
                                        </span>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 gap-3.5">
                                    {availableUpsellBundles.map(addon => {
                                        const isSelected = selectedAddonIds.includes(addon.id);
                                        const contextText = `${activeVehicle.make || ''} ${activeVehicle.model || ''} ${clientRequirement || ''}`.toLowerCase();
                                        const matchesKeyword = Boolean((addon as BookingScriptAddon).matchKeywords?.some(kw => contextText.includes(kw.toLowerCase())));
                                        const isRecommended = matchesKeyword || ('recommendedIf' in addon && typeof addon.recommendedIf === 'function' ? addon.recommendedIf(vehicleAge, currentMileage, activeVehicle.fuelType) : false);

                                        return (
                                            <div 
                                                key={addon.id}
                                                onClick={() => toggleAddon(addon.id)}
                                                className={`p-5 rounded-2xl border-2 cursor-pointer transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${
                                                    isSelected 
                                                        ? 'border-indigo-600 bg-indigo-50/60 shadow-sm' 
                                                        : 'border-slate-200 bg-white hover:border-slate-300'
                                                }`}
                                            >
                                                <div className="flex items-start gap-4">
                                                    <div className={`mt-0.5 p-1 rounded-md ${isSelected ? 'text-indigo-600' : 'text-slate-400'}`}>
                                                        {isSelected ? <CheckSquare size={24} /> : <Square size={24} />}
                                                    </div>
                                                    <div>
                                                        <div className="flex items-center gap-2.5">
                                                            <h4 className="font-bold text-slate-900 text-base">{addon.name}</h4>
                                                            {isRecommended && (
                                                                <span className="bg-amber-100 text-amber-900 text-xs font-bold px-2.5 py-0.5 rounded-full">
                                                                    Recommended
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="text-sm text-slate-600 mb-1.5">{addon.description}</p>
                                                        
                                                        {mode === 'receptionist' && !isSimplifiedMode && (
                                                            <div className="mt-2.5 bg-amber-50 text-amber-950 p-2.5 rounded-xl text-xs sm:text-sm font-serif italic border border-amber-200">
                                                                <span className="font-sans font-bold not-italic text-amber-900 block text-[11px] uppercase">Pitch Script:</span>
                                                                &ldquo;{addon.script}&rdquo;
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="flex md:flex-col items-end justify-between w-full md:w-auto flex-shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                                                    <div className="text-right">
                                                        <span className="text-sm line-through text-slate-400 block font-mono">
                                                            £{addon.standalonePrice.toFixed(2)}
                                                        </span>
                                                        <span className="text-xl font-black text-indigo-950 font-mono">
                                                            £{addon.bundledPrice.toFixed(2)}
                                                        </span>
                                                    </div>
                                                    <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200 mt-1">
                                                        Save £{(addon.standalonePrice - addon.bundledPrice).toFixed(2)}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* NAVIGATION BUTTONS */}
                            <div className="flex justify-between pt-4">
                                <button
                                    type="button"
                                    onClick={() => setCurrentStep(2)}
                                    className="px-6 py-3 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl font-bold text-sm transition flex items-center gap-2"
                                >
                                    <ChevronLeft size={18} />
                                    Back to Services
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setCurrentStep(4)}
                                    className="px-8 py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-black text-base shadow-lg transition flex items-center gap-2"
                                >
                                    Proceed to Confirmation
                                    <ArrowRight size={20} />
                                </button>
                            </div>
                        </div>
                    )}


                    {/* ======================================================== */}
                    {/* STEP 4: DATE SELECTION & BOOKING CONFIRMATION            */}
                    {/* ======================================================== */}
                    {currentStep === 4 && (
                        <div className="space-y-6 max-w-5xl mx-auto">
                            
                            {/* RECEPTIONIST CLOSING SCRIPT (LARGER TYPE) */}
                            {mode === 'receptionist' && !isSimplifiedMode && (
                                <div className="bg-amber-50/80 border-2 border-amber-300 rounded-2xl p-5 shadow-sm">
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-xs font-black uppercase tracking-wider text-amber-900 flex items-center gap-2">
                                            <Volume2 size={18} className="text-amber-700" />
                                            [What to Say: Closing the Booking]
                                        </span>
                                        <button 
                                            onClick={() => handleCopyScript(step4SpokenScript, 'step4-script')}
                                            className="text-amber-800 hover:text-amber-950 px-2.5 py-1 text-xs font-bold flex items-center gap-1.5 hover:bg-amber-200 rounded-lg transition"
                                        >
                                            {copiedScript === 'step4-script' ? <Check size={16} className="text-emerald-700" /> : <Copy size={16} />}
                                            <span>Copy Closing Script</span>
                                        </button>
                                    </div>
                                    <p className="text-base sm:text-lg italic text-amber-950 font-serif leading-relaxed">
                                        &ldquo;{step4SpokenScript}&rdquo;
                                    </p>
                                </div>
                            )}

                            {/* BOOKING SUMMARY REVIEW */}
                            <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-5">
                                <h3 className="font-bold text-slate-800 text-base uppercase tracking-wider flex items-center gap-2.5 border-b border-slate-100 pb-3">
                                    <ShieldCheck size={22} className="text-emerald-600" />
                                    Booking & Estimate Summary
                                </h3>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
                                    <div className="p-4 bg-slate-50 rounded-2xl space-y-1.5">
                                        <span className="text-slate-400 font-bold uppercase text-xs">Client Details & GDPR</span>
                                        <div className="font-bold text-slate-900 text-base">
                                            {selectedCustomer ? getCustomerDisplayName(selectedCustomer) : `${newTitle} ${newForename} ${newSurname}`}
                                        </div>
                                        <div className="text-slate-600">Tel: {selectedCustomer?.phone || selectedCustomer?.mobile || newMobile || newPhone || 'No phone'}</div>
                                        <div className="text-slate-600">Email: {selectedCustomer?.email || newEmail || 'No email'}</div>
                                        <div className="text-slate-600">Postcode: {selectedCustomer?.postcode || newPostcode || 'No postcode'}</div>
                                        <div className="text-xs text-indigo-700 font-semibold pt-1">
                                            GDPR: Reminders ({serviceReminderConsent ? 'Yes' : 'No'}) • Marketing ({marketingConsent ? 'Yes' : 'No'}) • Channel: {communicationPreference}
                                        </div>
                                    </div>

                                    <div className="p-4 bg-slate-50 rounded-2xl space-y-1.5">
                                        <span className="text-slate-400 font-bold uppercase text-xs">Vehicle Details</span>
                                        <div className="font-bold text-slate-900 text-base font-mono">
                                            {activeVehicle.registration || vrmInput}
                                        </div>
                                        <div className="text-slate-600">{activeVehicle.make} {activeVehicle.model} ({activeVehicle.year || 'N/A'})</div>
                                        <div className="text-slate-600">Recorded Mileage: <strong>{currentMileage.toLocaleString()} miles</strong></div>
                                        <div className="text-slate-600">Workshop Bay: <strong>{selectedEntity.name}</strong></div>
                                    </div>
                                </div>

                                {/* Order Lines Table */}
                                <div className="border border-slate-200 rounded-2xl overflow-hidden mt-4">
                                    <table className="w-full text-sm">
                                        <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                                            <tr>
                                                <th className="py-3 px-4 text-left">Package / Service Item</th>
                                                <th className="py-3 px-4 text-center">Type</th>
                                                <th className="py-3 px-4 text-center">Labour</th>
                                                <th className="py-3 px-4 text-right">Price (inc VAT)</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            <tr>
                                                <td className="py-3 px-4 font-bold text-slate-900">
                                                    {currentTierData.name}
                                                </td>
                                                <td className="py-3 px-4 text-center text-slate-500 font-semibold text-xs">Scheduled Service</td>
                                                <td className="py-3 px-4 text-center font-mono font-bold text-slate-700 text-xs">{currentTierData.hours.toFixed(1)}h</td>
                                                <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                                                    {formatCurrency(currentTierData.priceGross)}
                                                </td>
                                            </tr>
                                            {activeAddons.map(a => (
                                                <tr key={a.id} className="bg-indigo-50/40">
                                                    <td className="py-3 px-4 text-indigo-950 font-semibold">
                                                        [Done Together Bundle] {a.name}
                                                    </td>
                                                    <td className="py-3 px-4 text-center text-indigo-700 font-bold text-xs">
                                                        Done Together
                                                    </td>
                                                    <td className="py-3 px-4 text-center font-mono font-bold text-indigo-800 text-xs">
                                                        {a.laborHours.toFixed(1)}h
                                                    </td>
                                                    <td className="py-3 px-4 text-right font-mono font-bold text-indigo-900">
                                                        {formatCurrency(a.bundledPrice)}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                        <tfoot className="bg-slate-50 border-t border-slate-200 font-bold">
                                            <tr>
                                                <td colSpan={2} className="py-2.5 px-4 text-right text-slate-500">Total Workshop Labour:</td>
                                                <td className="py-2.5 px-4 text-center font-mono text-indigo-700 font-black">{pricingSummary.totalHours.toFixed(1)}h</td>
                                                <td className="py-2.5 px-4 text-right text-slate-400 text-xs">Allocated</td>
                                            </tr>
                                            <tr>
                                                <td colSpan={3} className="py-2.5 px-4 text-right text-slate-500">Net Labour &amp; Parts:</td>
                                                <td className="py-2.5 px-4 text-right font-mono text-slate-700">{formatCurrency(pricingSummary.totalNet)}</td>
                                            </tr>
                                            <tr>
                                                <td colSpan={3} className="py-2.5 px-4 text-right text-slate-500">VAT (20%):</td>
                                                <td className="py-2.5 px-4 text-right font-mono text-slate-700">{formatCurrency(pricingSummary.totalVat)}</td>
                                            </tr>
                                            <tr className="text-base bg-indigo-50 text-indigo-950 font-black">
                                                <td colSpan={3} className="py-3.5 px-4 text-right">Total Amount Payable:</td>
                                                <td className="py-3.5 px-4 text-right font-mono text-lg text-indigo-900">
                                                    {formatCurrency(pricingSummary.totalGross)}
                                                </td>
                                            </tr>
                                        </tfoot>
                                    </table>
                                </div>

                                {/* ======================================================== */}
                                {/* WORKSHOP SCHEDULER & FINITE CAPACITY ENGINE INTEGRATION */}
                                {/* ======================================================== */}
                                <div className="mt-6 pt-5 border-t border-slate-200 space-y-5">
                                    <div className="flex flex-wrap items-center justify-between gap-4">
                                        <div className="flex items-center gap-2.5">
                                            <div className="p-2 bg-indigo-100 text-indigo-700 rounded-xl">
                                                <Gauge size={22} />
                                            </div>
                                            <div>
                                                <h4 className="font-bold text-slate-900 text-base">Workshop Capacity & Schedule Planning</h4>
                                                <p className="text-xs text-slate-500">
                                                    Live booking against {selectedEntity.name} ({maxDailyCapacity}h standard daily capacity)
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <span className="text-xs font-bold text-slate-500">Selected Date:</span>
                                            <span className="px-3 py-1 bg-indigo-50 border border-indigo-200 rounded-xl font-bold text-xs text-indigo-950 font-mono">
                                                {formatReadableDate(bookingDate)}
                                            </span>
                                        </div>
                                    </div>

                                    {/* INTERACTIVE WORKSHOP CALENDAR & CAPACITY STATUS */}
                                    <div className="bg-slate-50/80 rounded-3xl p-5 border border-slate-200">
                                        <div className="flex items-center justify-between mb-4">
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => handleMonthOffset(-1)}
                                                    className="p-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                                                    title="Previous Month"
                                                >
                                                    <ChevronLeft size={16} />
                                                </button>
                                                <h5 className="font-black text-slate-800 text-sm tracking-wide">
                                                    {calendarDisplayMonth.toLocaleString('default', { month: 'long', year: 'numeric', timeZone: 'UTC' })}
                                                </h5>
                                                <button
                                                    type="button"
                                                    onClick={() => handleMonthOffset(1)}
                                                    className="p-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                                                    title="Next Month"
                                                >
                                                    <ChevronRight size={16} />
                                                </button>
                                            </div>

                                            <div className="flex items-center gap-3 text-[11px] font-bold">
                                                <span className="flex items-center gap-1 text-emerald-700">
                                                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Available
                                                </span>
                                                <span className="flex items-center gap-1 text-amber-700">
                                                    <span className="w-2 h-2 rounded-full bg-amber-500"></span> Busy (&gt;80%)
                                                </span>
                                                <span className="flex items-center gap-1 text-rose-700">
                                                    <span className="w-2 h-2 rounded-full bg-rose-500"></span> Full
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const today = new Date();
                                                        setCalendarDisplayMonth(new Date(Date.UTC(today.getFullYear(), today.getMonth(), 1)));
                                                        setBookingDate(formatDate(today));
                                                    }}
                                                    className="ml-2 px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-slate-600 hover:text-slate-900 font-semibold"
                                                >
                                                    Today
                                                </button>
                                            </div>
                                        </div>

                                        {/* Day of Week Headers */}
                                        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-400 mb-2 border-b border-slate-200 pb-1.5">
                                            <div>Sun</div>
                                            <div>Mon</div>
                                            <div>Tue</div>
                                            <div>Wed</div>
                                            <div>Thu</div>
                                            <div>Fri</div>
                                            <div>Sat</div>
                                        </div>

                                        {/* Calendar Month Grid */}
                                        <div className="grid grid-cols-7 gap-1.5">
                                            {calendarMonthDays.map((cell) => {
                                                if (cell.isPlaceholder) {
                                                    return <div key={cell.key} className="h-14"></div>;
                                                }

                                                const cap = cell.capInfo;
                                                const isSelected = cell.isSelected;
                                                const isToday = cell.isToday;

                                                return (
                                                    <button
                                                        key={cell.key}
                                                        type="button"
                                                        onClick={() => {
                                                            if (cell.dateStr && !cap.isClosed) {
                                                                setBookingDate(cell.dateStr);
                                                            }
                                                        }}
                                                        disabled={cap.isClosed}
                                                        className={`h-14 p-1.5 rounded-2xl flex flex-col justify-between text-left transition-all relative ${
                                                            cap.isClosed
                                                                ? 'bg-slate-100/60 text-slate-300 cursor-not-allowed border border-transparent'
                                                                : isSelected
                                                                    ? 'bg-indigo-600 text-white shadow-md ring-2 ring-indigo-500 ring-offset-2'
                                                                    : 'bg-white hover:bg-indigo-50/50 border border-slate-200 text-slate-800'
                                                        }`}
                                                    >
                                                        <div className="flex items-center justify-between w-full">
                                                            <span className={`text-xs font-black ${
                                                                isSelected ? 'text-white' : isToday ? 'text-indigo-600 font-black' : 'text-slate-800'
                                                            }`}>
                                                                {cell.day}
                                                            </span>
                                                            <div className="flex items-center gap-1">
                                                                {cell.motAvail && cell.motAvail.totalTesters > 0 && (
                                                                    <span
                                                                        title={
                                                                            cell.motAvail.hasAvailableTester
                                                                                ? `MOT Tester on site: ${cell.motAvail.availableTesters.map(t => t.name).join(', ')}`
                                                                                : `No MOT Tester (${cell.motAvail.absentTesters.map(a => `${a.tester.name}: ${a.absence.type}`).join(', ')})`
                                                                        }
                                                                        className={`text-[8px] font-black px-1 rounded ${
                                                                            isSelected
                                                                                ? (cell.motAvail.hasAvailableTester ? 'bg-emerald-500/40 text-white' : 'bg-rose-500 text-white')
                                                                                : (cell.motAvail.hasAvailableTester ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800')
                                                                        }`}
                                                                    >
                                                                        {cell.motAvail.hasAvailableTester ? 'MOT' : 'NO MOT'}
                                                                    </span>
                                                                )}
                                                                {isToday && (
                                                                    <span className={`text-[9px] font-bold px-1 rounded ${
                                                                        isSelected ? 'bg-indigo-800 text-white' : 'bg-indigo-100 text-indigo-700'
                                                                    }`}>
                                                                        TODAY
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>

                                                        {!cap.isClosed ? (
                                                            <div className="flex items-center justify-between w-full mt-auto">
                                                                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md ${
                                                                    isSelected 
                                                                        ? 'bg-white/20 text-white' 
                                                                        : cap.badgeColor
                                                                }`}>
                                                                    {cap.status === 'Overloaded' ? 'Full' : cap.status === 'High Load' ? 'Busy' : 'Open'}
                                                                </span>
                                                                <span className={`text-[9px] font-mono font-semibold ${
                                                                    isSelected ? 'text-indigo-200' : 'text-slate-400'
                                                                }`}>
                                                                    {cap.currentBookedHours.toFixed(0)}h/{cap.effectiveCapacity.toFixed(0)}h
                                                                </span>
                                                            </div>
                                                        ) : (
                                                            <span className="text-[9px] text-slate-400 font-medium">Closed</span>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* REAL-TIME WORKSHOP CAPACITY MONITOR & BAR */}
                                    <div className={`p-5 rounded-2xl border transition-all ${
                                        selectedDateCapacity.status === 'Overloaded'
                                            ? 'bg-rose-50/80 border-rose-300'
                                            : selectedDateCapacity.status === 'High Load'
                                                ? 'bg-amber-50/80 border-amber-300'
                                                : 'bg-emerald-50/80 border-emerald-300'
                                    }`}>
                                        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                                            <div className="flex items-center gap-2">
                                                <Gauge size={20} className={
                                                    selectedDateCapacity.status === 'Overloaded'
                                                        ? 'text-rose-600'
                                                        : selectedDateCapacity.status === 'High Load'
                                                            ? 'text-amber-600'
                                                            : 'text-emerald-600'
                                                } />
                                                <span className="font-black text-sm text-slate-900">
                                                    Workshop Loading for {formatReadableDate(bookingDate)}:
                                                </span>
                                                <span className={`text-xs font-black uppercase px-2.5 py-0.5 rounded-full border ${selectedDateCapacity.badgeColor}`}>
                                                    {selectedDateCapacity.status} ({Math.round(selectedDateCapacity.loadRatio * 100)}% Capacity)
                                                </span>
                                            </div>

                                            <div className="text-xs font-mono font-bold text-slate-700">
                                                {selectedDateCapacity.remainingCapacity.toFixed(1)}h remaining wrench time
                                            </div>
                                        </div>

                                        {/* Capacity Progress Bar */}
                                        <div className="w-full bg-slate-200 h-3.5 rounded-full overflow-hidden flex shadow-inner">
                                            {/* Existing Booked Hours */}
                                            <div 
                                                className="bg-indigo-600 h-full transition-all duration-500" 
                                                style={{ width: `${Math.min(100, (selectedDateCapacity.currentBookedHours / selectedDateCapacity.effectiveCapacity) * 100)}%` }}
                                                title={`Existing Bookings: ${selectedDateCapacity.currentBookedHours.toFixed(1)}h`}
                                            ></div>
                                            {/* This Job Duration */}
                                            <div 
                                                className={`${
                                                    selectedDateCapacity.status === 'Overloaded' ? 'bg-rose-500 animate-pulse' : 'bg-emerald-500'
                                                } h-full transition-all duration-500`}
                                                style={{ width: `${Math.min(100, (pricingSummary.totalHours / selectedDateCapacity.effectiveCapacity) * 100)}%` }}
                                                title={`This Job: +${pricingSummary.totalHours.toFixed(1)}h`}
                                            ></div>
                                        </div>

                                        <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-xs text-slate-600">
                                            <span>
                                                Current Booked: <strong>{selectedDateCapacity.currentBookedHours.toFixed(1)}h</strong>
                                                {' • '}This Booking: <strong>+{pricingSummary.totalHours.toFixed(1)}h</strong>
                                            </span>
                                            <span>
                                                Effective Capacity: <strong>{selectedDateCapacity.effectiveCapacity.toFixed(1)}h</strong>
                                                {selectedDateCapacity.absenceHours > 0 && ` (${selectedDateCapacity.absenceHours}h technician absence)`}
                                            </span>
                                        </div>

                                        {(selectedDateMotAvailability.totalTesters > 0 || bookingIncludesMot) && (
                                            <div className={`mt-3 p-3 rounded-xl border text-xs flex items-start gap-2 ${
                                                selectedDateMotAvailability.hasAvailableTester
                                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                                    : 'bg-rose-100 border-rose-300 text-rose-900'
                                            }`}>
                                                {selectedDateMotAvailability.hasAvailableTester ? (
                                                    <CheckCircle size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
                                                ) : (
                                                    <AlertTriangle size={16} className="text-rose-600 flex-shrink-0 mt-0.5" />
                                                )}
                                                <div>
                                                    {selectedDateMotAvailability.hasAvailableTester ? (
                                                        <>
                                                            <span className="font-bold">MOT Tester on site:</span>{' '}
                                                            {selectedDateMotAvailability.availableTesters.map(t => t.name).join(', ')}
                                                            {selectedDateMotAvailability.absentTesters.length > 0 && (
                                                                <span className="block text-[11px] text-amber-800 mt-0.5">
                                                                    Off / Holiday: {selectedDateMotAvailability.absentTesters.map(a => `${a.tester.name} (${a.absence.type})`).join(', ')}
                                                                </span>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <>
                                                            <span className="font-bold">
                                                                {bookingIncludesMot ? 'MOT Booking Blocked — ' : ''}No MOT Tester on site on {formatReadableDate(bookingDate)}
                                                            </span>
                                                            <span className="block text-[11px] mt-0.5">
                                                                {selectedDateMotAvailability.totalTesters === 0
                                                                    ? 'No staff member has the MOT Tester role for this site.'
                                                                    : `All MOT Testers are absent: ${selectedDateMotAvailability.absentTesters.map(a => `${a.tester.name} (${a.absence.type})`).join(', ')}.`}
                                                            </span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* OVERLOADED WARNING & NEXT AVAILABLE DATE ASSISTANT */}
                                        {selectedDateCapacity.status === 'Overloaded' && (
                                            <div className="mt-4 pt-3 border-t border-rose-200 space-y-3">
                                                <div className="flex items-start gap-2.5 text-rose-900 text-xs font-semibold">
                                                    <AlertTriangle size={18} className="text-rose-600 flex-shrink-0 mt-0.5" />
                                                    <div>
                                                        <span>This date is fully booked (+{(selectedDateCapacity.projectedHours - selectedDateCapacity.effectiveCapacity).toFixed(1)}h over workshop capacity).</span>
                                                        {suggestedNextAvailableDate && (
                                                            <div className="mt-1 font-normal text-rose-950">
                                                                Recommended slot with guaranteed capacity: <strong>{formatReadableDate(suggestedNextAvailableDate)}</strong>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                                    {suggestedNextAvailableDate && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setBookingDate(suggestedNextAvailableDate)}
                                                            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                                                        >
                                                            <CalendarCheck size={16} />
                                                            Switch to {formatReadableDate(suggestedNextAvailableDate)}
                                                        </button>
                                                    )}

                                                    <label className="flex items-center gap-2 cursor-pointer bg-white px-3 py-1.5 rounded-xl border border-rose-300 select-none">
                                                        <input 
                                                            type="checkbox"
                                                            checked={allowOverbooking}
                                                            onChange={e => setAllowOverbooking(e.target.checked)}
                                                            className="w-4 h-4 text-rose-600 rounded"
                                                        />
                                                        <span className="text-xs font-bold text-rose-950">
                                                            Authorize Workshop Overbooking / Overtime
                                                        </span>
                                                    </label>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* Logistics & Customer Notes */}
                                    <div className="pt-2">
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Logistics & Customer Special Notes
                                        </label>
                                        <input 
                                            type="text"
                                            value={bookingNotes}
                                            onChange={e => setBookingNotes(e.target.value)}
                                            placeholder="e.g. Needs car by 4pm; customer waiting in lounge; requires courtesy vehicle"
                                            className="w-full px-4 py-3 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* CUSTOMER CONFIRMATION & ESTIMATE EMAIL DISPATCH */}
                            <div className="bg-indigo-50/70 border-2 border-indigo-200 rounded-3xl p-6 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-200/80 pb-3">
                                    <div className="flex items-center gap-2.5">
                                        <div className="p-2 bg-indigo-600 text-white rounded-xl">
                                            <Mail size={18} />
                                        </div>
                                        <div>
                                            <h4 className="font-bold text-slate-900 text-base">Email Estimate & Booking Confirmation to Customer</h4>
                                            <p className="text-xs text-slate-500">
                                                Instantly deliver booking date, time, and full itemised estimate breakdown to the customer.
                                            </p>
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => setShowEmailPreview(!showEmailPreview)}
                                        className="text-xs font-bold text-indigo-700 hover:text-indigo-900 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-indigo-200 shadow-xs transition"
                                    >
                                        <Eye size={14} />
                                        {showEmailPreview ? 'Hide Email Preview' : 'Preview Email'}
                                    </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                                    <div className="sm:col-span-2">
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            Recipient Customer Email Address
                                        </label>
                                        <input 
                                            type="email"
                                            value={customerConfirmationEmail}
                                            onChange={e => setCustomerConfirmationEmail(e.target.value)}
                                            placeholder="customer@example.com"
                                            className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-semibold outline-none focus:ring-2 focus:ring-indigo-500"
                                        />
                                    </div>

                                    <div className="flex flex-col gap-2 pt-5 sm:pt-0">
                                        <label className="flex items-center gap-2 cursor-pointer select-none">
                                            <input 
                                                type="checkbox"
                                                checked={sendEmailConfirmation}
                                                onChange={e => setSendEmailConfirmation(e.target.checked)}
                                                className="w-4 h-4 text-indigo-600 rounded"
                                            />
                                            <span className="text-xs font-bold text-slate-800">
                                                Auto-send when confirming booking
                                            </span>
                                        </label>

                                        <button
                                            type="button"
                                            onClick={handleSendDirectEmail}
                                            disabled={isSendingDirectEmail || !customerConfirmationEmail}
                                            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 disabled:opacity-50 shadow-xs"
                                        >
                                            <Send size={13} />
                                            {isSendingDirectEmail ? 'Sending...' : 'Send Email Now'}
                                        </button>
                                    </div>
                                </div>

                                {showEmailPreview && (
                                    <div className="mt-3 p-4 bg-white rounded-2xl border border-indigo-200 text-xs space-y-3">
                                        <div className="font-bold text-slate-800 border-b pb-2 flex items-center justify-between">
                                            <span>Subject: <span className="font-mono text-indigo-900 font-semibold">{generatedEmailContent.subject}</span></span>
                                            <span className="text-[10px] uppercase font-bold tracking-wider text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded">PDF/Invoice Format Preview</span>
                                        </div>
                                        <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-100 shadow-inner">
                                            <iframe
                                                srcDoc={generatedEmailContent.body}
                                                className="w-full h-96 border-0 bg-white"
                                                title="Customer Estimate Email Preview"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* ACTION BUTTONS */}
                            <div className="flex flex-wrap items-center justify-between gap-4 pt-3">
                                <button
                                    type="button"
                                    onClick={() => setCurrentStep(3)}
                                    className="px-6 py-3 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl font-bold text-sm transition flex items-center gap-2"
                                >
                                    <ChevronLeft size={18} />
                                    Back to Bundles
                                </button>

                                <div className="flex items-center gap-4">
                                    <button
                                        type="button"
                                        disabled={isSaving}
                                        onClick={() => handleConfirmBooking('estimate')}
                                        className="px-6 py-3 border-2 border-indigo-600 text-indigo-700 hover:bg-indigo-50 rounded-2xl font-bold text-sm transition disabled:opacity-50"
                                    >
                                        Save as Formal Estimate
                                    </button>

                                    <button
                                        type="button"
                                        disabled={isSaving || (bookingIncludesMot && !selectedDateMotAvailability.hasAvailableTester)}
                                        onClick={() => handleConfirmBooking('job')}
                                        className="px-8 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black text-base shadow-xl transition flex items-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <CheckCircle2 size={20} />
                                        {isSaving ? 'Confirming Booking...' : 'Confirm & Create Booking (Job)'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                    </main>

                    {/* PERSISTENT ACTION & ORDER SUMMARY SIDEBAR - ELIMINATES SCROLLING */}
                    <aside className="w-full lg:w-72 xl:w-80 bg-slate-50/80 border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col justify-between p-5 lg:p-6 shadow-sm flex-shrink-0 overflow-y-auto">
                        <div className="space-y-4">
                            {/* Step Progress Pills */}
                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                                        Step {currentStep} of 4
                                    </span>
                                    <span className="text-xs font-bold text-indigo-600">
                                        {currentStep === 1 && 'Vehicle & Client'}
                                        {currentStep === 2 && 'Service Package'}
                                        {currentStep === 3 && 'Bundles & Upsells'}
                                        {currentStep === 4 && 'Date & Confirmation'}
                                    </span>
                                </div>
                                <div className="grid grid-cols-4 gap-1.5">
                                    {[1, 2, 3, 4].map(stepNum => (
                                        <button
                                            key={stepNum}
                                            type="button"
                                            onClick={() => setCurrentStep(stepNum as any)}
                                            className={`h-2 rounded-full transition-all ${
                                                currentStep === stepNum
                                                    ? 'bg-indigo-600 ring-2 ring-indigo-400/30'
                                                    : currentStep > stepNum
                                                        ? 'bg-emerald-500'
                                                        : 'bg-slate-200'
                                            }`}
                                            title={`Go to Step ${stepNum}`}
                                        />
                                    ))}
                                </div>
                            </div>

                            {/* Running Financial Total */}
                            {(selectedPackageIds.length > 0 || isCustomManualPackage) && pricingSummary.tierGross > 0 ? (
                                <div className="bg-indigo-950 text-white rounded-2xl p-4 shadow-sm space-y-2">
                                    <div className="flex justify-between items-center text-xs text-indigo-200">
                                        <span className="truncate pr-2 font-medium">{currentTierData.name}</span>
                                        <span className="font-mono flex-shrink-0">{formatCurrency(pricingSummary.tierGross)}</span>
                                    </div>
                                    {pricingSummary.addonsGross > 0 && (
                                        <div className="flex justify-between items-center text-xs text-indigo-200">
                                            <span>Done Together Addons</span>
                                            <span className="font-mono">+{formatCurrency(pricingSummary.addonsGross)}</span>
                                        </div>
                                    )}
                                    {pricingSummary.totalSavings > 0 && (
                                        <div className="flex justify-between items-center text-xs text-emerald-400 font-bold">
                                            <span>Customer Bundle Savings</span>
                                            <span className="font-mono">-{formatCurrency(pricingSummary.totalSavings)}</span>
                                        </div>
                                    )}
                                    <div className="pt-2 border-t border-indigo-800/80 flex justify-between items-baseline">
                                        <span className="font-bold text-xs uppercase tracking-wider text-indigo-300">Total Payable</span>
                                        <div className="text-right">
                                            <span className="text-2xl font-black font-mono text-white block">
                                                {formatCurrency(pricingSummary.totalGross)}
                                            </span>
                                            <span className="text-[10px] text-indigo-300 font-normal">inc VAT</span>
                                        </div>
                                    </div>
                                    <div className="text-[10px] text-indigo-300 flex justify-between pt-1 border-t border-indigo-900/60 font-mono">
                                        <span>Net: {formatCurrency(pricingSummary.totalNet)}</span>
                                        <span>VAT: {formatCurrency(pricingSummary.totalVat)}</span>
                                        <span>{pricingSummary.totalHours.toFixed(1)}h</span>
                                    </div>
                                </div>
                            ) : (
                                <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs text-center space-y-1.5">
                                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                                        Estimated Price
                                    </span>
                                    <span className="text-xl font-black font-mono text-slate-400 block">
                                        £0.00
                                    </span>
                                    <p className="text-[11px] text-slate-500 leading-tight">
                                        {activeVehicle?.make 
                                            ? `Matched for ${activeVehicle.make} ${activeVehicle.model || ''}. Select package in Step 2.` 
                                            : 'Pricing will calculate once vehicle & service are chosen.'}
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* PERSISTENT ACTIONS: NEXT STEP / BACK / CANCEL */}
                        <div className="pt-4 border-t border-slate-200 space-y-2 mt-4">
                            {/* Primary Next Action */}
                            {currentStep === 1 && (
                                <button
                                    type="button"
                                    onClick={() => setCurrentStep(2)}
                                    className="w-full py-3.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-black text-sm shadow-md transition flex items-center justify-center gap-2"
                                >
                                    Proceed to Service Matching
                                    <ArrowRight size={18} />
                                </button>
                            )}

                            {currentStep === 2 && (
                                <button
                                    type="button"
                                    onClick={() => setCurrentStep(3)}
                                    className="w-full py-3.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-black text-sm shadow-md transition flex items-center justify-center gap-2"
                                >
                                    Proceed to Upsells & Bundles
                                    <ArrowRight size={18} />
                                </button>
                            )}

                            {currentStep === 3 && (
                                <button
                                    type="button"
                                    onClick={() => setCurrentStep(4)}
                                    className="w-full py-3.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-black text-sm shadow-md transition flex items-center justify-center gap-2"
                                >
                                    Proceed to Date & Capacity
                                    <ArrowRight size={18} />
                                </button>
                            )}

                            {currentStep === 4 && (
                                <>
                                    <button
                                        type="button"
                                        disabled={isSaving || (bookingIncludesMot && !selectedDateMotAvailability.hasAvailableTester)}
                                        onClick={() => handleConfirmBooking('job')}
                                        className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black text-sm shadow-lg transition flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <CheckCircle2 size={18} />
                                        {isSaving ? 'Confirming...' : 'Confirm & Create Booking'}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isSaving}
                                        onClick={() => handleConfirmBooking('estimate')}
                                        className="w-full py-2.5 px-4 border border-indigo-600 text-indigo-700 hover:bg-indigo-50 rounded-xl font-bold text-xs transition disabled:opacity-50"
                                    >
                                        Save as Formal Estimate
                                    </button>
                                </>
                            )}

                            {/* Back Navigation Button */}
                            {currentStep > 1 && (
                                <button
                                    type="button"
                                    onClick={() => setCurrentStep(prev => Math.max(1, prev - 1) as any)}
                                    className="w-full py-2.5 px-4 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl font-bold text-xs transition flex items-center justify-center gap-1.5"
                                >
                                    <ChevronLeft size={16} />
                                    Back to Step {currentStep - 1}
                                </button>
                            )}

                            {/* PROMINENT CANCEL BUTTON */}
                            <button
                                type="button"
                                onClick={onClose}
                                className="w-full py-2 px-4 text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-xl font-bold text-xs transition flex items-center justify-center gap-1.5 border border-rose-200"
                            >
                                <X size={15} />
                                Cancel Booking
                            </button>
                        </div>
                    </aside>
                </div>
            </div>
        </div>
    );
};

export default ReceptionistBookingModal;
