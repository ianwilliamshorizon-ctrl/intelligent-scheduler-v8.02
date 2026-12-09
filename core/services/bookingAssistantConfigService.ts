import { getItem, setItem } from '../db';

export type BookingContextType = 'service' | 'audi_vw' | 'porsche' | 'trimming' | 'storage' | 'custom';

export interface BookingScriptAddon {
    id: string;
    name: string;
    description: string;
    standalonePrice: number;
    bundledPrice: number;
    laborHours: number;
    isLabor: boolean;
    reason: string;
    script: string;
    minAgeYears?: number;
    matchKeywords?: string[];
}

export interface BookingQuickRequirement {
    id: string;
    label: string;
    tag: string;
}

export interface EntityBookingProfile {
    contextType: BookingContextType;
    showServiceTierUpgrade?: boolean;
    upsellSectionTitle?: string;
    upsellSectionSubtitle?: string;
    scripts?: Partial<BookingAssistantConfig['scripts']>;
    bundles?: BookingScriptAddon[];
    quickRequirements?: BookingQuickRequirement[];
}

export interface BookingAssistantConfig {
    scripts: {
        step1GreetingNew: string;
        step1GreetingExisting: string;
        step1ActionNotes: string;
        step2Presentation: string;
        step4Closing: string;
    };
    bundles: BookingScriptAddon[];
    quickRequirements: BookingQuickRequirement[];
    emailConfirmation: {
        subjectTemplate: string;
        bodyTemplate: string;
        autoSendDefault: boolean;
    };
    entityOverrides?: Record<string, EntityBookingProfile>;
}

export const DEFAULT_BOOKING_ASSISTANT_CONFIG: BookingAssistantConfig = {
    scripts: {
        step1GreetingNew: "Good morning, thank you for calling {companyName}. My name is {staffName}. I would be delighted to help book your vehicle today. May I start with your vehicle registration plate, please?",
        step1GreetingExisting: "Thank you, I can see your {vehicleMake} {vehicleModel} on file registered to {customerName} at {customerAddress}. Is that still all correct?",
        step1ActionNotes: "1. Enter Reg to auto-search DMS.\n2. If existing: confirm address, mobile, and GDPR.\n3. If new: system verifies with DVLA and captures contact preferences.",
        step2Presentation: "To ensure your {vehicleMake} receives the right care, our baseline service is our {tierName} from {tierPrice}. Depending on its mileage of {mileage} miles, we also offer our comprehensive Silver Interim and Gold Major services which include full suspension, brake teardowns, and filter renewals.",
        step4Closing: "Thank you so much. I have reserved {bookingDate} for your {vehicleMake}'s {tierName}{bundleList}. We'll send a full booking confirmation to your {communicationPreference}. Can we arrange a courtesy vehicle or lift into town for you?"
    },
    bundles: [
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
            minAgeYears: 2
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
            minAgeYears: 3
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
            minAgeYears: 2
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
            minAgeYears: 4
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
            minAgeYears: 1
        }
    ],
    quickRequirements: [
        { id: 'minor-bronze', label: '🥉 Minor Service (Bronze)', tag: 'Minor Service - Bronze' },
        { id: 'minor-silver', label: '🥈 Minor Service (Silver)', tag: 'Minor Service - Silver' },
        { id: 'minor-gold', label: '🥇 Minor Service (Gold)', tag: 'Minor Service - Gold' },
        { id: 'major-bronze', label: '🥉 Major Service (Bronze)', tag: 'Major Service - Bronze' },
        { id: 'major-silver', label: '🥈 Major Service (Silver)', tag: 'Major Service - Silver' },
        { id: 'major-gold', label: '🥇 Major Service (Gold)', tag: 'Major Service - Gold' },
        { id: 'mot-test', label: 'MOT Test', tag: 'MOT Test' },
        { id: 'brake-fluid', label: 'Brake Fluid Flush', tag: 'Brake Fluid' },
        { id: 'transmission', label: 'Transmission Service', tag: 'Transmission Service' },
        { id: 'diagnostics', label: 'Diagnostic / Fault Check', tag: 'Diagnostics' }
    ],
    emailConfirmation: {
        subjectTemplate: "Estimate & Booking Confirmation: {vehicleReg} on {bookingDate} - {companyName}",
        bodyTemplate: 
`Dear {customerName},

Thank you for choosing {companyName}. We are pleased to confirm your vehicle booking and estimate details:

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
VEHICLE & BOOKING SUMMARY
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Vehicle:      {vehicleMake} {vehicleModel} ({vehicleReg})
Booking Date: {bookingDate}
Scheduled:    {tierName}
{bundleSummary}
Total Estimate: {totalGross} (inc. VAT)
Workshop Bay: {workshopName}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
LOGISTICS & IMPORTANT NOTES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{bookingNotes}
Please drop your vehicle off with our service reception between 8:00 AM and 9:00 AM on the morning of your booking.

If you have requested a courtesy vehicle or need to adjust your booking date, please reply to this email or call our service desk directly on {companyPhone}.

We look forward to welcoming you and your vehicle.

Kind regards,
Service Reception Team
{companyName}
Tel: {companyPhone}
Email: {companyEmail}`,
        autoSendDefault: true
    }
};

const STORAGE_KEY = 'booking_assistant_config';

export const getBookingAssistantConfig = async (): Promise<BookingAssistantConfig> => {
    try {
        const stored = await getItem<BookingAssistantConfig>(STORAGE_KEY);
        if (!stored) return DEFAULT_BOOKING_ASSISTANT_CONFIG;

        return {
            scripts: {
                ...DEFAULT_BOOKING_ASSISTANT_CONFIG.scripts,
                ...(stored.scripts || {})
            },
            bundles: Array.isArray(stored.bundles) && stored.bundles.length > 0 
                ? stored.bundles 
                : DEFAULT_BOOKING_ASSISTANT_CONFIG.bundles,
            quickRequirements: Array.isArray(stored.quickRequirements) && stored.quickRequirements.length > 0
                ? stored.quickRequirements
                : DEFAULT_BOOKING_ASSISTANT_CONFIG.quickRequirements,
            emailConfirmation: {
                ...DEFAULT_BOOKING_ASSISTANT_CONFIG.emailConfirmation,
                ...(stored.emailConfirmation || {})
            },
            entityOverrides: stored.entityOverrides || {}
        };
    } catch (err) {
        console.error('Failed to load booking assistant config from storage:', err);
        return DEFAULT_BOOKING_ASSISTANT_CONFIG;
    }
};

export const BOOKING_CONTEXT_PRESETS: Record<Exclude<BookingContextType, 'custom'>, EntityBookingProfile> = {
    service: {
        contextType: 'service',
        showServiceTierUpgrade: true,
        upsellSectionTitle: '"Done Together" Service Bundles',
        upsellSectionSubtitle: 'Save time and money by combining essential maintenance while the vehicle is already elevated on the ramp.',
        scripts: DEFAULT_BOOKING_ASSISTANT_CONFIG.scripts,
        bundles: DEFAULT_BOOKING_ASSISTANT_CONFIG.bundles,
        quickRequirements: DEFAULT_BOOKING_ASSISTANT_CONFIG.quickRequirements,
    },
    audi_vw: {
        contextType: 'audi_vw',
        showServiceTierUpgrade: true,
        upsellSectionTitle: 'Audi / VW "Done Together" Bundles',
        upsellSectionSubtitle: 'Specialist VAG maintenance add-ons bundled while your Audi or VW is in the bay.',
        scripts: {
            ...DEFAULT_BOOKING_ASSISTANT_CONFIG.scripts,
            step2Presentation: "To keep your {vehicleMake} {vehicleModel} performing to factory VAG standards, our baseline {tierName} is {tierPrice}. Based on {mileage} miles, we can also cover DSG/S-Tronic, Haldex, or Silver/Gold Major items while it's with our Audi/VW technicians.",
        },
        quickRequirements: [
            { id: 'vag-1', label: 'Interim Service', tag: 'Interim Service' },
            { id: 'vag-2', label: 'Major Service', tag: 'Major Service' },
            { id: 'vag-3', label: 'MOT Test', tag: 'MOT' },
            { id: 'vag-4', label: 'DSG / S-Tronic Service', tag: 'DSG Service' },
            { id: 'vag-5', label: 'Haldex / Quattro', tag: 'Haldex Service' },
            { id: 'vag-6', label: 'Cambelt & Water Pump', tag: 'Cambelt' },
            { id: 'vag-7', label: 'VAG Diagnostics', tag: 'Diagnostic' },
        ],
        bundles: [
            ...DEFAULT_BOOKING_ASSISTANT_CONFIG.bundles,
            {
                id: 'vag-dsg-flush',
                name: 'DSG / S-Tronic Oil & Filter Service',
                description: 'Genuine VAG dual-clutch gearbox fluid & filter renewal at 40k intervals',
                standalonePrice: 295.00,
                bundledPrice: 245.00,
                laborHours: 1.0,
                isLabor: true,
                reason: 'Protects mechatronic unit and clutch packs; saves ramp setup time when bundled with service.',
                script: 'VAG DSG gearboxes require fresh oil and filter every 40,000 miles. Because the undertrays are already off during your service, we can do the DSG service for £245 instead of £295.',
                matchKeywords: ['audi', 'vw', 'volkswagen', 'dsg', 's-tronic', 'quattro', 'gti', 'r', 'rs', 's3', 's4'],
            },
        ],
    },
    porsche: {
        contextType: 'porsche',
        showServiceTierUpgrade: true,
        upsellSectionTitle: 'Porsche & Performance Bundles',
        upsellSectionSubtitle: 'Specialist Porsche & performance add-ons bundled while the vehicle is on the ramp.',
        scripts: {
            ...DEFAULT_BOOKING_ASSISTANT_CONFIG.scripts,
            step2Presentation: "For your {vehicleMake} {vehicleModel}, our specialist {tierName} starts from {tierPrice}. At {mileage} miles, we also check Porsche-specific items like PDK fluids, bore health, coolant pipes, and suspension geometry.",
        },
        quickRequirements: [
            { id: 'por-1', label: 'Minor Service', tag: 'Minor Service' },
            { id: 'por-2', label: 'Major Service', tag: 'Major Service' },
            { id: 'por-3', label: 'MOT Test', tag: 'MOT' },
            { id: 'por-4', label: 'PDK Gearbox Service', tag: 'PDK Service' },
            { id: 'por-5', label: 'Bore Scope / PPI', tag: 'Bore Scope' },
            { id: 'por-6', label: '4-Wheel Geometry', tag: 'Geometry' },
            { id: 'por-7', label: 'Brakes / Diagnostic', tag: 'Brakes' },
        ],
        bundles: [
            ...DEFAULT_BOOKING_ASSISTANT_CONFIG.bundles,
            {
                id: 'por-geometry',
                name: '4-Wheel Fast Road Geometry Setup',
                description: 'Precision laser alignment & camber/toe calibration for Porsche & performance chassis',
                standalonePrice: 195.00,
                bundledPrice: 145.00,
                laborHours: 1.0,
                isLabor: true,
                reason: 'Preserves expensive performance tyres and sharpens steering feel.',
                script: 'While your Porsche is with us, we can run a full 4-wheel fast-road geometry setup for £145 instead of £195 to protect your tyres and keep the handling razor sharp.',
                matchKeywords: ['porsche', '911', 'cayman', 'boxster', 'gt3', 'gt4', 'taycan', 'macan', 'cayenne', 'panamera'],
            },
        ],
    },
    trimming: {
        contextType: 'trimming',
        showServiceTierUpgrade: false,
        upsellSectionTitle: 'Trimming & Interior Upgrades',
        upsellSectionSubtitle: 'Enhance comfort, finish, and protection while your interior or convertible hood is being trimmed.',
        scripts: {
            step1GreetingNew: "Good morning, thank you for calling {companyName} Trimming & Interiors. My name is {staffName}. How can I help with your interior or hood today? May I take your registration plate?",
            step1GreetingExisting: "Thank you, I can see your {vehicleMake} {vehicleModel} on file for {customerName} at {customerAddress}. Is that all still correct?",
            step1ActionNotes: "1. Enter Reg or select customer.\n2. Confirm trim scope (seat bolster, full re-trim, headlining, or convertible hood).\n3. Note leather/Alcantara colour & stitch preferences.",
            step2Presentation: "For your {vehicleMake} {vehicleModel}, our {tierName} package is {tierPrice}. We can also tailor the material grade—such as full Nappa leather or Alcantara—and add protective accessories while it's in the trim shop.",
            step4Closing: "Lovely, I have booked {bookingDate} for your {vehicleMake}'s {tierName}{bundleList} in our trim shop. We'll send confirmation to your {communicationPreference}.",
        },
        quickRequirements: [
            { id: 'trim-1', label: 'Seat Bolster Repair', tag: 'Seat Bolster' },
            { id: 'trim-2', label: 'Full Leather Re-Trim', tag: 'Full Re-Trim' },
            { id: 'trim-3', label: 'Convertible Hood', tag: 'Convertible Hood' },
            { id: 'trim-4', label: 'Headlining Replacement', tag: 'Headlining' },
            { id: 'trim-5', label: 'Steering Wheel Re-Trim', tag: 'Steering Wheel' },
            { id: 'trim-6', label: 'Carpet / Mats', tag: 'Carpets' },
        ],
        bundles: [
            {
                id: 'trim-nappa-leather',
                name: 'Premium Nappa / Bridge of Weir Leather Upgrade',
                description: 'Upgrade from standard automotive hide to supple full-grain Nappa or Bridge of Weir leather',
                standalonePrice: 450.00,
                bundledPrice: 350.00,
                laborHours: 0,
                isLabor: false,
                reason: 'Softer grain, OEM heritage finish, and superior wear resistance.',
                script: 'We can upgrade the hide to full-grain Nappa or Bridge of Weir leather for £350 alongside your trim work instead of £450.',
            },
            {
                id: 'trim-alcantara',
                name: 'Genuine Alcantara Trim Upgrade',
                description: 'Alcantara centres, headlining, or steering wheel wrap with contrast stitching',
                standalonePrice: 380.00,
                bundledPrice: 295.00,
                laborHours: 1.0,
                isLabor: true,
                reason: 'Motorsport feel and zero glare; best fitted while panels/seats are already stripped.',
                script: 'Because we already have the interior stripped for your job, adding genuine Alcantara accents or centres is £295 instead of £380.',
            },
            {
                id: 'trim-hood-bag',
                name: 'Tailored Convertible Hood Storage Bag',
                description: 'Fleece-lined protective storage bag & rear window protector for folded/hardtop roofs',
                standalonePrice: 145.00,
                bundledPrice: 110.00,
                laborHours: 0,
                isLabor: false,
                reason: 'Prevents creasing and rear screen scratching on convertibles and roadsters.',
                script: 'For your convertible, we can include a fleece-lined hood storage bag and screen protector for £110 instead of £145.',
                matchKeywords: ['convertible', 'cabriolet', 'spider', 'spyder', 'roadster', 'boxster', 'hood', 'soft top', 'targa'],
            },
            {
                id: 'trim-heated-seats',
                name: 'Carbon-Fibre Heated Seat Elements (Pair)',
                description: 'Dual-zone OEM-style heated seat pads installed invisibly beneath the new trim',
                standalonePrice: 395.00,
                bundledPrice: 295.00,
                laborHours: 1.5,
                isLabor: true,
                reason: 'Seat covers are already removed during trimming, saving full strip-down labor.',
                script: 'While the seat covers are off, we can fit dual-stage heated seat elements for £295 instead of £395.',
            },
            {
                id: 'trim-ceramic-seal',
                name: 'Leather & Fabric Ceramic Protection Seal',
                description: 'Hydrophobic dye-transfer & UV protection coating applied after trimming',
                standalonePrice: 120.00,
                bundledPrice: 85.00,
                laborHours: 0.5,
                isLabor: true,
                reason: 'Prevents jean dye transfer and sun fading on fresh leather or Alcantara.',
                script: 'We can ceramic-seal the fresh leather and Alcantara before handover for £85 instead of £120.',
            },
        ],
    },
    storage: {
        contextType: 'storage',
        showServiceTierUpgrade: false,
        upsellSectionTitle: 'Storage Protection & Care Add-Ons',
        upsellSectionSubtitle: 'Protect paintwork, battery health, and tyres while your vehicle is in our climate-controlled storage.',
        scripts: {
            step1GreetingNew: "Good morning, thank you for calling {companyName} Vehicle Storage. My name is {staffName}. Are you looking to store a vehicle with us? May I start with your registration plate?",
            step1GreetingExisting: "Thank you, I can see your {vehicleMake} {vehicleModel} on file for {customerName} at {customerAddress}. Is that all still correct?",
            step1ActionNotes: "1. Enter Reg or vehicle details.\n2. Confirm storage duration, indoor/climate bay, and collection/delivery needs.\n3. Offer Car Cover, Carcoon, or Battery Conditioner.",
            step2Presentation: "For storing your {vehicleMake} {vehicleModel}, our {tierName} package is {tierPrice}. We can also include breathable covers, Carcoon air chambers, or CTEK battery conditioning for complete peace of mind.",
            step4Closing: "All set — I have reserved {bookingDate} for your {vehicleMake}'s {tierName}{bundleList} in our storage facility. We'll send confirmation to your {communicationPreference}.",
        },
        quickRequirements: [
            { id: 'stor-1', label: 'Long-Term Storage', tag: 'Long-Term Storage' },
            { id: 'stor-2', label: 'Winter Layup', tag: 'Winter Layup' },
            { id: 'stor-3', label: 'Enclosed Collection', tag: 'Collection' },
            { id: 'stor-4', label: 'Trickle Charge', tag: 'Battery Conditioner' },
            { id: 'stor-5', label: 'Pre-Storage Valet', tag: 'Detail & Valet' },
        ],
        bundles: [
            {
                id: 'stor-car-cover',
                name: 'Breathable Tailored Indoor Car Cover',
                description: 'Soft fleece-lined, breathable stretch indoor cover fitted on arrival',
                standalonePrice: 195.00,
                bundledPrice: 155.00,
                laborHours: 0,
                isLabor: false,
                reason: 'Prevents dust micro-scratches and keeps paintwork showroom-ready.',
                script: 'We can supply and fit a breathable fleece-lined indoor cover on arrival for £155 instead of £195.',
            },
            {
                id: 'stor-carcoon',
                name: 'Carcoon / Air Chamber Bubble Enclosure',
                description: 'Active filtered airflow storage bubble for concours humidity & dust protection',
                standalonePrice: 495.00,
                bundledPrice: 395.00,
                laborHours: 0.5,
                isLabor: true,
                reason: 'Maintains positive filtered airflow around classic and collector vehicles.',
                script: 'For maximum collector-grade protection, we can place the car inside a Carcoon Air Chamber for £395 instead of £495.',
            },
            {
                id: 'stor-ctek',
                name: 'CTEK Smart Battery Conditioner & Lead',
                description: 'Dedicated trickle-charge maintenance with quick-connect comfort indicator',
                standalonePrice: 115.00,
                bundledPrice: 89.00,
                laborHours: 0.25,
                isLabor: true,
                reason: 'Prevents battery sulphation and flat batteries during long layups.',
                script: 'We can install a CTEK quick-connect lead and keep the battery conditioned throughout storage for £89 instead of £115.',
            },
            {
                id: 'stor-tyre-savers',
                name: 'Flat-Spot Tyre Cushions (Set of 4)',
                description: 'Curved high-density ramps to eliminate tyre flat-spotting over winter layups',
                standalonePrice: 160.00,
                bundledPrice: 125.00,
                laborHours: 0,
                isLabor: false,
                reason: 'Protects soft-compound performance tyres from flat-spotting.',
                script: 'To stop your tyres developing flat spots while parked, we can set the car onto tyre cushions for £125 instead of £160.',
            },
        ],
    },
};

export const inferBookingContextFromEntityName = (name?: string): BookingContextType => {
    const n = (name || '').toLowerCase();
    if (n.includes('trim') || n.includes('upholster') || n.includes('interior')) return 'trimming';
    if (n.includes('stor') || n.includes('vault') || n.includes('concours')) return 'storage';
    if (n.includes('porsche') || n.includes('performance')) return 'porsche';
    if (n.includes('audi') || n.includes('vw') || n.includes('volkswagen') || n.includes('vag')) return 'audi_vw';
    return 'service';
};

export const resolveBookingConfigForEntity = (
    config: BookingAssistantConfig,
    entity?: { id?: string; name?: string } | null
): {
    contextType: BookingContextType;
    showServiceTierUpgrade: boolean;
    upsellSectionTitle: string;
    upsellSectionSubtitle: string;
    scripts: BookingAssistantConfig['scripts'];
    bundles: BookingScriptAddon[];
    quickRequirements: BookingQuickRequirement[];
    emailConfirmation: BookingAssistantConfig['emailConfirmation'];
} => {
    const entityId = entity?.id;
    const override = entityId ? config.entityOverrides?.[entityId] : undefined;
    const inferredContext = inferBookingContextFromEntityName(entity?.name);
    const contextType = override?.contextType || inferredContext;
    const preset = contextType !== 'custom' ? BOOKING_CONTEXT_PRESETS[contextType] : BOOKING_CONTEXT_PRESETS.service;

    return {
        contextType,
        showServiceTierUpgrade: override?.showServiceTierUpgrade ?? preset.showServiceTierUpgrade ?? true,
        upsellSectionTitle: override?.upsellSectionTitle || preset.upsellSectionTitle || '"Done Together" Service Bundles',
        upsellSectionSubtitle: override?.upsellSectionSubtitle || preset.upsellSectionSubtitle || 'Optional add-ons and upgrades tailored for this booking.',
        scripts: {
            ...config.scripts,
            ...(preset.scripts || {}),
            ...(override?.scripts || {}),
        },
        bundles: (override?.bundles && override.bundles.length > 0)
            ? override.bundles
            : (preset.bundles && preset.bundles.length > 0)
                ? preset.bundles
                : config.bundles,
        quickRequirements: (override?.quickRequirements && override.quickRequirements.length > 0)
            ? override.quickRequirements
            : (preset.quickRequirements && preset.quickRequirements.length > 0)
                ? preset.quickRequirements
                : config.quickRequirements,
        emailConfirmation: config.emailConfirmation,
    };
};

export const saveBookingAssistantConfig = async (config: BookingAssistantConfig): Promise<void> => {
    await setItem(STORAGE_KEY, config);
};

export const interpolateScript = (template: string, vars: Record<string, string | number>): string => {
    let result = template;
    for (const [key, value] of Object.entries(vars)) {
        const regex = new RegExp(`\\{${key}\\}`, 'g');
        result = result.replace(regex, String(value ?? ''));
    }
    return result;
};

